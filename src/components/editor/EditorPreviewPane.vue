<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import EditorFindBar from '@/components/editor/EditorFindBar.vue'
import ReadingToc from './ReadingToc.vue'
import type { TocItem } from './tocTypes'
import type { ReadingTheme } from '@/types'
import { useHorizontalDragResize } from '@/composables/useHorizontalDragResize'
import {
  READING_SIDE_PAD_DEFAULT,
  readingSidePadFromDrag,
  type ReadingMarginEdge
} from './readingPreferences'

const props = defineProps<{
  isReading: boolean
  readingTheme: ReadingTheme
  showToc: boolean
  readingTocItems: TocItem[]
  previewHtml: string
  readingPreviewStyle?: Record<string, string>
  readingSidePad?: number
  findOpen?: boolean
  findQuery?: string
  findStatusLabel?: string
}>()

const emit = defineEmits<{
  click: [event: MouseEvent]
  scroll: [event: Event]
  selectHeading: [id: string]
  copyHeading: [item: TocItem]
  mouseup: [event: MouseEvent]
  mousedown: [event: MouseEvent]
  touchend: [event: TouchEvent]
  'update:findQuery': [value: string]
  'update:readingSidePad': [value: number]
  findNext: []
  findPrev: []
  findClose: []
}>()

const { t } = useI18n()
const rootEl = ref<HTMLElement | null>(null)
const marginDragging = ref(false)
const { startResizeDrag } = useHorizontalDragResize()

const paneStyle = computed(() => {
  if (!props.isReading || props.readingSidePad == null) return undefined
  return { '--reading-side-pad': `${props.readingSidePad}px` }
})

function onSelectHeading(id: string) {
  emit('selectHeading', id)
}

function startMarginDrag(edge: ReadingMarginEdge, event: MouseEvent) {
  if (props.readingSidePad == null) return
  event.preventDefault()
  event.stopPropagation()
  const startX = event.clientX
  const startPad = props.readingSidePad
  startResizeDrag(event, {
    onStart: () => {
      marginDragging.value = true
    },
    onMove: (moveEvent) => {
      emit('update:readingSidePad', readingSidePadFromDrag(startPad, startX, moveEvent.clientX, edge))
    },
    onEnd: () => {
      marginDragging.value = false
    }
  })
}

function resetMargin() {
  emit('update:readingSidePad', READING_SIDE_PAD_DEFAULT)
}

defineExpose({
  rootEl
})
</script>

<template>
  <div class="preview-shell">
    <EditorFindBar
      :open="props.findOpen ?? false"
      :query="props.findQuery ?? ''"
      :status-label="props.findStatusLabel ?? ''"
      @update:query="emit('update:findQuery', $event)"
      @next="emit('findNext')"
      @prev="emit('findPrev')"
      @close="emit('findClose')"
    />
    <div
      ref="rootEl"
      class="preview-pane"
      :style="paneStyle"
      :class="[
        { 'mode-reading': props.isReading },
        { 'reading-theme-white': props.isReading && props.readingTheme === 'white' },
        { 'reading-theme-paper': props.isReading && props.readingTheme === 'paper' },
        { 'reading-theme-dark': props.isReading && props.readingTheme === 'dark' },
        { 'margin-dragging': marginDragging }
      ]"
      @click="emit('click', $event)"
      @scroll="emit('scroll', $event)"
      @mouseup="emit('mouseup', $event)"
      @mousedown="emit('mousedown', $event)"
      @touchend="emit('touchend', $event)"
    >
      <div class="reading-layout" :class="{ 'with-toc': props.showToc }">
        <div class="reading-column">
          <button
            v-if="props.isReading"
            type="button"
            class="reading-margin-handle reading-margin-handle-left"
            :aria-label="`${t('reading.sideMargin')}. ${t('reading.sideMarginHint')}`"
            tabindex="-1"
            @mousedown="startMarginDrag('left', $event)"
            @dblclick="resetMargin"
          >
            <span class="reading-margin-grip">
              <span class="material-symbols-outlined notranslate" translate="no" aria-hidden="true">width</span>
              <span class="reading-margin-tip">{{ t('reading.sideMarginHint') }}</span>
            </span>
          </button>
          <div class="preview-content markdown-body" :style="props.readingPreviewStyle" v-html="props.previewHtml" />
          <button
            v-if="props.isReading"
            type="button"
            class="reading-margin-handle reading-margin-handle-right"
            :aria-label="`${t('reading.sideMargin')}. ${t('reading.sideMarginHint')}`"
            tabindex="-1"
            @mousedown="startMarginDrag('right', $event)"
            @dblclick="resetMargin"
          >
            <span class="reading-margin-grip">
              <span class="material-symbols-outlined notranslate" translate="no" aria-hidden="true">width</span>
              <span class="reading-margin-tip">{{ t('reading.sideMarginHint') }}</span>
            </span>
          </button>
        </div>
        <ReadingToc
          v-if="props.showToc"
          :items="props.readingTocItems"
          :theme="props.readingTheme"
          @select="onSelectHeading"
          @copy="emit('copyHeading', $event)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.preview-shell {
  position: relative;
  min-height: 0;
  height: 100%;
}

.preview-pane {
  min-height: 0;
  height: 100%;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-bg);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 14px;
}

.preview-pane :deep(mark.find-match) {
  color: inherit;
  background: color-mix(in srgb, var(--color-primary, #0969da) 22%, transparent);
  border-radius: 2px;
}

.preview-pane :deep(mark.find-match-active) {
  background: color-mix(in srgb, var(--color-warning, #d97706) 55%, transparent);
  outline: 1px solid color-mix(in srgb, var(--color-warning, #d97706) 80%, transparent);
}

.preview-content {
  width: 100%;
}

.reading-layout {
  width: 100%;
}

.reading-column {
  position: relative;
  min-width: 0;
}

.reading-margin-handle {
  display: none;
}

.reading-layout.with-toc {
  display: grid;
  grid-template-columns: minmax(0, 920px) 240px;
  gap: 24px;
  align-items: start;
  justify-content: center;
}

.preview-pane.mode-reading {
  border: none;
  border-radius: 0;
  padding: 28px clamp(56px, 10vw, 220px);
  background: var(--color-bg);
  --reading-surface: var(--color-bg);
  position: relative;
}

.preview-pane.mode-reading .preview-content {
  max-width: 920px;
  margin: 0 auto;
  line-height: 1.75;
}

/* In reading mode keep headings on baseline and shift body text slightly right. */
.preview-pane.mode-reading :deep(.markdown-body p),
.preview-pane.mode-reading :deep(.markdown-body ul),
.preview-pane.mode-reading :deep(.markdown-body ol),
.preview-pane.mode-reading :deep(.markdown-body blockquote),
.preview-pane.mode-reading :deep(.markdown-body pre),
.preview-pane.mode-reading :deep(.markdown-body table) {
  margin-left: 0.6rem;
}

.preview-pane :deep(.markdown-body h1),
.preview-pane :deep(.markdown-body h2),
.preview-pane :deep(.markdown-body h3),
.preview-pane :deep(.markdown-body h4),
.preview-pane :deep(.markdown-body h5),
.preview-pane :deep(.markdown-body h6) {
  text-decoration: none !important;
  border-bottom: none !important;
  padding-bottom: 0 !important;
}

.preview-pane :deep(.markdown-body h1 > a),
.preview-pane :deep(.markdown-body h2 > a),
.preview-pane :deep(.markdown-body h3 > a),
.preview-pane :deep(.markdown-body h4 > a),
.preview-pane :deep(.markdown-body h5 > a),
.preview-pane :deep(.markdown-body h6 > a) {
  text-decoration: none !important;
  border-bottom: none !important;
}

.preview-pane :deep(.markdown-body h1 > a:hover),
.preview-pane :deep(.markdown-body h2 > a:hover),
.preview-pane :deep(.markdown-body h3 > a:hover),
.preview-pane :deep(.markdown-body h4 > a:hover),
.preview-pane :deep(.markdown-body h5 > a:hover),
.preview-pane :deep(.markdown-body h6 > a:hover),
.preview-pane :deep(.markdown-body h1 > a:focus),
.preview-pane :deep(.markdown-body h2 > a:focus),
.preview-pane :deep(.markdown-body h3 > a:focus),
.preview-pane :deep(.markdown-body h4 > a:focus),
.preview-pane :deep(.markdown-body h5 > a:focus),
.preview-pane :deep(.markdown-body h6 > a:focus) {
  text-decoration: none !important;
  border-bottom: none !important;
}

.preview-pane.reading-theme-white {
  background: #ffffff;
  --reading-surface: #ffffff;
}

.preview-pane.reading-theme-paper {
  background: #f6f1e3;
  --reading-surface: #f6f1e3;
}

.preview-pane.reading-theme-dark {
  background: #0f1115;
  --reading-surface: #1c212b;
  color: #e7ecf3;
}

@media (max-width: 1100px) {
  .reading-layout.with-toc {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 767px) {
  .preview-pane {
    padding: 10px;
    border-radius: 6px;
  }

  .preview-pane.mode-reading {
    padding: 16px 14px;
  }
}

@media (min-width: 768px) and (max-width: 1023px) {
  .preview-pane.mode-reading {
    padding: 20px clamp(20px, 5vw, 48px);
  }
}

@media (min-width: 1024px) {
  .preview-pane.mode-reading {
    padding-inline: var(--reading-side-pad, 96px);
  }

  .preview-pane.mode-reading .preview-content {
    max-width: none;
    padding-inline: 40px;
  }

  .preview-pane.mode-reading.margin-dragging {
    cursor: ew-resize;
    user-select: none;
  }

  .preview-pane.mode-reading .reading-margin-handle {
    display: block;
    position: absolute;
    top: 0;
    bottom: 0;
    width: 36px;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: ew-resize;
    z-index: 4;
    outline: none;
  }

  .preview-pane.mode-reading .reading-margin-handle-left {
    left: -18px;
  }

  .preview-pane.mode-reading .reading-margin-handle-right {
    right: -18px;
  }

  .preview-pane.mode-reading .reading-margin-handle::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: 1px;
    transform: translateX(-50%);
    background: color-mix(in srgb, currentColor 22%, transparent);
  }

  .reading-column:has(.reading-margin-handle:hover) .reading-margin-handle::before,
  .preview-pane.mode-reading.margin-dragging .reading-margin-handle::before {
    background: color-mix(in srgb, var(--color-primary) 70%, transparent);
  }

  .preview-pane.mode-reading .reading-margin-grip {
    position: sticky;
    top: calc(50vh - 24px);
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 48px;
    margin: 0 auto;
    border: 1px solid color-mix(in srgb, var(--color-primary) 55%, var(--color-border));
    border-radius: 10px;
    background: var(--reading-surface, var(--color-bg));
    color: var(--color-primary);
    box-shadow: 0 1px 4px color-mix(in srgb, currentColor 14%, transparent);
  }

  .preview-pane.mode-reading .reading-margin-grip .material-symbols-outlined {
    font-size: 20px;
  }

  .reading-column:has(.reading-margin-handle:hover) .reading-margin-grip,
  .preview-pane.mode-reading.margin-dragging .reading-margin-grip {
    border-color: var(--color-primary);
    box-shadow: 0 2px 8px color-mix(in srgb, var(--color-primary) 28%, transparent);
  }

  .preview-pane.mode-reading .reading-margin-tip {
    position: absolute;
    top: 50%;
    z-index: 2;
    width: max-content;
    max-width: 220px;
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--color-text);
    color: var(--color-bg);
    font-family: var(--font-body);
    font-size: 12px;
    font-weight: 500;
    line-height: 1.35;
    text-align: start;
    white-space: normal;
    opacity: 0;
    pointer-events: none;
    transform: translateY(-50%);
    transition: opacity 0.15s ease;
  }

  .preview-pane.mode-reading .reading-margin-handle-left .reading-margin-tip {
    left: calc(100% + 10px);
  }

  .preview-pane.mode-reading .reading-margin-handle-right .reading-margin-tip {
    right: calc(100% + 10px);
  }

  .preview-pane.mode-reading .reading-margin-handle:hover .reading-margin-tip {
    opacity: 1;
  }

  .reading-layout.with-toc {
    grid-template-columns: minmax(0, 1fr) 240px;
  }
}
</style>
