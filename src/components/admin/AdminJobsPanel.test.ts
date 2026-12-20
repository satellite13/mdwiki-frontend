import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeEventSource } from '@/test/fakeEventSource'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AdminJobsPanel from './AdminJobsPanel.vue'
import { i18n } from '@/i18n'
import type { JobResponse } from '@/api/jobs'

vi.mock('event-source-polyfill', async () => {
  const { FakeEventSource } = await import('@/test/fakeEventSource')
  return { EventSourcePolyfill: FakeEventSource }
})

const mockListJobs = vi.fn()
const mockGetJob = vi.fn()

vi.mock('@/api/jobs', () => ({
  listJobs: (...args: unknown[]) => mockListJobs(...args),
  getJob: (...args: unknown[]) => mockGetJob(...args),
  isTerminalJobStatus: (status: string) => status === 'SUCCEEDED' || status === 'FAILED' || status === 'CANCELLED'
}))

function job(overrides: Partial<JobResponse> = {}): JobResponse {
  return {
    id: 'j1',
    type: 'REINDEX_ALL',
    status: 'RUNNING',
    cancelRequested: false,
    ownerUsername: 'admin',
    progress: { total: 10, done: 3, failed: 0 },
    currentItem: 'pages/a.md',
    createdAt: '2026-12-20T10:00:00Z',
    startedAt: '2026-12-20T10:00:01Z',
    finishedAt: null,
    error: null,
    result: null,
    ...overrides
  }
}

const snapshotData = (status: string, progress: Record<string, number>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ status, progress, currentItem: 'pages/b.md', error: null, result: null, ...extra })

/** listJobs(status): RUNNING → [job], QUEUED → []; параметр — чтобы следить за фильтром. */
function activeJobs(running: JobResponse[], queued: JobResponse[] = []) {
  mockListJobs.mockImplementation(async (status: string) => (status === 'RUNNING' ? running : queued))
}

function mountPanel() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(AdminJobsPanel, { global: { plugins: [i18n, pinia] } })
}

describe('AdminJobsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    FakeEventSource.reset()
    window.localStorage.setItem('token', 'tok')
    activeJobs([])
    mockGetJob.mockResolvedValue(job())
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    window.localStorage.clear()
  })

  it('renders nothing and opens no stream while there are no active jobs', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    expect(mockListJobs).toHaveBeenCalledWith('RUNNING', 1)
    expect(mockListJobs).toHaveBeenCalledWith('QUEUED', 1)
    expect(wrapper.find('[data-testid="admin-jobs"]').exists()).toBe(false)
    expect(FakeEventSource.instances).toHaveLength(0)
  })

  it('subscribes to the active job and updates the progress bar, failed count and current item on snapshots', async () => {
    activeJobs([job()])
    const wrapper = mountPanel()
    await flushPromises()

    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.last().url).toBe('/api/jobs/j1/events')
    expect(wrapper.get('[data-testid="job-type"]').text()).toMatch(/Reindex|Переиндексация/)
    expect(wrapper.get('[data-testid="job-status"]').text()).toMatch(/Running|Выполняется/)
    expect(wrapper.get('[data-testid="job-progress"]').text()).toMatch(/3 (of|из) 10/)
    expect(wrapper.get('[data-testid="job-current"]').text()).toBe('pages/a.md')
    expect(wrapper.get('[data-testid="admin-jobs"]').classes()).not.toContain('is-finished')
    expect(wrapper.find('[data-testid="job-failed"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="job-errors-toggle"]').exists()).toBe(false)

    FakeEventSource.last().emit('snapshot', snapshotData('RUNNING', { total: 10, done: 7, failed: 2 }))
    await flushPromises()

    expect(wrapper.get('[data-testid="job-progress"]').text()).toMatch(/7 (of|из) 10/)
    const bar = wrapper.get('.progress-bar')
    expect((bar.element as HTMLElement).style.width).toBe('70%')
    expect(bar.classes()).not.toContain('indeterminate')
    expect(wrapper.get('[data-testid="job-failed"]').text()).toMatch(/2/)
    expect(wrapper.get('[data-testid="job-current"]').text()).toBe('pages/b.md')
    expect(wrapper.get('[data-testid="job-errors-toggle"]').text()).toMatch(/\(2\)/)
  })

  it('shows an indeterminate bar for a queued job without a total', async () => {
    activeJobs([], [job({ status: 'QUEUED', progress: { total: 0, done: 0, failed: 0 }, currentItem: null })])
    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.get('[data-testid="job-status"]').text()).toMatch(/Queued|В очереди/)
    expect(wrapper.get('.progress-bar').classes()).toContain('indeterminate')
    expect(wrapper.find('[data-testid="job-current"]').exists()).toBe(false)
    expect(FakeEventSource.last().url).toBe('/api/jobs/j1/events')
  })

  it('shows the terminal status, result summary and a dismiss button on end', async () => {
    activeJobs([job()])
    const wrapper = mountPanel()
    await flushPromises()

    FakeEventSource.last().emit('end', snapshotData('SUCCEEDED', { total: 10, done: 10, failed: 1 }, {
      result: { total: 10, reindexed: 9, failed: 1 }
    }))
    await flushPromises()

    const status = wrapper.get('[data-testid="job-status"]')
    expect(status.text()).toMatch(/Succeeded|Выполнено/)
    expect(status.classes()).toContain('status-succeeded')
    expect(wrapper.get('[data-testid="job-result"]').text()).toMatch(/9 reindexed of 10|9 из 10/)
    expect(wrapper.find('.progress-track').exists()).toBe(false)
    expect(FakeEventSource.last().close).toHaveBeenCalled()

    await wrapper.get('[data-testid="job-dismiss"]').trigger('click')
    expect(wrapper.find('[data-testid="admin-jobs"]').exists()).toBe(false)
  })

  it('renders FAILED in red with the job error and per-item errors on demand', async () => {
    activeJobs([job({ type: 'BUNDLE_IMPORT', progress: { total: 5, done: 5, failed: 2 } })])
    mockGetJob.mockResolvedValue(job({
      type: 'BUNDLE_IMPORT',
      status: 'FAILED',
      progress: { total: 5, done: 5, failed: 2 },
      error: 'zip corrupted',
      result: { errorsOmitted: 3 },
      perItemErrors: [{ item: 'notes/a.md', message: 'bad frontmatter' }, { item: 'notes/b.md', message: 'duplicate slug' }]
    }))
    const wrapper = mountPanel()
    await flushPromises()

    FakeEventSource.last().emit('end', snapshotData('FAILED', { total: 5, done: 5, failed: 2 }, {
      error: 'zip corrupted',
      result: { total: 5, createdPages: 0, createdFolders: 0, attachments: 0, skipped: 0, failed: 2, errorsOmitted: 3 }
    }))
    await flushPromises()

    const status = wrapper.get('[data-testid="job-status"]')
    expect(status.classes()).toContain('status-failed')
    expect(wrapper.get('[data-testid="job-error"]').text()).toBe('zip corrupted')
    expect(wrapper.get('[data-testid="job-result"]').text()).toMatch(/2 failed|ошибок: 2/)

    expect(wrapper.find('[data-testid="job-errors"]').exists()).toBe(false)
    await wrapper.get('[data-testid="job-errors-toggle"]').trigger('click')
    await flushPromises()

    expect(mockGetJob).toHaveBeenCalledWith('j1')
    const errors = wrapper.get('[data-testid="job-errors"]').text()
    expect(errors).toContain('notes/a.md')
    expect(errors).toContain('bad frontmatter')
    expect(errors).toContain('notes/b.md')
    expect(errors).toMatch(/3/)

    await wrapper.get('[data-testid="job-errors-toggle"]').trigger('click')
    expect(wrapper.find('[data-testid="job-errors"]').exists()).toBe(false)
  })

  it('reports a lost connection after repeated stream failures and retries on click', async () => {
    activeJobs([job()])
    const wrapper = mountPanel()
    await flushPromises()

    for (let attempt = 0; attempt < 6; attempt++) {
      FakeEventSource.last().fail()
      vi.advanceTimersByTime(3000)
    }
    await flushPromises()

    expect(FakeEventSource.instances).toHaveLength(6)
    const lost = wrapper.get('[data-testid="job-connection-lost"]')
    expect(lost.text()).toMatch(/Connection lost|Соединение потеряно/)

    await lost.get('button').trigger('click')
    await flushPromises()

    expect(FakeEventSource.instances).toHaveLength(7)
    expect(wrapper.find('[data-testid="job-connection-lost"]').exists()).toBe(false)
  })

  it('settles the job by GET when it vanished from the list without an end event', async () => {
    activeJobs([job()])
    const wrapper = mountPanel()
    await flushPromises()

    // соединение рвалось: `end` не дошёл, задача уже завершена и в списке RUNNING/QUEUED её нет
    activeJobs([])
    mockGetJob.mockResolvedValue(job({ status: 'SUCCEEDED', progress: { total: 10, done: 10, failed: 0 }, currentItem: null, finishedAt: '2026-12-20T10:05:00Z' }))
    vi.advanceTimersByTime(10_000)
    await flushPromises()

    expect(mockGetJob).toHaveBeenCalledWith('j1')
    expect(wrapper.get('[data-testid="job-status"]').text()).toMatch(/Succeeded|Выполнено/)
    expect(wrapper.find('.progress-track').exists()).toBe(false)
  })

  it('still switches to the new job when settle of the previous one fails', async () => {
    activeJobs([job()])
    const wrapper = mountPanel()
    await flushPromises()
    expect(FakeEventSource.last().url).toBe('/api/jobs/j1/events')

    // j1 исчезла из RUNNING, появилась j2; GET j1 упал (сеть/401) — тик не должен срываться
    activeJobs([job({ id: 'j2', type: 'FULL_SYNC' })])
    mockGetJob.mockRejectedValue(new Error('network'))
    vi.advanceTimersByTime(10_000)
    await flushPromises()

    expect(mockGetJob).toHaveBeenCalledWith('j1')
    expect(wrapper.get('[data-testid="job-type"]').text()).toMatch(/Disk sync|Синхронизация с диска/)
    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.last().url).toBe('/api/jobs/j2/events')
    expect(wrapper.find('.progress-track').exists()).toBe(true)
  })

  it('keeps the vanished job active and retries settle on the next tick when it fails', async () => {
    activeJobs([job()])
    const wrapper = mountPanel()
    await flushPromises()

    activeJobs([])
    mockGetJob.mockRejectedValueOnce(new Error('network'))
    vi.advanceTimersByTime(10_000)
    await flushPromises()

    // задача остаётся активной до следующего тика, где settle повторяется
    expect(wrapper.get('[data-testid="job-status"]').text()).toMatch(/Running|Выполняется/)
    expect(FakeEventSource.instances).toHaveLength(1)

    mockGetJob.mockResolvedValue(job({ status: 'FAILED', progress: { total: 10, done: 10, failed: 4 }, currentItem: null, error: 'boom' }))
    vi.advanceTimersByTime(10_000)
    await flushPromises()

    expect(mockGetJob).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid="job-status"]').text()).toMatch(/Failed|Ошибка/)
    expect(wrapper.get('[data-testid="job-error"]').text()).toBe('boom')
  })

  it('shows the retry prompt instead of stale progress when the end payload is malformed', async () => {
    activeJobs([job()])
    const wrapper = mountPanel()
    await flushPromises()

    // сервер закрыл соединение с битым end: без финального снапшота 'ended' молча показывал бы
    // устаревший прогресс — вместо этого error + Retry
    FakeEventSource.last().emit('end', 'not json')
    await flushPromises()

    const lost = wrapper.get('[data-testid="job-connection-lost"]')
    expect(lost.text()).toMatch(/Connection lost|Соединение потеряно/)
    expect(wrapper.find('.progress-track').exists()).toBe(true)
    expect(FakeEventSource.last().close).toHaveBeenCalled()

    await lost.get('button').trigger('click')
    await flushPromises()

    expect(FakeEventSource.instances).toHaveLength(2)
    expect(wrapper.find('[data-testid="job-connection-lost"]').exists()).toBe(false)
  })

  it('polls the list on an interval and switches to a newly started job', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.find('[data-testid="admin-jobs"]').exists()).toBe(false)

    activeJobs([job({ id: 'j2', type: 'FULL_SYNC' })])
    vi.advanceTimersByTime(10_000)
    await flushPromises()

    expect(wrapper.get('[data-testid="job-type"]').text()).toMatch(/Disk sync|Синхронизация с диска/)
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(FakeEventSource.last().url).toBe('/api/jobs/j2/events')
  })
})
