import type { FolderTreeNode } from '@/types'

/** Папки от корня до страницы. Пустой массив — страница в корне. null — страницы нет в дереве. */
export function ancestorFolderIds(nodes: FolderTreeNode[], slug: string): string[] | null {
  function walk(list: FolderTreeNode[], trail: string[]): string[] | null {
    for (const node of list) {
      if (node.type === 'page' && node.slug === slug) return trail
      if (node.type === 'folder') {
        const found = walk(node.children, [...trail, node.id])
        if (found) return found
      }
    }
    return null
  }

  return walk(nodes, [])
}
