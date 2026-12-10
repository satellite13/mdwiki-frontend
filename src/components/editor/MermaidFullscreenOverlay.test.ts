import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import MermaidFullscreenOverlay from './MermaidFullscreenOverlay.vue'
import { i18n, setLocale } from '@/i18n'
import { DIAGRAM_ZOOM_STEP, fitViewport } from '@/utils/diagramViewport'

const SMALL_DIAGRAM = '<svg viewBox="0 0 200 100" width="100%" style="max-width:200px"></svg>'

function mockStageBox(stage: HTMLElement, width: number, height: number) {
  Object.defineProperty(stage, 'clientWidth', { configurable: true, value: width })
  Object.defineProperty(stage, 'clientHeight', { configurable: true, value: height })
  stage.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON() { return {} }
  })
}

function canvasScale(wrapper: ReturnType<typeof mount>) {
  const transform = (wrapper.get('.mermaid-fs-canvas').element as HTMLElement).style.transform
  return Number(transform.match(/scale\(([^)]+)\)/)?.[1])
}

describe('MermaidFullscreenOverlay', () => {
  it('shows the diagram svg and closes from the toolbar button, overlay click, and Escape', async () => {
    setLocale('en')
    const wrapper = mount(MermaidFullscreenOverlay, {
      props: { svgHtml: '<svg id="wide-chart"></svg>' },
      global: { plugins: [i18n] },
      attachTo: document.body
    })
    await flushPromises()

    expect(wrapper.get('[role="dialog"]').attributes('aria-label')).toBe('Diagram')
    expect(wrapper.html()).toContain('id="wide-chart"')

    await wrapper.get('[aria-label="Close"]').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)

    wrapper.unmount()
    const again = mount(MermaidFullscreenOverlay, {
      props: { svgHtml: '<svg id="wide-chart"></svg>' },
      global: { plugins: [i18n] },
      attachTo: document.body
    })
    await again.get('.mermaid-fs-overlay').trigger('click')
    expect(again.emitted('close')).toHaveLength(1)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(again.emitted('close')?.length).toBeGreaterThanOrEqual(2)
    again.unmount()
  })

  it('fits a small diagram to the window and zooms it further without zooming the browser', async () => {
    setLocale('en')
    const wrapper = mount(MermaidFullscreenOverlay, {
      props: { svgHtml: SMALL_DIAGRAM },
      global: { plugins: [i18n] },
      attachTo: document.body
    })
    await flushPromises()

    const stage = wrapper.get('.mermaid-fs-stage').element as HTMLElement
    mockStageBox(stage, 1000, 800)
    const svg = wrapper.get('svg').element as SVGElement
    await wrapper.get('[aria-label="Fit to window (0)"]').trigger('click')

    const fitted = fitViewport({ width: 200, height: 100 }, { width: 1000, height: 800 })
    expect(canvasScale(wrapper)).toBeCloseTo(fitted.scale)
    expect(fitted.scale).toBeGreaterThan(1)
    expect(svg.style.maxWidth).toBe('none')
    expect(svg.style.width).toBe('200px')

    await wrapper.get('[aria-label="Zoom in (+)"]').trigger('click')
    expect(canvasScale(wrapper)).toBeCloseTo(fitted.scale * DIAGRAM_ZOOM_STEP)

    const wheel = new WheelEvent('wheel', { deltaY: -100, clientX: 500, clientY: 400, cancelable: true, bubbles: true })
    wrapper.get('.mermaid-fs-overlay').element.dispatchEvent(wheel)
    await flushPromises()
    expect(wheel.defaultPrevented).toBe(true)
    expect(canvasScale(wrapper)).toBeGreaterThan(fitted.scale * DIAGRAM_ZOOM_STEP)

    wrapper.unmount()
  })
})
