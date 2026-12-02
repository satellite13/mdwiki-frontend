import { createPinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DocumentTree from './DocumentTree.vue'
import { i18n, setLocale } from '@/i18n'

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useRoute: () => ({ params: {}, fullPath: '/' })
}))
vi.mock('@/composables/useTreeSse', () => ({
  useTreeSse: () => {}
}))
vi.mock('@/api/folders', () => ({
  getFolderTree: vi.fn().mockResolvedValue({ data: [] })
}))
vi.mock('@/api/tags', () => ({
  listTags: vi.fn().mockResolvedValue({ data: [] })
}))
vi.mock('@/services/pageIndex', () => ({
  getPages: vi.fn().mockResolvedValue([]),
  invalidatePageIndex: vi.fn()
}))

function mountTree(collapsible = true) {
  return mount(DocumentTree, {
    props: { collapsible },
    global: {
      plugins: [createPinia(), i18n],
      stubs: {
        SidebarVersions: true,
        BundleExportModal: true,
        BundleImportModal: true
      }
    }
  })
}

describe('DocumentTree sidebar collapse', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setLocale('en')
  })

  it('hides the documents panel from the panel header', async () => {
    const wrapper = mountTree()
    await flushPromises()
    const button = wrapper.get('[data-testid="documents-sidebar-toggle"]')

    expect(button.attributes('aria-label')).toBe('Hide documents panel')
    await button.trigger('click')
    expect(window.localStorage.getItem('mdwiki-documents-sidebar-hidden')).toBe('1')
  })

  it('omits the collapse control in the mobile drawer', async () => {
    const wrapper = mountTree(false)
    await flushPromises()
    expect(wrapper.find('[data-testid="documents-sidebar-toggle"]').exists()).toBe(false)
  })
})
