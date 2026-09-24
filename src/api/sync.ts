import client from './client'
import { invalidatePageIndex } from '@/services/pageIndex'

interface WikiSyncResult {
  added: number
  updated: number
  removed: number
  attachmentsAdded?: number
}

export interface WikiReindexResult {
  total: number
  reindexed: number
  failed: number
}

/** Полная синхронизация markdown из wiki-content ↔ БД (только ADMIN на API). */
export async function postWikiFullSync() {
  const res = await client.post<WikiSyncResult>('/sync', undefined, {
    timeout: 900_000
  })
  invalidatePageIndex()
  return res
}

export async function postWikiReindex() {
  // Reindex всех страниц через LM Studio/Ollama занимает минуты; nginx и axios
  // должны ждать дольше дефолтных 60s (иначе 504 на прокси).
  const res = await client.post<WikiReindexResult>('/sync/reindex', undefined, {
    timeout: 900_000
  })
  invalidatePageIndex()
  return res
}
