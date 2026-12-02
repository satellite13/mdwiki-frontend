import { beforeEach, describe, expect, it } from 'vitest'
import {
  readDocumentsSidebarHiddenPref,
  writeDocumentsSidebarHiddenPref
} from './sidebarPreferences'

beforeEach(() => {
  window.localStorage.clear()
})

describe('documents sidebar visibility', () => {
  it('is shown when nothing is stored', () => {
    expect(readDocumentsSidebarHiddenPref()).toBe(false)
  })

  it('remembers a hidden sidebar', () => {
    writeDocumentsSidebarHiddenPref(true)
    expect(window.localStorage.getItem('mdwiki-documents-sidebar-hidden')).toBe('1')
    expect(readDocumentsSidebarHiddenPref()).toBe(true)
  })
})
