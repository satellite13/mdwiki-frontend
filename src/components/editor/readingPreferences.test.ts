import { beforeEach, describe, expect, it } from 'vitest'
import {
  READING_SIDE_PAD_DEFAULT,
  READING_SIDE_PAD_MAX,
  READING_SIDE_PAD_MIN,
  readReadingSidePadPref,
  readReadingTocVisiblePref,
  readingSidePadFromDrag,
  writeReadingSidePadPref,
  writeReadingTocVisiblePref
} from './readingPreferences'

beforeEach(() => {
  window.localStorage.clear()
})

describe('reading toc visibility', () => {
  it('is visible when nothing is stored', () => {
    expect(readReadingTocVisiblePref()).toBe(true)
  })

  it('remembers that the toc was hidden', () => {
    writeReadingTocVisiblePref(false)
    expect(window.localStorage.getItem('mdwiki-reading-toc-visible')).toBe('0')
    expect(readReadingTocVisiblePref()).toBe(false)
  })

  it('remembers that the toc was shown again', () => {
    writeReadingTocVisiblePref(false)
    writeReadingTocVisiblePref(true)
    expect(readReadingTocVisiblePref()).toBe(true)
  })
})

describe('reading side padding', () => {
  it('uses the default and clamps out-of-range values', () => {
    expect(readReadingSidePadPref()).toBe(READING_SIDE_PAD_DEFAULT)
    writeReadingSidePadPref(9999)
    expect(readReadingSidePadPref()).toBe(READING_SIDE_PAD_MAX)
    writeReadingSidePadPref(1)
    expect(readReadingSidePadPref()).toBe(READING_SIDE_PAD_MIN)
  })

  it('shrinks the margin when either edge is dragged toward the screen edge', () => {
    expect(readingSidePadFromDrag(96, 400, 360, 'left')).toBe(56)
    expect(readingSidePadFromDrag(96, 400, 440, 'right')).toBe(56)
    expect(readingSidePadFromDrag(96, 400, 440, 'left')).toBe(136)
    expect(readingSidePadFromDrag(40, 100, 200, 'right')).toBe(READING_SIDE_PAD_MIN)
    expect(readingSidePadFromDrag(300, 100, 0, 'right')).toBe(READING_SIDE_PAD_MAX)
  })
})
