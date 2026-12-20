<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getJob, isTerminalJobStatus, listJobs, type JobPerItemError, type JobResponse } from '@/api/jobs'
import type { JobEventSnapshot } from '@/api/jobEvents'
import { useJobEvents } from '@/composables/useJobEvents'
import { summarizeJobResult } from '@/utils/jobResult'

/**
 * Опрос списка задач, пока панель смонтирована: SSE даёт прогресс одной задачи, но не сообщает
 * о новых (их запускают и через API/MCP) и не доставит `end`, если соединение оборвалось.
 */
const POLL_MS = 10_000

const { t } = useI18n()

/** Активная (QUEUED/RUNNING) задача — из списка, её прогресс — по SSE. */
const activeJob = ref<JobResponse | null>(null)
/** Последняя завершённая: показывается, пока её не скроют или не появится новая активная. */
const finished = ref<{ job: JobResponse; snapshot: JobEventSnapshot } | null>(null)
const dismissed = ref(false)

const jobId = computed(() => activeJob.value?.id ?? null)
const { snapshot, state, reconnect } = useJobEvents({
  jobId,
  onEnd: (final) => {
    const job = activeJob.value
    if (job) finish(job, final)
  }
})

/** Показываем активную задачу, иначе незакрытую завершённую, иначе ничего. */
const view = computed(() => {
  const job = activeJob.value
  if (job) return { job, snapshot: snapshot.value ?? toSnapshot(job), finished: false }
  const done = finished.value
  if (done && !dismissed.value) return { job: done.job, snapshot: done.snapshot, finished: true }
  return null
})

const progress = computed(() => view.value?.snapshot.progress ?? { total: 0, done: 0, failed: 0 })
const failed = computed(() => progress.value.failed)
/** null, пока total неизвестен (QUEUED / самый старт) — полоса неопределённая. */
const percent = computed(() => {
  const { total, done } = progress.value
  return total > 0 ? Math.min(100, Math.round((100 * done) / total)) : null
})
const resultSummary = computed(() => {
  const current = view.value
  return current?.finished ? summarizeJobResult(current.job.type, current.snapshot.result, t) : null
})
/** BUNDLE_IMPORT: сколько per-item errors не попало в cap на API. */
const omittedErrors = computed(() => {
  const result: unknown = view.value?.snapshot.result
  return typeof result === 'object' && result !== null && 'errorsOmitted' in result && typeof result.errorsOmitted === 'number'
    ? result.errorsOmitted
    : 0
})

/** Per-item errors раскрываются по кнопке: в SSE-снапшоте их нет — только GET /api/jobs/{id}. */
const errorsOpen = ref(false)
const perItemErrors = ref<JobPerItemError[] | null>(null)
const errorsLoading = ref(false)
let errorsJobId: string | null = null

async function toggleErrors() {
  errorsOpen.value = !errorsOpen.value
  const job = view.value?.job
  if (!errorsOpen.value || !job || perItemErrors.value) return
  errorsJobId = job.id
  errorsLoading.value = true
  try {
    const detail = await getJob(job.id)
    if (errorsJobId === job.id) perItemErrors.value = detail.perItemErrors ?? []
  } catch {
    if (errorsJobId === job.id) perItemErrors.value = []
  } finally {
    errorsLoading.value = false
  }
}

function resetErrors() {
  errorsOpen.value = false
  perItemErrors.value = null
  errorsJobId = null
}

function finish(job: JobResponse, final: JobEventSnapshot) {
  finished.value = { job: { ...job, status: final.status }, snapshot: final }
  dismissed.value = false
  resetErrors()
  if (activeJob.value?.id === job.id) activeJob.value = null
}

function toSnapshot(job: JobResponse): JobEventSnapshot {
  return {
    status: job.status,
    progress: job.progress,
    currentItem: job.currentItem,
    error: job.error,
    result: job.result
  }
}

let pollTimer: ReturnType<typeof setTimeout> | null = null
let polling = false
let mounted = true

async function poll() {
  if (polling) return
  polling = true
  try {
    const [running, queued] = await Promise.all([listJobs('RUNNING', 1), listJobs('QUEUED', 1)])
    const next = running[0] ?? queued[0] ?? null
    const current = activeJob.value
    if (current && next?.id !== current.id) {
      // Ошибка settle (сеть, 401) не должна ронять весь тик: иначе catch выше глотал бы его,
      // next не присваивался, и панель застревала на устаревшей активной задаче.
      try {
        await settle(current)
      } catch {
        // Задача остаётся активной — settle повторится на следующем тике.
      }
    }
    if (next && next.id !== activeJob.value?.id) {
      resetErrors()
      activeJob.value = next
    }
  } catch {
    // Сеть или 401 (logout — перехватчик axios): молча попробуем на следующем тике.
  } finally {
    polling = false
  }
}

/** Активная задача пропала из списка, а `end` не пришёл (соединение рвалось): досчитываем итог одним GET. */
async function settle(job: JobResponse) {
  const detail = await getJob(job.id)
  if (isTerminalJobStatus(detail.status)) finish(job, toSnapshot(detail))
  else activeJob.value = null
}

function schedulePoll() {
  pollTimer = setTimeout(async () => {
    await poll()
    if (mounted) schedulePoll()
  }, POLL_MS)
}

onMounted(async () => {
  await poll()
  if (mounted) schedulePoll()
})

onBeforeUnmount(() => {
  mounted = false
  if (pollTimer) clearTimeout(pollTimer)
})
</script>

<template>
  <section
    v-if="view"
    class="admin-jobs"
    :aria-label="t('admin.jobs.title')"
    data-testid="admin-jobs"
  >
    <div class="jobs-head">
      <div class="jobs-title">
        <span class="job-type" data-testid="job-type">{{ t(`admin.jobs.type.${view.job.type}`) }}</span>
        <span
          class="job-status"
          :class="`status-${view.snapshot.status.toLowerCase()}`"
          data-testid="job-status"
        >{{ t(`admin.jobs.status.${view.snapshot.status}`) }}</span>
      </div>
      <div class="jobs-actions">
        <button
          v-if="failed > 0"
          type="button"
          class="btn-secondary btn-sm"
          data-testid="job-errors-toggle"
          :aria-expanded="errorsOpen"
          @click="toggleErrors"
        >{{ t('admin.jobs.errorsToggle', { count: failed }) }}</button>
        <button
          v-if="view.finished"
          type="button"
          class="btn-secondary btn-sm"
          data-testid="job-dismiss"
          @click="dismissed = true"
        >{{ t('common.hide') }}</button>
      </div>
    </div>

    <template v-if="!view.finished">
      <div
        class="progress-track"
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="percent ?? undefined"
        :aria-label="t('admin.jobs.progress')"
      >
        <div
          class="progress-bar"
          :class="{ indeterminate: percent === null }"
          :style="percent === null ? undefined : { width: `${percent}%` }"
        />
      </div>
      <p class="jobs-meta">
        <span data-testid="job-progress">{{ t('admin.jobs.progress', { done: progress.done, total: progress.total }) }}</span>
        <span v-if="failed > 0" class="jobs-failed" data-testid="job-failed">{{ t('admin.jobs.failed', { count: failed }) }}</span>
        <span v-if="view.snapshot.currentItem" class="jobs-current" data-testid="job-current">{{ view.snapshot.currentItem }}</span>
      </p>
      <p v-if="state === 'error'" class="jobs-error" role="alert" data-testid="job-connection-lost">
        {{ t('admin.jobs.connectionLost') }}
        <button type="button" class="btn-secondary btn-sm" @click="reconnect">{{ t('common.retry') }}</button>
      </p>
    </template>

    <template v-else>
      <p v-if="view.snapshot.error" class="jobs-error" data-testid="job-error">{{ view.snapshot.error }}</p>
      <p v-if="resultSummary" class="jobs-result" data-testid="job-result">{{ resultSummary }}</p>
    </template>

    <ul v-if="errorsOpen" class="jobs-errors" data-testid="job-errors">
      <li v-for="(entry, index) in perItemErrors ?? []" :key="index">
        <span class="err-item">{{ entry.item }}</span>
        <span class="err-message">{{ entry.message }}</span>
      </li>
      <li v-if="errorsLoading" class="jobs-errors-empty">{{ t('common.loading') }}</li>
      <li v-else-if="!perItemErrors?.length" class="jobs-errors-empty">{{ t('admin.jobs.noErrorsDetail') }}</li>
      <li v-if="omittedErrors > 0" class="jobs-errors-empty">{{ t('admin.jobs.errorsOmitted', { count: omittedErrors }) }}</li>
    </ul>
  </section>
</template>

<style scoped>
.admin-jobs {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0 0 24px;
  padding: 14px 16px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-bg-secondary);
}

.jobs-head,
.jobs-title,
.jobs-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.jobs-head {
  justify-content: space-between;
}

.job-type {
  font-size: 1rem;
  font-family: var(--font-body);
  font-weight: 600;
}

.job-status {
  font-family: var(--font-mono);
  font-size: 12px;
  padding: 3px 8px;
  border-radius: 4px;
  font-weight: 500;
  color: var(--color-primary);
  background: var(--color-primary-light);
}

.job-status.status-succeeded {
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 12%, transparent);
}

.job-status.status-failed {
  color: var(--color-danger);
  background: color-mix(in srgb, var(--color-danger) 12%, transparent);
}

.job-status.status-cancelled {
  color: var(--color-text-muted);
  background: var(--color-bg-tertiary);
}

.progress-track {
  height: 6px;
  border-radius: 999px;
  background: var(--color-bg-tertiary);
  overflow: hidden;
}

.progress-bar {
  height: 100%;
  border-radius: inherit;
  background: var(--color-primary);
}

.progress-bar.indeterminate {
  width: 36%;
  animation: jobs-progress-slide 1.2s ease-in-out infinite;
}

.jobs-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0;
  font-size: 13px;
  color: var(--color-text);
}

.jobs-failed {
  color: var(--color-danger);
  font-weight: 600;
}

.jobs-current {
  flex-basis: 100%;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--color-text-muted);
  word-break: break-all;
}

.jobs-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 13px;
  color: var(--color-danger);
  word-break: break-word;
}

.jobs-result {
  margin: 0;
  font-size: 13px;
  color: var(--color-text);
}

.jobs-errors {
  margin: 0;
  padding: 8px 12px;
  max-height: 12rem;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  font-family: var(--font-mono);
  font-size: 12px;
}

.jobs-errors li {
  display: flex;
  gap: 10px;
  padding: 2px 0;
  word-break: break-all;
}

.jobs-errors .err-item {
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.jobs-errors .err-message {
  color: var(--color-danger);
}

.jobs-errors-empty {
  color: var(--color-text-muted);
  font-family: var(--font-body);
}

@keyframes jobs-progress-slide {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(280%);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .progress-bar:not(.indeterminate) {
    transition: width 0.2s ease;
  }
}

@media (prefers-reduced-motion: reduce) {
  .progress-bar.indeterminate {
    width: 100%;
    animation: none;
  }
}
</style>
