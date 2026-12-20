import { EventSourcePolyfill } from 'event-source-polyfill'
import type { JobProgress, JobStatus } from './jobs'

/** Must stay above the server tick (500ms keepalive comments); same as tree events. */
const SSE_HEARTBEAT_TIMEOUT_MS = 60_000

/**
 * Payload событий `snapshot` и `end` (JobEventsController.snapshotJson):
 * `{status, progress: {total, done, failed}, currentItem, error, result}` — полный снапшот,
 * поэтому клиенту не нужно накапливать дельты. Per-item errors сюда не входят — GET /api/jobs/{id}.
 */
export interface JobEventSnapshot {
  status: JobStatus
  progress: JobProgress
  currentItem: string | null
  error: string | null
  result: unknown
}

const STATUSES: ReadonlySet<string> = new Set<JobStatus>(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'])

/**
 * SSE-подписка на прогресс одной задачи: `GET /api/jobs/{id}/events`.
 *
 * Токен уходит в заголовке Authorization через polyfill — как createTreeEventsSource: нативный
 * EventSource заголовки не умеет, а `?token=` на API есть лишь как fallback для клиентов без
 * заголовков (JWT в query попадает в access-логи и историю браузера).
 *
 * События: `snapshot` (первый — сразу при подписке, далее при изменении), `end` (терминальный
 * статус, сервер закрывает соединение — клиент обязан вызвать close()). Keepalive-комментарии
 * (`:keepalive`) EventSource не диспатчит — их обрабатывать не нужно.
 */
export function createJobEventsSource(jobId: string, token: string): EventSource {
  return new EventSourcePolyfill(`/api/jobs/${encodeURIComponent(jobId)}/events`, {
    headers: { Authorization: `Bearer ${token}` },
    heartbeatTimeout: SSE_HEARTBEAT_TIMEOUT_MS,
  })
}

/** JSON payload события → снапшот; `null` на битом JSON или неизвестном статусе (событие игнорируется). */
export function parseJobSnapshot(data: string): JobEventSnapshot | null {
  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return null
  }
  if (!isRecord(raw) || typeof raw.status !== 'string' || !STATUSES.has(raw.status)) return null
  const progress = isRecord(raw.progress) ? raw.progress : {}
  const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
  return {
    status: raw.status as JobStatus,
    progress: { total: num(progress.total), done: num(progress.done), failed: num(progress.failed) },
    currentItem: typeof raw.currentItem === 'string' ? raw.currentItem : null,
    error: typeof raw.error === 'string' ? raw.error : null,
    result: raw.result ?? null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
