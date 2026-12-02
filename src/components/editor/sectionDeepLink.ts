import type { PageSectionMapResponse } from '@/types'

const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6'
const HIGHLIGHT_MS = 1800
const highlightTimers = new WeakMap<HTMLElement, number>()

export function applySectionMap(root: HTMLElement, map: PageSectionMapResponse): void {
  const headings = Array.from(root.querySelectorAll<HTMLElement>(HEADING_SELECTOR))
  const mappedSections = map.sections.filter((section) => section.heading !== null)
  headings.forEach((heading, index) => {
    const section = mappedSections[index]
    if (section) {
      heading.dataset.sectionKey = section.key
      if (section.stableId) heading.dataset.stableId = section.stableId
      else delete heading.dataset.stableId
    }
  })
}

export function focusSection(root: HTMLElement, sectionKey: string): boolean {
  const heading = Array.from(root.querySelectorAll<HTMLElement>(HEADING_SELECTOR))
    .find((element) =>
      element.dataset.sectionKey === sectionKey ||
      element.dataset.stableId === sectionKey
    )
  if (!heading) return false
  const pending = highlightTimers.get(heading)
  if (pending !== undefined) window.clearTimeout(pending)
  heading.tabIndex = -1
  heading.scrollIntoView({ behavior: 'smooth', block: 'center' })
  heading.focus({ preventScroll: true })
  heading.classList.add('section-deep-link-highlight')
  const timer = window.setTimeout(() => {
    highlightTimers.delete(heading)
    heading.classList.remove('section-deep-link-highlight')
    if (typeof document !== 'undefined' && document.activeElement === heading) heading.blur()
    if (heading.getAttribute('tabindex') === '-1') heading.removeAttribute('tabindex')
  }, HIGHLIGHT_MS)
  highlightTimers.set(heading, timer)
  return true
}
