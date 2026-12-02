<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute } from 'vue-router'
import AppHeader from './AppHeader.vue'
import AppSidebar from './AppSidebar.vue'
import VerticalPaneResizer from '@/components/ui/VerticalPaneResizer.vue'
import { useBreakpoint } from '@/composables/useBreakpoint'
import { useHorizontalDragResize } from '@/composables/useHorizontalDragResize'
import { useEditorUiStore } from '@/stores/editorUi'
import { useI18n } from 'vue-i18n'
import {
  clampDocumentsSidebarWidth,
  DEFAULT_DOCUMENTS_SIDEBAR_WIDTH,
  readDocumentsSidebarWidthPref,
  writeDocumentsSidebarWidthPref
} from './sidebarPreferences'

const { t } = useI18n()
const route = useRoute()
const editorUi = useEditorUiStore()
const { isReadingMode, mobileSidebarOpen, documentsSidebarHidden } = storeToRefs(editorUi)
const { isMobile, isTablet, isDesktop } = useBreakpoint()
const appBodyRef = ref<HTMLElement | null>(null)
const sidebarWidth = ref(readDocumentsSidebarWidthPref())
const sidebarDragging = ref(false)
const { startResizeDrag, clearDragListeners } = useHorizontalDragResize()

const effectiveSidebarWidth = computed(() => {
  if (isMobile.value) return 0
  if (isTablet.value) return 220
  return sidebarWidth.value
})

const showSidebarResizer = computed(
  () => isDesktop.value && !isReadingMode.value && !documentsSidebarHidden.value
)
const showInlineSidebar = computed(
  () => !isMobile.value && !isReadingMode.value && !documentsSidebarHidden.value
)
const showSidebarReveal = computed(
  () => !isMobile.value && !isReadingMode.value && documentsSidebarHidden.value
)
const showMobileSidebar = computed(() => isMobile.value && !isReadingMode.value)

function startSidebarResize(event: MouseEvent) {
  if (isReadingMode.value || !isDesktop.value) return
  const body = appBodyRef.value
  if (!body) return
  const rect = body.getBoundingClientRect()
  startResizeDrag(event, {
    onStart: () => {
      sidebarDragging.value = true
    },
    onMove: (moveEvent) => {
      const raw = moveEvent.clientX - rect.left
      const nextWidth = clampDocumentsSidebarWidth(raw)
      sidebarWidth.value = nextWidth
      writeDocumentsSidebarWidthPref(nextWidth)
    },
    onEnd: () => {
      sidebarDragging.value = false
    }
  })
}

function resetSidebarWidth() {
  sidebarWidth.value = DEFAULT_DOCUMENTS_SIDEBAR_WIDTH
  writeDocumentsSidebarWidthPref(DEFAULT_DOCUMENTS_SIDEBAR_WIDTH)
}

function onKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault()
    const searchInput = document.querySelector('.search-form input') as HTMLInputElement
    searchInput?.focus()
  }
}

watch(() => route.fullPath, () => {
  editorUi.closeMobileOverlays()
})

watch(isMobile, (mobile) => {
  if (!mobile) editorUi.closeMobileSidebar()
})

onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  clearDragListeners()
})
</script>

<template>
  <div
    class="app-layout"
    :class="{
      'reading-mode': isReadingMode,
      'mobile-sidebar-open': mobileSidebarOpen
    }"
  >
    <AppHeader v-if="!isReadingMode" />
    <div ref="appBodyRef" class="app-body" :class="{ resizing: sidebarDragging }">
      <AppSidebar
        v-if="showInlineSidebar"
        :width="effectiveSidebarWidth"
        variant="inline"
      />
      <AppSidebar
        v-if="showMobileSidebar"
        :width="0"
        variant="drawer"
        :open="mobileSidebarOpen"
      />
      <button
        v-if="showMobileSidebar && mobileSidebarOpen"
        type="button"
        class="sidebar-backdrop"
        :aria-label="t('layout.closeSidebar')"
        @click="editorUi.closeMobileSidebar()"
      />
      <VerticalPaneResizer
        v-if="showSidebarResizer"
        :dragging="sidebarDragging"
        :ariaLabel="t('layout.resizeSidebar')"
        @mousedown="startSidebarResize"
        @dblclick="resetSidebarWidth"
      />
      <button
        v-if="showSidebarReveal"
        type="button"
        class="sidebar-reveal"
        data-testid="documents-sidebar-reveal"
        :aria-label="t('layout.showSidebar')"
        :title="t('layout.showSidebar')"
        @click="editorUi.toggleDocumentsSidebar()"
      >
        <span class="material-symbols-outlined notranslate" translate="no">chevron_right</span>
      </button>
      <main class="app-main">
        <router-view v-slot="{ Component }">
          <Transition name="page-fade" mode="out-in">
            <component :is="Component" />
          </Transition>
        </router-view>
      </main>
    </div>
  </div>
</template>

<style scoped>
.app-layout {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  overscroll-behavior: none;
}

.app-body {
  display: flex;
  flex: 1;
  min-height: 0;
  position: relative;
}

.app-body.resizing {
  cursor: col-resize;
  user-select: none;
}

.app-main {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 24px 32px;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--color-bg);
}

.app-main:has(.workspace) {
  overflow: hidden;
  overscroll-behavior: none;
}

.app-main:has(.workspace) > :deep(*) {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.app-layout.reading-mode .app-main {
  padding: 0;
}

.sidebar-reveal {
  flex-shrink: 0;
  width: 28px;
  border: none;
  border-right: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-muted);
  cursor: pointer;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 14px 0 0;
}

.sidebar-reveal:hover {
  color: var(--color-text);
  background: var(--color-bg-hover);
}

.sidebar-reveal .material-symbols-outlined {
  font-size: 20px;
  line-height: 1;
}

.sidebar-backdrop {
  position: fixed;
  inset: var(--app-header-height) 0 0 0;
  z-index: 90;
  border: none;
  padding: 0;
  margin: 0;
  background: rgba(15, 17, 21, 0.45);
  cursor: pointer;
}

/* Page transitions */
@media (prefers-reduced-motion: no-preference) {
  .page-fade-enter-active,
  .page-fade-leave-active {
    transition: opacity 0.2s ease, transform 0.2s ease;
  }

  .page-fade-enter-from {
    opacity: 0;
    transform: translateY(8px);
  }

  .page-fade-leave-to {
    opacity: 0;
    transform: translateY(-8px);
  }
}

@media (max-width: 1023px) {
  .app-main {
    padding: 16px 20px;
  }
}

@media (max-width: 767px) {
  .app-main {
    padding: 12px 14px;
  }

  .app-layout.mobile-sidebar-open .app-main {
    overflow: hidden;
  }
}
</style>
