import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import SavedTrips from './SavedTrips'
import { chicagoTrip } from '../test/fixtures'

const miami = {
  ...chicagoTrip,
  id: 'trip-2',
  title: 'Miami Break',
  destination: 'Miami, FL',
  startDate: '2026-12-20',
  endDate: '2026-12-27',
  isBookmarked: true,
  budget: 2500,
}

const denver = {
  ...chicagoTrip,
  id: 'trip-3',
  title: 'Denver Day',
  destination: 'Denver, CO',
  startDate: '2026-10-02',
  endDate: '2026-10-02',
  budget: null,
}

function renderSavedTrips(overrides = {}) {
  const props = {
    trips: [chicagoTrip, miami, denver],
    activeTripId: 'trip-1',
    filter: 'all',
    onFilterChange: vi.fn(),
    onOpenTrip: vi.fn(),
    onToggleBookmark: vi.fn(),
    onCreateTrip: vi.fn(),
    isLoading: false,
    ...overrides,
  }
  render(<SavedTrips {...props} />)
  return { ...props, user: userEvent.setup() }
}

const cardTitles = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent)
const cardFor = (title) => screen.getByRole('heading', { name: title }).closest('article')
const filterButton = (name) => screen.getByRole('button', { name: new RegExp(name) })

describe('SavedTrips', () => {
  it('lists bookmarked trips first, then by start date', () => {
    renderSavedTrips()

    expect(cardTitles()).toEqual(['Miami Break', 'Denver Day', 'Chicago Weekend'])
  })

  it('shows the dates, length and budget of each trip', () => {
    renderSavedTrips()

    const miamiCard = within(cardFor('Miami Break'))
    expect(miamiCard.getByText('Dec 20, 2026 – Dec 27, 2026')).toBeInTheDocument()
    expect(miamiCard.getByText('· 8 days')).toBeInTheDocument()
    expect(miamiCard.getByText('$2,500.00')).toBeInTheDocument()

    const denverCard = within(cardFor('Denver Day'))
    expect(denverCard.getByText('Oct 2, 2026')).toBeInTheDocument()
    expect(denverCard.getByText('· 1 day')).toBeInTheDocument()
    expect(denverCard.getByText('No budget set')).toBeInTheDocument()
  })

  it('marks the trip that is currently open', () => {
    renderSavedTrips()

    expect(screen.getAllByText('Current trip')).toHaveLength(1)
    expect(within(cardFor('Chicago Weekend')).getByText('Current trip')).toBeInTheDocument()
  })

  it('shows how many trips each filter has', () => {
    renderSavedTrips()

    expect(within(filterButton('All Trips')).getByText('3')).toBeInTheDocument()
    expect(within(filterButton('Bookmarked')).getByText('1')).toBeInTheDocument()
    expect(filterButton('All Trips')).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows only bookmarked trips with the Bookmarked filter', () => {
    renderSavedTrips({ filter: 'bookmarked' })

    expect(cardTitles()).toEqual(['Miami Break'])
    expect(filterButton('Bookmarked')).toHaveAttribute('aria-pressed', 'true')
  })

  it('asks for the filter to change', async () => {
    const { onFilterChange, user } = renderSavedTrips()

    await user.click(filterButton('Bookmarked'))

    expect(onFilterChange).toHaveBeenCalledWith('bookmarked')
  })

  it('passes the trip to the bookmark toggle', async () => {
    const { onToggleBookmark, user } = renderSavedTrips()

    expect(screen.getByRole('button', { name: 'Remove Miami Break from bookmarks' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Bookmark Chicago Weekend' }))

    expect(onToggleBookmark).toHaveBeenCalledWith(chicagoTrip)
  })

  it('passes the trip id to Open Trip', async () => {
    const { onOpenTrip, user } = renderSavedTrips()

    await user.click(within(cardFor('Denver Day')).getByRole('button', { name: 'Open Trip' }))

    expect(onOpenTrip).toHaveBeenCalledWith('trip-3')
  })

  it('invites the user to create a first trip when there are none', async () => {
    const { onCreateTrip, user } = renderSavedTrips({ trips: [] })

    expect(screen.getByText(/haven't planned any trips yet/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '+ Create your first trip' }))

    expect(onCreateTrip).toHaveBeenCalledTimes(1)
  })

  it('offers to show all trips when nothing is bookmarked', async () => {
    const { onFilterChange, user } = renderSavedTrips({ trips: [chicagoTrip], filter: 'bookmarked' })

    expect(screen.getByText(/No bookmarked trips yet/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show all trips' }))

    expect(onFilterChange).toHaveBeenCalledWith('all')
  })

  it('shows no empty message while trips are still loading', () => {
    renderSavedTrips({ trips: [], isLoading: true })

    expect(screen.queryByText(/haven't planned any trips yet/)).not.toBeInTheDocument()
  })
})
