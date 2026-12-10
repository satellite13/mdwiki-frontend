import { describe, expect, it } from 'vitest'
import {
  DIAGRAM_VIEW_INSETS,
  DIAGRAM_ZOOM_MAX,
  DIAGRAM_ZOOM_STEP,
  fitViewport,
  normalizeWheelDeltaY,
  panBy,
  parseSvgContentSize,
  wheelZoomFactor,
  zoomAtPoint
} from './diagramViewport'

describe('parseSvgContentSize', () => {
  it('uses the viewBox when mermaid sets width to 100%', () => {
    expect(parseSvgContentSize({
      viewBox: '0 0 640.5 480',
      width: '100%',
      height: null
    })).toEqual({ width: 640.5, height: 480 })
  })

  it('falls back to numeric width and height', () => {
    expect(parseSvgContentSize({
      viewBox: null,
      width: '320px',
      height: '180'
    })).toEqual({ width: 320, height: 180 })
  })

  it('ignores a percentage size without a viewBox', () => {
    expect(parseSvgContentSize({
      viewBox: null,
      width: '100%',
      height: '100%'
    })).toBeNull()
  })
})

describe('fitViewport', () => {
  it('enlarges a diagram that is smaller than the stage', () => {
    const content = { width: 200, height: 100 }
    const stage = { width: 1000, height: 800 }
    const fitted = fitViewport(content, stage)
    const availW = stage.width - DIAGRAM_VIEW_INSETS.left - DIAGRAM_VIEW_INSETS.right
    const availH = stage.height - DIAGRAM_VIEW_INSETS.top - DIAGRAM_VIEW_INSETS.bottom

    expect(fitted.scale).toBeGreaterThan(1)
    expect(fitted.scale).toBeCloseTo(Math.min(availW / content.width, availH / content.height))
    expect(fitted.x).toBeCloseTo(DIAGRAM_VIEW_INSETS.left)
    expect(fitted.y).toBeGreaterThan(DIAGRAM_VIEW_INSETS.top)
  })
})

describe('zoomAtPoint', () => {
  it('keeps the cursor point fixed while scaling past the native size', () => {
    const zoomed = zoomAtPoint({ scale: 1, x: 0, y: 0 }, { x: 100, y: 50 }, 2)
    expect(zoomed).toEqual({ scale: 2, x: -100, y: -50 })
  })

  it('does not shift the diagram once the scale limit is reached', () => {
    const capped = zoomAtPoint({ scale: DIAGRAM_ZOOM_MAX, x: 12, y: 8 }, { x: 40, y: 40 }, DIAGRAM_ZOOM_STEP)
    expect(capped).toEqual({ scale: DIAGRAM_ZOOM_MAX, x: 12, y: 8 })
  })
})

describe('wheel zoom', () => {
  it('zooms in when the wheel scrolls up', () => {
    expect(wheelZoomFactor(normalizeWheelDeltaY(-100, 0))).toBeGreaterThan(1.2)
    expect(wheelZoomFactor(normalizeWheelDeltaY(100, 0))).toBeLessThan(0.85)
    expect(wheelZoomFactor(0)).toBe(1)
    expect(normalizeWheelDeltaY(1, 1)).toBe(16)
  })
})

describe('panBy', () => {
  it('moves the diagram without changing scale', () => {
    expect(panBy({ scale: 2, x: 10, y: 20 }, 5, -3)).toEqual({ scale: 2, x: 15, y: 17 })
  })
})
