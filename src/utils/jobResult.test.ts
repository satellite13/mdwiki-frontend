import { beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeJobResult } from './jobResult'

describe('summarizeJobResult', () => {
  const t = vi.fn((key: string, params?: Record<string, unknown>) => `${key} ${JSON.stringify(params)}`)

  beforeEach(() => {
    t.mockClear()
  })

  it('translates the per-type result with its numeric keys as params', () => {
    expect(summarizeJobResult('REINDEX_ALL', { total: 10, reindexed: 9, failed: 1 }, t))
      .toBe('admin.jobs.result.REINDEX_ALL {"reindexed":9,"total":10,"failed":1}')
    expect(summarizeJobResult('FULL_SYNC', { total: 3, added: 1, updated: 1, removed: 0, attachmentsAdded: 4, failed: 0 }, t))
      .toBe('admin.jobs.result.FULL_SYNC {"added":1,"updated":1,"removed":0,"attachmentsAdded":4,"failed":0}')
    expect(summarizeJobResult('BUNDLE_IMPORT', { total: 2, createdPages: 1, createdFolders: 1, attachments: 0, skipped: 0, failed: 0, errors: [] }, t))
      .toBe('admin.jobs.result.BUNDLE_IMPORT {"createdPages":1,"createdFolders":1,"attachments":0,"skipped":0,"failed":0}')
  })

  it('returns null for a missing or unfamiliar result instead of guessing', () => {
    expect(summarizeJobResult('REINDEX_ALL', null, t)).toBeNull()
    expect(summarizeJobResult('FULL_SYNC', { added: 1 }, t)).toBeNull()
    expect(summarizeJobResult('BUNDLE_IMPORT', { createdPages: 'many', createdFolders: 1, attachments: 0, skipped: 0, failed: 0 }, t)).toBeNull()
    expect(summarizeJobResult('FULL_SYNC', [{ added: 1 }], t)).toBeNull()
    expect(t).not.toHaveBeenCalled()
  })
})
