import { describe, expect, it } from 'vitest'
import type { FolderTreeNode } from '@/types'
import { ancestorFolderIds } from './treePath'

const tree: FolderTreeNode[] = [
  {
    id: 'folder-books',
    name: 'Books',
    type: 'folder',
    children: [
      {
        id: 'folder-chapter',
        name: 'Chapter',
        type: 'folder',
        children: [
          { id: 'page-intro', name: 'Intro', type: 'page', slug: 'intro', children: [] }
        ]
      }
    ]
  },
  { id: 'page-root', name: 'Root', type: 'page', slug: 'root-note', children: [] }
]

describe('ancestorFolderIds', () => {
  it('returns parent folders from the root down to the page', () => {
    expect(ancestorFolderIds(tree, 'intro')).toEqual(['folder-books', 'folder-chapter'])
  })

  it('returns an empty path for a root page', () => {
    expect(ancestorFolderIds(tree, 'root-note')).toEqual([])
  })

  it('returns null when the page is not in the tree', () => {
    expect(ancestorFolderIds(tree, 'missing')).toBeNull()
  })
})
