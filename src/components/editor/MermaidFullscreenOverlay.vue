<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  DIAGRAM_ZOOM_MAX,
  DIAGRAM_ZOOM_MIN,
  DIAGRAM_ZOOM_STEP,
  type DiagramPoint,
  type DiagramSize,
  type DiagramViewport,
  fitViewport,
  normalizeWheelDeltaY,
  panBy,
  parseSvgContentSize,
  wheelZoomFactor,
  zoomAtPoint
} from '@/utils/diagramViewport'

const props = defineProps<{ svgHtml: string }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()

const overlayRef = ref<HTMLElement | null>(null)
const dialogRef = ref<HTMLElement | null>(null)
const stageRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLElement | null>(null)
const viewport = ref<DiagramViewport>({ scale: 1, x: 0, y: 0 })
const panning = ref(false)

const canZoomIn = computed(() => viewport.value.scale < DIAGRAM_ZOOM_MAX - 0.001)
const canZoomOut = computed(() => viewport.value.scale > DIAGRAM_ZOOM_MIN + 0.001)
const canvasStyle = computed(() => ({
  transform: `translate(${viewport.value.x}px, ${viewport.value.y}px) scale(${viewport.value.scale})`
}))

let previousOverflow = ''
let userAdjusted = false
let suppressClick = false
let pointerDownOnDiagram = false
let gestureActive = false
let gestureBase: DiagramViewport | null = null
let contentSize: DiagramSize | null = null
let resizeObserver: ResizeObserver | null = null

type PanSession = {
  start: DiagramViewport
  originX: number
  originY: number
  moved: boolean
  pointerId: number
}
type PinchSession = {
  start: DiagramViewport
  distance: number
  origin: DiagramPoint
}

const activePointers = new Map<number, DiagramPoint>()
let panSession: PanSession | null = null
let pinchSession: PinchSession | null = null

function close() {
  emit('close')
}

function stageSize(): DiagramSize | null {
  const stage = stageRef.value
  if (!stage) return null
  if (stage.clientWidth < 2 || stage.clientHeight < 2) return null
  return { width: stage.clientWidth, height: stage.clientHeight }
}

function stagePoint(clientX: number, clientY: number): DiagramPoint {
  const rect = stageRef.value?.getBoundingClientRect()
  if (!rect) return { x: clientX, y: clientY }
  return { x: clientX - rect.left, y: clientY - rect.top }
}

function readContentSize(svg: SVGSVGElement): DiagramSize | null {
  const parsed = parseSvgContentSize({
    viewBox: svg.getAttribute('viewBox'),
    width: svg.getAttribute('width'),
    height: svg.getAttribute('height')
  })
  if (parsed) return parsed
  try {
    const box = svg.getBBox()
    if (box.width > 0 && box.height > 0) return { width: box.width, height: box.height }
  } catch {
    // getBBox throws while the svg is not rendered
  }
  return null
}

function applyContentSize() {
  const svg = canvasRef.value?.querySelector('svg')
  if (!(svg instanceof SVGSVGElement)) return
  const size = readContentSize(svg)
  if (!size) return
  contentSize = size
  svg.style.width = `${size.width}px`
  svg.style.height = `${size.height}px`
  svg.style.maxWidth = 'none'
  svg.style.maxHeight = 'none'
}

function fit() {
  applyContentSize()
  const stage = stageSize()
  if (!contentSize || !stage) return
  viewport.value = fitViewport(contentSize, stage)
}

function zoomBy(factor: number, origin?: DiagramPoint) {
  const stage = stageSize()
  const point = origin ?? (stage ? { x: stage.width / 2, y: stage.height / 2 } : { x: 0, y: 0 })
  viewport.value = zoomAtPoint(viewport.value, point, factor)
}

function zoomIn() {
  userAdjusted = true
  zoomBy(DIAGRAM_ZOOM_STEP)
}

function zoomOut() {
  userAdjusted = true
  zoomBy(1 / DIAGRAM_ZOOM_STEP)
}

function fitToWindow() {
  userAdjusted = false
  fit()
}

function onWheel(event: WheelEvent) {
  if (gestureActive) return
  const factor = wheelZoomFactor(normalizeWheelDeltaY(event.deltaY, event.deltaMode))
  if (factor === 1) return
  userAdjusted = true
  viewport.value = zoomAtPoint(viewport.value, stagePoint(event.clientX, event.clientY), factor)
}

function onGestureStart(event: Event) {
  event.preventDefault()
  gestureActive = true
  gestureBase = { ...viewport.value }
}

function onGestureChange(event: Event) {
  event.preventDefault()
  const gesture = event as Event & { scale?: number; clientX?: number; clientY?: number }
  if (!gestureBase || !gesture.scale) return
  userAdjusted = true
  viewport.value = zoomAtPoint(
    gestureBase,
    stagePoint(gesture.clientX ?? 0, gesture.clientY ?? 0),
    gesture.scale
  )
}

function onGestureEnd(event: Event) {
  event.preventDefault()
  gestureActive = false
  gestureBase = null
}

function beginPinch() {
  const points = [...activePointers.values()]
  if (points.length < 2) return
  const distance = Math.max(Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y), 1)
  pinchSession = {
    start: { ...viewport.value },
    distance,
    origin: stagePoint((points[0].x + points[1].x) / 2, (points[0].y + points[1].y) / 2)
  }
  panSession = null
  userAdjusted = true
  panning.value = false
}

function onPointerDown(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  suppressClick = false
  pointerDownOnDiagram = !!canvasRef.value?.contains(event.target as Node)
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (activePointers.size >= 2) {
    beginPinch()
    return
  }
  panSession = {
    start: { ...viewport.value },
    originX: event.clientX,
    originY: event.clientY,
    moved: false,
    pointerId: event.pointerId
  }
}

function onPointerMove(event: PointerEvent) {
  if (!activePointers.has(event.pointerId)) return
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (pinchSession && activePointers.size >= 2) {
    const points = [...activePointers.values()].slice(0, 2)
    const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)
    viewport.value = zoomAtPoint(pinchSession.start, pinchSession.origin, distance / pinchSession.distance)
    suppressClick = true
    return
  }
  if (!panSession || panSession.pointerId !== event.pointerId) return
  const dx = event.clientX - panSession.originX
  const dy = event.clientY - panSession.originY
  if (!panSession.moved && Math.hypot(dx, dy) > 4) {
    panSession.moved = true
    userAdjusted = true
    panning.value = true
    stageRef.value?.setPointerCapture(event.pointerId)
  }
  if (panSession.moved) viewport.value = panBy(panSession.start, dx, dy)
}

function onPointerEnd(event: PointerEvent) {
  const moved = panSession?.pointerId === event.pointerId && panSession.moved
  activePointers.delete(event.pointerId)
  if (moved || pinchSession) suppressClick = true
  if (activePointers.size >= 2) {
    beginPinch()
    return
  }
  pinchSession = null
  panning.value = false
  if (activePointers.size === 1) {
    const [pointerId, point] = [...activePointers.entries()][0]
    panSession = {
      start: { ...viewport.value },
      originX: point.x,
      originY: point.y,
      moved: false,
      pointerId
    }
    return
  }
  panSession = null
}

function onStageClick(event: MouseEvent) {
  if (suppressClick) {
    suppressClick = false
    return
  }
  if (pointerDownOnDiagram) return
  if (event.target !== stageRef.value) return
  close()
}

function onDoubleClick(event: MouseEvent) {
  if (!canvasRef.value?.contains(event.target as Node)) return
  userAdjusted = true
  viewport.value = zoomAtPoint(viewport.value, stagePoint(event.clientX, event.clientY), DIAGRAM_ZOOM_STEP)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.altKey || event.metaKey) return
  const zoomInKey = event.key === '+' || event.key === '=' || event.code === 'NumpadAdd'
  const zoomOutKey = event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract'
  const fitKey = !event.ctrlKey && !event.shiftKey && (event.key === '0' || event.code === 'Numpad0')
  if (!zoomInKey && !zoomOutKey && !fitKey) return
  event.preventDefault()
  event.stopPropagation()
  if (fitKey) {
    fitToWindow()
    return
  }
  if (zoomInKey) zoomIn()
  if (zoomOutKey) zoomOut()
}

function bindGestureListeners(target: HTMLElement) {
  target.addEventListener('gesturestart', onGestureStart, { passive: false })
  target.addEventListener('gesturechange', onGestureChange, { passive: false })
  target.addEventListener('gestureend', onGestureEnd, { passive: false })
}

function unbindGestureListeners(target: HTMLElement) {
  target.removeEventListener('gesturestart', onGestureStart)
  target.removeEventListener('gesturechange', onGestureChange)
  target.removeEventListener('gestureend', onGestureEnd)
}

async function layoutDiagram() {
  await nextTick()
  applyContentSize()
  if (!userAdjusted) fit()
}

onMounted(() => {
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  document.addEventListener('keydown', onKeydown, true)
  if (dialogRef.value) bindGestureListeners(dialogRef.value)
  overlayRef.value?.querySelector<HTMLButtonElement>('.mermaid-fs-close')?.focus()
  const stage = stageRef.value
  if (stage && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (!userAdjusted) fit()
    })
    resizeObserver.observe(stage)
  }
  void layoutDiagram()
})

onBeforeUnmount(() => {
  document.body.style.overflow = previousOverflow
  document.removeEventListener('keydown', onKeydown, true)
  if (dialogRef.value) unbindGestureListeners(dialogRef.value)
  resizeObserver?.disconnect()
})

watch(() => props.svgHtml, () => {
  userAdjusted = false
  contentSize = null
  void layoutDiagram()
})
</script>

<template>
  <div
    ref="overlayRef"
    class="mermaid-fs-overlay"
    @click.self="close"
    @wheel.prevent="onWheel"
  >
    <div
      ref="dialogRef"
      class="mermaid-fs-dialog"
      role="dialog"
      aria-modal="true"
      :aria-label="t('editor.mermaidFullscreen')"
    >
      <button
        type="button"
        class="mermaid-fs-close"
        :aria-label="t('common.close')"
        :title="t('common.close')"
        @click="close"
      >
        <span class="material-symbols-outlined notranslate" translate="no">close</span>
      </button>
      <div
        ref="stageRef"
        class="mermaid-fs-stage"
        :class="{ 'is-panning': panning }"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerEnd"
        @pointercancel="onPointerEnd"
        @click="onStageClick"
        @dblclick="onDoubleClick"
      >
        <div ref="canvasRef" class="mermaid-fs-canvas" :style="canvasStyle" v-html="props.svgHtml" />
      </div>
      <div class="mermaid-fs-zoom">
        <button
          type="button"
          class="mermaid-fs-zoom-btn"
          :aria-label="t('editor.zoomOutMermaid')"
          :title="t('editor.zoomOutMermaid')"
          :disabled="!canZoomOut"
          @click="zoomOut"
        >
          <span class="material-symbols-outlined notranslate" translate="no">zoom_out</span>
        </button>
        <button
          type="button"
          class="mermaid-fs-zoom-btn"
          :aria-label="t('editor.zoomFitMermaid')"
          :title="t('editor.zoomFitMermaid')"
          @click="fitToWindow"
        >
          <span class="material-symbols-outlined notranslate" translate="no">fit_screen</span>
        </button>
        <button
          type="button"
          class="mermaid-fs-zoom-btn"
          :aria-label="t('editor.zoomInMermaid')"
          :title="t('editor.zoomInMermaid')"
          :disabled="!canZoomIn"
          @click="zoomIn"
        >
          <span class="material-symbols-outlined notranslate" translate="no">zoom_in</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mermaid-fs-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  background: color-mix(in srgb, var(--color-bg) 18%, rgba(15, 17, 21, 0.78));
  padding: 1rem;
  touch-action: none;
  overscroll-behavior: none;
}

.mermaid-fs-dialog {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.mermaid-fs-close,
.mermaid-fs-zoom-btn {
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-bg);
  color: var(--color-text);
  cursor: pointer;
}

.mermaid-fs-close {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 2;
}

.mermaid-fs-close:hover,
.mermaid-fs-zoom-btn:hover:not(:disabled) {
  background: var(--color-bg-hover);
}

.mermaid-fs-zoom-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.mermaid-fs-zoom {
  position: absolute;
  left: 50%;
  bottom: 0;
  z-index: 2;
  display: flex;
  gap: 8px;
  transform: translateX(-50%);
}

.mermaid-fs-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  touch-action: none;
  cursor: grab;
  user-select: none;
}

.mermaid-fs-stage.is-panning {
  cursor: grabbing;
}

.mermaid-fs-canvas {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
}

.mermaid-fs-canvas :deep(svg) {
  display: block;
  max-width: none !important;
  max-height: none !important;
  background: var(--color-bg);
  border-radius: 8px;
}

.mermaid-fs-canvas :deep(a) {
  cursor: pointer;
}
</style>
