export const DIAGRAM_ZOOM_MIN = 0.25
export const DIAGRAM_ZOOM_MAX = 16
export const DIAGRAM_ZOOM_STEP = 1.25

export const DIAGRAM_VIEW_INSETS = { top: 64, right: 24, bottom: 80, left: 24 }

export type DiagramSize = { width: number; height: number }
export type DiagramPoint = { x: number; y: number }
export type DiagramViewport = { scale: number; x: number; y: number }

export function parseSvgContentSize(attrs: {
  viewBox: string | null
  width: string | null
  height: string | null
}): DiagramSize | null {
  const viewBox = attrs.viewBox?.trim()
  if (viewBox) {
    const parts = viewBox.split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts.every((part) => Number.isFinite(part)) && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3] }
    }
  }
  const width = parseLength(attrs.width)
  const height = parseLength(attrs.height)
  if (width && height) return { width, height }
  return null
}

export function fitViewport(
  content: DiagramSize,
  stage: DiagramSize,
  insets = DIAGRAM_VIEW_INSETS
): DiagramViewport {
  const availW = Math.max(stage.width - insets.left - insets.right, 1)
  const availH = Math.max(stage.height - insets.top - insets.bottom, 1)
  if (content.width <= 0 || content.height <= 0) return { scale: 1, x: insets.left, y: insets.top }
  const scale = clampScale(Math.min(availW / content.width, availH / content.height))
  return {
    scale,
    x: insets.left + (availW - content.width * scale) / 2,
    y: insets.top + (availH - content.height * scale) / 2
  }
}

export function zoomAtPoint(viewport: DiagramViewport, origin: DiagramPoint, factor: number): DiagramViewport {
  if (!Number.isFinite(factor) || factor <= 0 || viewport.scale <= 0) return viewport
  const next = clampScale(viewport.scale * factor)
  if (next === viewport.scale) return viewport
  const ratio = next / viewport.scale
  return {
    scale: next,
    x: origin.x - (origin.x - viewport.x) * ratio,
    y: origin.y - (origin.y - viewport.y) * ratio
  }
}

export function panBy(viewport: DiagramViewport, dx: number, dy: number): DiagramViewport {
  return { scale: viewport.scale, x: viewport.x + dx, y: viewport.y + dy }
}

export function normalizeWheelDeltaY(deltaY: number, deltaMode: number): number {
  if (deltaMode === 1) return deltaY * 16
  if (deltaMode === 2) return deltaY * 100
  return deltaY
}

/** One mouse-wheel notch (about 100px) changes the scale by roughly 25%. */
export function wheelZoomFactor(deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1
  return Math.exp(-deltaY * 0.0025)
}

function parseLength(value: string | null): number | null {
  if (!value) return null
  const match = value.trim().match(/^(\d+(?:\.\d+)?)(px)?$/)
  if (!match) return null
  const length = Number(match[1])
  return length > 0 ? length : null
}

function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1
  return Math.min(DIAGRAM_ZOOM_MAX, Math.max(DIAGRAM_ZOOM_MIN, scale))
}
