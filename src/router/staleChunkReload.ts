export const STALE_CHUNK_RELOAD_KEY = 'mdwiki-stale-chunk-reload'

const STALE_CHUNK_ERROR = /not a valid JavaScript MIME type|dynamically imported module|module script failed/i

export function isStaleChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return STALE_CHUNK_ERROR.test(message)
}

type ReloadStorage = Pick<Storage, 'getItem' | 'setItem'>

/** One full reload after a lazy chunk 404, so an open tab picks up the new build. */
export function reloadStaleChunkOnce(
  fullPath: string,
  storage: ReloadStorage,
  assign: (url: string) => void
): boolean {
  if (storage.getItem(STALE_CHUNK_RELOAD_KEY) === fullPath) return false
  storage.setItem(STALE_CHUNK_RELOAD_KEY, fullPath)
  assign(fullPath)
  return true
}
