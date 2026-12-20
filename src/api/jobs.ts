import client from './client'

/** Зеркалит JobType / JobStatus (mdwiki-api, model/Job*.kt): `QUEUED → RUNNING → SUCCEEDED | FAILED | CANCELLED`. */
export type JobType = 'REINDEX_ALL' | 'FULL_SYNC' | 'BUNDLE_IMPORT'
export type JobStatus = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED'

export interface JobProgress {
  total: number
  done: number
  failed: number
}

export interface JobPerItemError {
  item: string
  message: string
}

/**
 * Зеркалит JobResponse. `result` — plain JSON, форма зависит от типа (см. summarizeJobResult);
 * `perItemErrors` приходит только из GET по id (в списках ключ опущен).
 */
export interface JobResponse {
  id: string
  type: JobType
  status: JobStatus
  cancelRequested: boolean
  ownerUsername: string
  progress: JobProgress
  currentItem: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  error: string | null
  result: unknown
  perItemErrors?: JobPerItemError[] | null
}

const TERMINAL_STATUSES: ReadonlySet<JobStatus> = new Set<JobStatus>(['SUCCEEDED', 'FAILED', 'CANCELLED'])

export function isTerminalJobStatus(status: JobStatus): boolean {
  return TERMINAL_STATUSES.has(status)
}

/** Список задач (свои; ADMIN видит все) с фильтром по статусу, новые сверху. */
export async function listJobs(status?: JobStatus, limit = 20): Promise<JobResponse[]> {
  const res = await client.get<JobResponse[]>('/jobs', { params: { status, limit } })
  return res.data
}

/** Одна задача вместе с per-item errors (detailed=true на API). */
export async function getJob(id: string): Promise<JobResponse> {
  const res = await client.get<JobResponse>(`/jobs/${encodeURIComponent(id)}`)
  return res.data
}
