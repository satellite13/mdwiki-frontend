import { createPinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppLayout from './AppLayout.vue'
import { i18n } from '@/i18n'

vi.mock('vue-router', () => ({
  useRoute: () => ({ fullPath: '/page/a', params: { slug: 'a' } })
}))

function mountLayout() {
  return mount(AppLayout, {
    global: {
      plugins: [createPinia(), i18n],
      stubs: {
        AppHeader: { template: '<header class="header-stub" />' },
        AppSidebar: { template: '<aside class="sidebar-stub" />' },
        VerticalPaneResizer: { template: '<div class="resizer-stub" />' },
        RouterView: { template: '<div class="view-stub" />' }
      }
    }
  })
}

describe('AppLayout documents sidebar', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.innerWidth = 1280
    window.dispatchEvent(new Event('resize'))
  })

  it('shows the sidebar on a desktop workspace', () => {
    const wrapper = mountLayout()
    expect(wrapper.find('.sidebar-stub').exists()).toBe(true)
    expect(wrapper.find('.resizer-stub').exists()).toBe(true)
  })

  it('keeps the sidebar hidden after reload when that choice was saved', async () => {
    window.localStorage.setItem('mdwiki-documents-sidebar-hidden', '1')
    const wrapper = mountLayout()
    expect(wrapper.find('.sidebar-stub').exists()).toBe(false)
    expect(wrapper.find('.resizer-stub').exists()).toBe(false)

    await wrapper.get('[data-testid="documents-sidebar-reveal"]').trigger('click')
    expect(wrapper.find('.sidebar-stub').exists()).toBe(true)
    expect(window.localStorage.getItem('mdwiki-documents-sidebar-hidden')).toBe('0')
  })
})
