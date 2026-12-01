import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  getStoredActiveTripId,
  storeActiveTripId,
  getStoredSavedTripsFilter,
  storeSavedTripsFilter,
} from './preferences'

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('preferences', () => {
  it('remembers the open trip and forgets it when cleared', () => {
    expect(getStoredActiveTripId()).toBeNull()

    storeActiveTripId('trip-1')
    expect(getStoredActiveTripId()).toBe('trip-1')

    storeActiveTripId(null)
    expect(getStoredActiveTripId()).toBeNull()
  })

  it('remembers the Saved Trips filter and falls back to all', () => {
    expect(getStoredSavedTripsFilter()).toBe('all')

    storeSavedTripsFilter('bookmarked')
    expect(getStoredSavedTripsFilter()).toBe('bookmarked')

    window.localStorage.setItem('trippin.savedTripsFilter', 'something-else')
    expect(getStoredSavedTripsFilter()).toBe('all')
  })

  it('keeps working when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled')
    })

    expect(() => storeActiveTripId('trip-1')).not.toThrow()
    expect(getStoredActiveTripId()).toBeNull()
    expect(getStoredSavedTripsFilter()).toBe('all')
  })
})
