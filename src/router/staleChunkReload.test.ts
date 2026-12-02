import { describe, expect, it, vi } from 'vitest'
import { isStaleChunkLoadError, reloadStaleChunkOnce, STALE_CHUNK_RELOAD_KEY } from './staleChunkReload'

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) }
  }
}

describe('stale chunk reload', () => {
  it('recognizes a module served as html and a failed dynamic import', () => {
    expect(isStaleChunkLoadError(new TypeError("'text/html' is not a valid JavaScript MIME type for module script"))).toBe(true)
    expect(isStaleChunkLoadError(new TypeError('Failed to fetch dynamically imported module'))).toBe(true)
    expect(isStaleChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isStaleChunkLoadError(new Error('history API failed'))).toBe(false)
  })

  it('reloads the target once and ignores the same path after that', () => {
    const storage = memoryStorage()
    const assign = vi.fn()

    expect(reloadStaleChunkOnce('/page/note/history', storage, assign)).toBe(true)
    expect(reloadStaleChunkOnce('/page/note/history', storage, assign)).toBe(false)
    expect(assign).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledWith('/page/note/history')
    expect(storage.data.get(STALE_CHUNK_RELOAD_KEY)).toBe('/page/note/history')
  })
})
