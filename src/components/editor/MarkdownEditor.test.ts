import { createPinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MarkdownEditor from './MarkdownEditor.vue'
import { i18n } from '@/i18n'

vi.mock('@/services/pageIndex', () => ({
  getPages: vi.fn().mockResolvedValue([])
}))
vi.mock('@/api/annotations', () => ({
  listAnnotations: vi.fn().mockResolvedValue({ data: [] })
}))

const EditorToolbarStub = {
  props: ['readonly', 'historyActions', 'modeSwitchActions'],
  template: `
    <div class="editor-toolbar-stub" :data-readonly="String(readonly)">
      <button
        v-for="action in historyActions"
        :key="action.key"
        :class="'history-' + action.key"
        @click="action.onClick"
      />
      <button
        v-for="action in modeSwitchActions"
        :key="action.key"
        :class="action.key"
        @click="action.onClick"
      />
      <button v-if="!readonly" class="formatting-control" />
    </div>
  `
}

const PreviewPaneStub = {
  props: ['findOpen', 'showToc', 'readingSidePad'],
  emits: ['mouseup'],
  template:
    '<div class="preview-pane-stub" :data-show-toc="String(showToc)" :data-find-open="String(findOpen)" :data-side-pad="readingSidePad"><button class="preview-mouseup" @mouseup="$emit(\'mouseup\', $event)" /></div>'
}

const ReadingToolbarStub = {
  props: ['tocVisible', 'annotationsVisible', 'sidePad'],
  emits: ['find', 'exportMarkdown', 'exportPdf', 'exit', 'update:tocVisible', 'update:annotationsVisible', 'update:sidePad'],
  template: `
    <div class="reading-toolbar-stub" :data-toc-visible="String(tocVisible)" :data-side-pad="sidePad">
      <button
        class="reading-toc"
        @click="$emit('update:tocVisible', !tocVisible)"
      />
      <button
        class="reading-annotations"
        @click="$emit('update:annotationsVisible', !annotationsVisible)"
      />
      <button class="reading-find" @click="$emit('find')" />
      <button class="reading-export-md" @click="$emit('exportMarkdown')" />
      <button class="reading-export-pdf" @click="$emit('exportPdf')" />
      <button class="reading-exit" @click="$emit('exit')" />
    </div>
  `
}

function mountEditor(readonly = true) {
  return mount(MarkdownEditor, {
    props: {
      modelValue: '# Read only',
      pageSlug: 'read-only',
      readingTitle: 'Read only',
      readonly
    },
    global: {
      plugins: [createPinia(), i18n],
      stubs: {
        EditorToolbar: EditorToolbarStub,
        EditorPreviewPane: PreviewPaneStub,
        EditorInputPane: { template: '<textarea class="editor-input-stub" />' },
        ReadingToolbar: ReadingToolbarStub,
        AnnotationPanel: true,
        AnnotationPopup: true,
        AnnotationComment: true,
        VerticalPaneResizer: true,
        RouterLink: { template: '<a><slot /></a>' }
      }
    }
  })
}

describe('MarkdownEditor readonly', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    })
  })

  it.each(['editor', 'split'])('ignores saved %s mode and exposes only readonly controls', async (savedMode) => {
    window.localStorage.setItem('mdwiki-editor-mode', savedMode)
    const wrapper = mountEditor()
    await flushPromises()

    expect(wrapper.emitted('mode-change')?.[0]).toEqual(['preview'])
    expect(wrapper.find('.editor-input-stub').exists()).toBe(false)
    expect(wrapper.find('.formatting-control').exists()).toBe(false)
    expect(wrapper.find('.history-save').exists()).toBe(false)
    expect(wrapper.find('.history-find').exists()).toBe(true)
    expect(wrapper.find('.mode-editor').exists()).toBe(false)
    expect(wrapper.find('.mode-split').exists()).toBe(false)
    expect(wrapper.find('.mode-preview').exists()).toBe(true)
    expect(wrapper.find('.mode-reading').exists()).toBe(true)
  })

  it('blocks save and annotation creation while keeping reading find and exports', async () => {
    window.localStorage.setItem('mdwiki-editor-mode', 'preview')
    const wrapper = mountEditor()
    await flushPromises()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }))
    expect(wrapper.emitted('save')).toBeUndefined()

    await wrapper.get('.mode-reading').trigger('click')
    await flushPromises()
    expect(wrapper.find('.reading-find').exists()).toBe(true)
    expect(wrapper.find('.reading-export-md').exists()).toBe(true)
    expect(wrapper.find('.reading-export-pdf').exists()).toBe(true)
    await wrapper.get('.reading-export-md').trigger('click')
    expect(wrapper.emitted('exportMarkdown')).toHaveLength(1)

    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'Read only',
      getRangeAt: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 10 }) }),
      removeAllRanges: vi.fn()
    })
    await wrapper.get('.preview-mouseup').trigger('mouseup')
    expect(wrapper.find('.annotation-floating-btn').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'AnnotationPopup' }).exists()).toBe(false)

    await wrapper.get('.reading-exit').trigger('click')
    await flushPromises()
    expect(wrapper.find('.mode-preview').exists()).toBe(true)
  })

  it('hides editing icons in preview mode for editors', async () => {
    window.localStorage.setItem('mdwiki-editor-mode', 'preview')
    const wrapper = mountEditor(false)
    await flushPromises()

    expect(wrapper.find('.formatting-control').exists()).toBe(false)
    expect(wrapper.find('.history-undo').exists()).toBe(false)
    expect(wrapper.find('.history-redo').exists()).toBe(false)
    expect(wrapper.find('.history-find').exists()).toBe(true)
    expect(wrapper.find('.mode-editor').exists()).toBe(true)
    expect(wrapper.find('.mode-split').exists()).toBe(true)
    expect(wrapper.find('.mode-preview').exists()).toBe(true)

    await wrapper.get('.mode-editor').trigger('click')
    await flushPromises()
    expect(wrapper.find('.formatting-control').exists()).toBe(true)
    expect(wrapper.find('.history-undo').exists()).toBe(true)
  })

  it('localizes the add annotation action', async () => {
    i18n.global.locale.value = 'ru'
    window.localStorage.setItem('mdwiki-editor-mode', 'preview')
    const wrapper = mountEditor(false)
    await wrapper.get('.mode-reading').trigger('click')
    await flushPromises()
    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'Read only',
      getRangeAt: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 10 }) }),
      removeAllRanges: vi.fn()
    })

    await wrapper.get('.preview-mouseup').trigger('mouseup')

    expect(wrapper.get('.annotation-floating-btn').text()).toContain('Добавить аннотацию')
    wrapper.unmount()
    i18n.global.locale.value = 'en'
  })

  it('restores a hidden toc and saved side padding after reload', async () => {
    window.localStorage.setItem('mdwiki-editor-mode', 'reading')
    window.localStorage.setItem('mdwiki-reading-toc-visible', '0')
    window.localStorage.setItem('mdwiki-reading-side-pad', '180')
    const wrapper = mountEditor()
    await flushPromises()

    const toolbar = wrapper.get('.reading-toolbar-stub')
    expect(toolbar.attributes('data-toc-visible')).toBe('false')
    expect(wrapper.get('.preview-pane-stub').attributes('data-side-pad')).toBe('180')

    await wrapper.get('.reading-toc').trigger('click')
    expect(window.localStorage.getItem('mdwiki-reading-toc-visible')).toBe('1')
    expect(toolbar.attributes('data-toc-visible')).toBe('true')
  })
})
