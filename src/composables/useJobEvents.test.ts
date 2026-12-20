import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { useJobEvents } from './useJobEvents'
import { FakeEventSource } from '@/test/fakeEventSource'

vi.mock('event-source-polyfill', async () => {
  const { FakeEventSource } = await import('@/test/fakeEventSource')
  return { EventSourcePolyfill: FakeEventSource }
})

const snapshotData = (status: string, done: number) =>
  JSON.stringify({ status, progress: { total: 10, done, failed: 0 }, currentItem: 'a.md', error: null, result: null })

function setup() {
  const jobId = ref<string | null>(null)
  const onSnapshot = vi.fn()
  const onEnd = vi.fn()
  let events!: ReturnType<typeof useJobEvents>
  const Host = defineComponent({
    setup() {
      events = useJobEvents({ jobId, onSnapshot, onEnd })
      return () => null
    }
  })
  const wrapper = mount(Host)
  return { wrapper, jobId, events, onSnapshot, onEnd }
}

describe('useJobEvents', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    setActivePinia(createPinia())
    window.localStorage.setItem('token', 'tok')
    // Только setTimeout/clearTimeout: flushPromises идёт через setImmediate и должен остаться настоящим.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    window.localStorage.clear()
  })

  it('subscribes with the bearer token in the header, not in the URL', async () => {
    const { jobId, events } = setup()

    jobId.value = 'job-1'
    await nextTick()

    expect(FakeEventSource.instances).toHaveLength(1)
    const source = FakeEventSource.last()
    expect(source.url).toBe('/api/jobs/job-1/events')
    expect(source.options?.headers?.Authorization).toBe('Bearer tok')
    expect(source.url).not.toContain('token')
    expect(events.state.value).toBe('connecting')
    expect(events.snapshot.value).toBeNull()
  })

  it('does not subscribe without a job or without a token', async () => {
    // auth-сторе читает токен из localStorage при создании — store без токена = нет подписки
    window.localStorage.removeItem('token')
    const { jobId, events } = setup()
    expect(FakeEventSource.instances).toHaveLength(0)
    expect(events.state.value).toBe('idle')

    jobId.value = 'job-1'
    await nextTick()

    expect(FakeEventSource.instances).toHaveLength(0)
    expect(events.state.value).toBe('idle')
  })

  it('updates the snapshot on every snapshot event and ignores malformed payloads', async () => {
    const { jobId, events, onSnapshot } = setup()
    jobId.value = 'job-1'
    await nextTick()
    const source = FakeEventSource.last()

    source.emit('snapshot', 'not json')
    await nextTick()
    expect(events.snapshot.value).toBeNull()
    expect(events.state.value).toBe('connecting')
    expect(onSnapshot).not.toHaveBeenCalled()

    source.emit('snapshot', snapshotData('RUNNING', 3))
    await nextTick()
    expect(events.snapshot.value).toMatchObject({ status: 'RUNNING', progress: { total: 10, done: 3, failed: 0 } })
    expect(events.state.value).toBe('streaming')

    source.emit('snapshot', snapshotData('RUNNING', 7))
    await nextTick()
    expect(events.snapshot.value?.progress.done).toBe(7)
    expect(onSnapshot).toHaveBeenCalledTimes(2)
  })

  it('closes the stream on end and never reconnects', async () => {
    const { jobId, events, onEnd } = setup()
    jobId.value = 'job-1'
    await nextTick()
    const source = FakeEventSource.last()
    source.emit('snapshot', snapshotData('RUNNING', 9))

    source.emit('end', snapshotData('SUCCEEDED', 10))
    await nextTick()
    vi.advanceTimersByTime(60_000)

    expect(events.state.value).toBe('ended')
    expect(events.snapshot.value?.status).toBe('SUCCEEDED')
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ status: 'SUCCEEDED' }))
    expect(source.close).toHaveBeenCalledTimes(1)
    expect(FakeEventSource.instances).toHaveLength(1)
  })

  it('marks the state as error when the end payload is malformed', async () => {
    const { jobId, events, onEnd } = setup()
    jobId.value = 'job-1'
    await nextTick()
    const source = FakeEventSource.last()
    source.emit('snapshot', snapshotData('RUNNING', 9))

    // сервер закрыл соединение, но финального снапшота нет: молчаливый 'ended' оставлял бы
    // устаревший прогресс (9/10) без признака, что стрим мёртв
    source.emit('end', 'not json')
    await nextTick()
    vi.advanceTimersByTime(60_000)

    expect(events.state.value).toBe('error')
    expect(events.snapshot.value?.progress.done).toBe(9)
    expect(onEnd).not.toHaveBeenCalled()
    expect(source.close).toHaveBeenCalledTimes(1)
    expect(FakeEventSource.instances).toHaveLength(1)

    // Retry: переподписка с нуля — терминальная задача отдаст снапшот + end сразу
    events.reconnect()
    expect(FakeEventSource.instances).toHaveLength(2)
    expect(events.state.value).toBe('connecting')
  })

  it('reconnect() cancels a pending reconnect timer', async () => {
    const { jobId, events } = setup()
    jobId.value = 'job-1'
    await nextTick()

    FakeEventSource.last().fail() // переподписка запланирована через 3 с
    expect(events.state.value).toBe('connecting')

    events.reconnect()
    expect(FakeEventSource.instances).toHaveLength(2)
    const manual = FakeEventSource.last()

    // запланированный реконнект погашен: подписки ручного reconnect() не закрыли и третьей нет
    vi.advanceTimersByTime(3000)
    expect(FakeEventSource.instances).toHaveLength(2)
    expect(manual.close).not.toHaveBeenCalled()
  })

  it('reconnects with a delay after an error and a snapshot resets the attempt counter', async () => {
    const { jobId, events } = setup()
    jobId.value = 'job-1'
    await nextTick()
    const first = FakeEventSource.last()

    first.fail()
    expect(first.close).toHaveBeenCalledTimes(1)
    expect(events.state.value).toBe('connecting')
    vi.advanceTimersByTime(2999)
    expect(FakeEventSource.instances).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.last().url).toBe('/api/jobs/job-1/events')

    FakeEventSource.last().emit('snapshot', snapshotData('RUNNING', 1))
    await nextTick()
    for (let round = 0; round < 10; round++) {
      // живой снапшот между обрывами: счётчик ошибок обнуляется, серия дольше лимита не сдаётся
      FakeEventSource.last().emit('snapshot', snapshotData('RUNNING', 1))
      FakeEventSource.last().fail()
      vi.advanceTimersByTime(3000)
    }
    expect(events.state.value).toBe('connecting')
    expect(FakeEventSource.instances).toHaveLength(12)
  })

  it('gives up after consecutive errors and reconnect() starts over', async () => {
    const { jobId, events } = setup()
    jobId.value = 'job-1'
    await nextTick()

    for (let attempt = 0; attempt < 5; attempt++) {
      FakeEventSource.last().fail()
      vi.advanceTimersByTime(3000)
    }
    expect(FakeEventSource.instances).toHaveLength(6)
    expect(events.state.value).toBe('connecting')

    FakeEventSource.last().fail()
    expect(events.state.value).toBe('error')
    vi.advanceTimersByTime(60_000)
    expect(FakeEventSource.instances).toHaveLength(6)

    events.reconnect()
    expect(FakeEventSource.instances).toHaveLength(7)
    expect(events.state.value).toBe('connecting')
    FakeEventSource.last().emit('snapshot', snapshotData('RUNNING', 2))
    await nextTick()
    expect(events.state.value).toBe('streaming')
  })

  it('resubscribes when the job id changes and closes the previous stream', async () => {
    const { jobId, events } = setup()
    jobId.value = 'job-1'
    await nextTick()
    const first = FakeEventSource.last()
    first.emit('snapshot', snapshotData('RUNNING', 1))

    jobId.value = 'job-2'
    await nextTick()

    expect(first.close).toHaveBeenCalledTimes(1)
    expect(FakeEventSource.instances).toHaveLength(2)
    expect(FakeEventSource.last().url).toBe('/api/jobs/job-2/events')
    expect(events.snapshot.value).toBeNull()
    expect(events.state.value).toBe('connecting')

    jobId.value = null
    await nextTick()
    expect(FakeEventSource.last().close).toHaveBeenCalledTimes(1)
    expect(events.state.value).toBe('idle')
  })

  it('closes the stream and cancels a pending reconnect on unmount', async () => {
    const { wrapper, jobId } = setup()
    jobId.value = 'job-1'
    await nextTick()
    const source = FakeEventSource.last()
    source.fail()

    wrapper.unmount()
    vi.advanceTimersByTime(60_000)

    expect(source.close).toHaveBeenCalledTimes(1)
    expect(FakeEventSource.instances).toHaveLength(1)
  })
})
