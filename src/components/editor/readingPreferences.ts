import { readString, writeString } from '@/utils/localPreferences'
import { clampNumber, readClampedNumberPref, writeClampedNumberPref } from '@/utils/numericPreference'

const READING_TOC_VISIBLE_KEY = 'mdwiki-reading-toc-visible'
const READING_SIDE_PAD_KEY = 'mdwiki-reading-side-pad'

export const READING_SIDE_PAD_MIN = 24
export const READING_SIDE_PAD_MAX = 360
export const READING_SIDE_PAD_DEFAULT = 96

const SIDE_PAD_CONFIG = {
  min: READING_SIDE_PAD_MIN,
  max: READING_SIDE_PAD_MAX,
  fallback: READING_SIDE_PAD_DEFAULT
}

export function readReadingTocVisiblePref(): boolean {
  return readString(READING_TOC_VISIBLE_KEY) !== '0'
}

export function writeReadingTocVisiblePref(value: boolean): void {
  writeString(READING_TOC_VISIBLE_KEY, value ? '1' : '0')
}

export function readReadingSidePadPref(): number {
  return readClampedNumberPref(READING_SIDE_PAD_KEY, SIDE_PAD_CONFIG)
}

export function writeReadingSidePadPref(value: number): void {
  writeClampedNumberPref(READING_SIDE_PAD_KEY, value, SIDE_PAD_CONFIG)
}

export type ReadingMarginEdge = 'left' | 'right'

/** Край колонки ведёт границу текста: к краю экрана отступ уменьшается, к тексту — растёт. */
export function readingSidePadFromDrag(
  startPad: number,
  startX: number,
  clientX: number,
  edge: ReadingMarginEdge
): number {
  const delta = edge === 'left' ? clientX - startX : startX - clientX
  return clampNumber(startPad + delta, SIDE_PAD_CONFIG)
}
