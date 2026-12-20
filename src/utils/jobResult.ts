import type { JobType } from '@/api/jobs'

type Translate = (key: string, params?: Record<string, unknown>) => string

/** Ключи `result` каждого типа задач — зеркалируют handler'ы на API (ReindexAll/FullSync/BundleImport JobHandler). */
const RESULT_KEYS: Record<JobType, readonly string[]> = {
  REINDEX_ALL: ['reindexed', 'total', 'failed'],
  FULL_SYNC: ['added', 'updated', 'removed', 'attachmentsAdded', 'failed'],
  BUNDLE_IMPORT: ['createdPages', 'createdFolders', 'attachments', 'skipped', 'failed']
}

/**
 * Однострочная сводка `result` завершённой задачи или `null` — если результата ещё нет
 * или у него неизвестная форма (не все ключи типа — числа): тогда панель показывает только прогресс.
 */
export function summarizeJobResult(type: JobType, result: unknown, t: Translate): string | null {
  if (!isRecord(result)) return null
  const params: Record<string, unknown> = {}
  for (const key of RESULT_KEYS[type]) {
    const value = result[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) return null
    params[key] = value
  }
  return t(`admin.jobs.result.${type}`, params)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
