import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import App from './App'
import { fakeApi } from './test/fakeApi'
import { chicagoTrip, apiItem, apiExpense } from './test/fixtures'

const itinerary = {
  'trip-1': [
    apiItem({ id: 'c', title: 'Brunch', date: '2026-11-15', time: '11:00' }),
    apiItem({ id: 'b', title: 'Navy Pier', date: '2026-11-14', time: '13:00' }),
    apiItem({ id: 'a', title: 'Millennium Park', date: '2026-11-14', time: '09:00', notes: 'See the Bean' }),
  ],
}

let alertMock
let confirmMock

beforeEach(() => {
  // the open trip and Saved Trips filter are remembered in localStorage, so start every test fresh
  window.localStorage.clear()
  alertMock = vi.spyOn(window, 'alert').mockImplementation(() => {})
  confirmMock = vi.spyOn(window, 'confirm').mockReturnValue(true)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function renderApp(data = { trips: [chicagoTrip], items: itinerary }) {
  const fetchMock = fakeApi(data)
  render(<App />)
  if (data.trips.length) {
    await screen.findByRole('heading', { level: 1, name: data.trips.at(-1).title })
  } else {
    await screen.findByText('No itinerary items added yet for this trip.')
  }
  return { fetchMock, user: userEvent.setup() }
}

const itemTitles = () => screen.queryAllByRole('heading', { level: 4 }).map((h) => h.textContent)
const cardFor = (title) => screen.getByRole('heading', { name: title }).closest('article')

describe('itinerary list', () => {
  it('groups items by day and sorts them by date and time', async () => {
    await renderApp()
    await screen.findByRole('heading', { name: 'Brunch' })

    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Saturday, November 14',
      'Sunday, November 15',
    ])
    expect(itemTitles()).toEqual(['Millennium Park', 'Navy Pier', 'Brunch'])
    expect(within(cardFor('Millennium Park')).getByText('See the Bean')).toBeInTheDocument()
  })

  it('shows an empty message when the trip has no items', async () => {
    await renderApp({ trips: [chicagoTrip] })

    expect(await screen.findByText('No itinerary items added yet for this trip.')).toBeInTheDocument()
  })

  it('shows the items of whichever trip is chosen', async () => {
    const second = { ...chicagoTrip, id: 'trip-2', title: 'Miami Break' }
    const { user } = await renderApp({
      trips: [chicagoTrip, second],
      items: { ...itinerary, 'trip-2': [apiItem({ id: 'm', tripId: 'trip-2', title: 'South Beach' })] },
    })
    await screen.findByRole('heading', { name: 'South Beach' })

    await user.selectOptions(screen.getByRole('combobox', { name: 'Choose a trip' }), 'trip-1')

    await screen.findByRole('heading', { name: 'Brunch' })
    expect(itemTitles()).not.toContain('South Beach')
  })

  it('shows an error when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network down')))

    render(<App />)

    expect(await screen.findByText('Cannot reach the server. Is the API running?')).toBeInTheDocument()
  })
})

describe('trip modal', () => {
  it('opens a blank form from Create Trip and closes it on Cancel', async () => {
    const { user } = await renderApp()
    expect(screen.queryByRole('heading', { name: 'Create Your Trip' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '+ Create Trip' }))
    expect(screen.getByRole('heading', { name: 'Create Your Trip' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Trip Title/)).toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('heading', { name: 'Create Your Trip' })).not.toBeInTheDocument()
  })

  it('saves changes made through Edit Trip', async () => {
    const { user } = await renderApp()

    await user.click(screen.getByRole('button', { name: /Edit Trip/ }))
    const title = screen.getByLabelText(/Trip Title/)
    expect(title).toHaveValue('Chicago Weekend')
    await user.clear(title)
    await user.type(title, 'Windy City')
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Windy City' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Edit Your Trip' })).not.toBeInTheDocument()
  })

  it.each([
    [true, 'No trip yet'],
    [false, 'Chicago Weekend'],
  ])('deletes the trip only after confirming (confirmed: %s)', async (answer, heading) => {
    confirmMock.mockReturnValue(answer)
    const { user } = await renderApp()

    await user.click(screen.getByRole('button', { name: /Delete Trip/ }))

    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
  })
})

describe('itinerary modal', () => {
  const addBoatTour = async (user) => {
    await user.click(screen.getByRole('button', { name: '+ Add Item' }))
    await user.type(screen.getByLabelText(/Activity or Booking Name/), 'Boat Tour')
    await user.type(screen.getByLabelText(/Location/), 'Chicago Riverwalk')
    await user.type(screen.getByLabelText(/Date/), '2026-11-14')
    await user.type(screen.getByLabelText(/Time/), '10:30')
    await user.click(screen.getByRole('button', { name: 'Add to Itinerary' }))
  }

  it('adds an item to the list in time order and closes', async () => {
    const { fetchMock, user } = await renderApp()
    await screen.findByRole('heading', { name: 'Brunch' })

    await addBoatTour(user)

    await screen.findByRole('heading', { name: 'Boat Tour' })
    expect(itemTitles()).toEqual(['Millennium Park', 'Boat Tour', 'Navy Pier', 'Brunch'])
    expect(screen.queryByRole('heading', { name: 'Add Itinerary Item' })).not.toBeInTheDocument()

    const [, request] = fetchMock.mock.calls.find(([, options]) => options.method === 'POST')
    expect(JSON.parse(request.body)).toMatchObject({ date: '2026-11-14', time: '10:30' })
  })

  it('updates an item through its Edit button', async () => {
    const { user } = await renderApp()
    await screen.findByRole('heading', { name: 'Brunch' })

    await user.click(within(cardFor('Brunch')).getByRole('button', { name: 'Edit' }))
    const name = screen.getByLabelText(/Activity or Booking Name/)
    await user.clear(name)
    await user.type(name, 'Late Brunch')
    await user.click(screen.getByRole('button', { name: 'Update Item' }))

    expect(await screen.findByRole('heading', { name: 'Late Brunch' })).toBeInTheDocument()
    expect(itemTitles()).toHaveLength(3)
  })

  it('opens blank again after an edit is cancelled', async () => {
    const { user } = await renderApp()
    await screen.findByRole('heading', { name: 'Brunch' })

    await user.click(within(cardFor('Brunch')).getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: '+ Add Item' }))

    expect(screen.getByLabelText(/Activity or Booking Name/)).toHaveValue('')
  })

  it.each([
    [true, 2],
    [false, 3],
  ])('deletes an item only after confirming (confirmed: %s)', async (answer, remaining) => {
    confirmMock.mockReturnValue(answer)
    const { user } = await renderApp()
    await screen.findByRole('heading', { name: 'Brunch' })

    await user.click(within(cardFor('Brunch')).getByRole('button', { name: 'Delete' }))

    await vi.waitFor(() => expect(itemTitles()).toHaveLength(remaining))
  })

  // known bug: both forms close right away, so typed details are lost if saving fails
  // it.fails passes while the bug exists; once it's fixed, change it to a normal it()
  it.fails('keeps the form open when saving fails', async () => {
    const { fetchMock, user } = await renderApp()
    await screen.findByRole('heading', { name: 'Brunch' })
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ error: 'Nope' }) })

    await addBoatTour(user)
    await vi.waitFor(() => expect(alertMock).toHaveBeenCalledWith('Unable to save this item: Nope'))

    expect(screen.getByLabelText(/Activity or Booking Name/)).toHaveValue('Boat Tour')
  })
})

describe('expenses', () => {
  const expenseForm = () => screen.queryByRole('button', { name: 'Add Expense' })

  it('logs an expense from an itinerary card and shows it on the card', async () => {
    const { fetchMock, user } = await renderApp()
    await screen.findByRole('heading', { name: 'Navy Pier' })

    await user.click(within(cardFor('Navy Pier')).getByRole('button', { name: '+ Expense' }))
    expect(screen.getByLabelText(/Description/)).toHaveValue('Navy Pier')
    await user.type(screen.getByLabelText(/Amount/), '25')
    await user.click(screen.getByRole('button', { name: 'Add Expense' }))
    await vi.waitFor(() => expect(expenseForm()).not.toBeInTheDocument())

    const [, request] = fetchMock.mock.calls.find(
      ([url, options]) => url.endsWith('/expenses') && options.method === 'POST',
    )
    expect(JSON.parse(request.body)).toMatchObject({
      description: 'Navy Pier',
      amount: 25,
      category: 'ACTIVITIES',
      date: '2026-11-14',
      itineraryItemId: 'b',
    })

    await user.click(screen.getByText('My Trips'))
    const card = cardFor('Navy Pier')
    expect(within(card).getByText('$25.00')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Edit Expense' })).toBeInTheDocument()
    expect(screen.getByText(/Spent: \$25\.00/)).toBeInTheDocument()
  })

  it('adds an expense to the itinerary only when asked', async () => {
    const { user } = await renderApp()
    await screen.findByRole('heading', { name: 'Brunch' })

    await user.click(screen.getByText('Budget'))
    await user.click(screen.getByRole('button', { name: '+ Log Expense' }))
    await user.type(screen.getByLabelText(/Description/), 'Museum tickets')
    await user.type(screen.getByLabelText(/Amount/), '40')
    await user.click(screen.getByLabelText(/Also add this to my itinerary/))
    await user.click(screen.getByRole('button', { name: 'Add Expense' }))
    await vi.waitFor(() => expect(expenseForm()).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: '+ Log Expense' }))
    await user.type(screen.getByLabelText(/Description/), 'Tip')
    await user.type(screen.getByLabelText(/Amount/), '5')
    await user.click(screen.getByRole('button', { name: 'Add Expense' }))
    await vi.waitFor(() => expect(expenseForm()).not.toBeInTheDocument())

    await user.click(screen.getByText('My Trips'))
    expect(itemTitles()).toContain('Museum tickets')
    expect(itemTitles()).not.toContain('Tip')
    expect(within(cardFor('Museum tickets')).getByText('$40.00')).toBeInTheDocument()
  })

  it('keeps an expense when its itinerary item is deleted', async () => {
    const { user } = await renderApp({
      trips: [chicagoTrip],
      items: itinerary,
      expenses: {
        'trip-1': [apiExpense({ description: 'Pier tickets', amount: 30, category: 'ACTIVITIES', itineraryItemId: 'b' })],
      },
    })
    await screen.findByRole('heading', { name: 'Navy Pier' })
    expect(await within(cardFor('Navy Pier')).findByText('$30.00')).toBeInTheDocument()

    await user.click(within(cardFor('Navy Pier')).getByRole('button', { name: 'Delete' }))
    await vi.waitFor(() => expect(itemTitles()).not.toContain('Navy Pier'))

    await user.click(screen.getByText('Budget'))
    expect(screen.getByRole('heading', { name: 'Pier tickets' })).toBeInTheDocument()
    expect(screen.getByText(/Spent: \$30\.00/)).toBeInTheDocument()
  })
})

describe('share links', () => {
  it('copies a view-only link for the trip', async () => {
    const { fetchMock, user } = await renderApp()
    const writeText = vi.fn().mockResolvedValue()
    const original = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard')
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true })

    try {
      await user.click(screen.getByRole('button', { name: /Share Trip/ }))

      expect(await screen.findByRole('button', { name: /Link Copied/ })).toBeInTheDocument()
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/shared/share-trip-1`)
      expect(fetchMock).toHaveBeenCalledWith('/api/trips/trip-1/share', expect.objectContaining({ method: 'POST' }))
    } finally {
      if (original) Object.defineProperty(window.navigator, 'clipboard', original)
      else delete window.navigator.clipboard
    }
  })

  it('has no Share button until a trip exists', async () => {
    await renderApp({ trips: [] })

    expect(screen.queryByRole('button', { name: /Share Trip/ })).not.toBeInTheDocument()
  })
})

describe('shared view-only page', () => {
  const sharedTrip = { ...chicagoTrip, shareToken: 'abc123', budget: 900 }

  const openSharedLink = (token, data) => {
    window.history.pushState({}, '', `/shared/${token}`)
    const fetchMock = fakeApi(data)
    render(<App />)
    return fetchMock
  }

  afterEach(() => {
    window.history.pushState({}, '', '/')
  })

  it('shows the trip and its items with no way to change them', async () => {
    const fetchMock = openSharedLink('abc123', { trips: [sharedTrip], items: itinerary })

    expect(await screen.findByRole('heading', { level: 1, name: 'Chicago Weekend' })).toBeInTheDocument()
    await screen.findByRole('heading', { name: 'Brunch' })
    expect(itemTitles()).toEqual(['Millennium Park', 'Navy Pier', 'Brunch'])
    expect(screen.getByText('View-Only Shared Itinerary')).toBeInTheDocument()

    // no editing, expenses, trip controls, budget or tabs
    expect(screen.queryAllByRole('button', { name: /Edit|Delete|Expense|Create Trip|Add Item|Share|Save/ })).toHaveLength(0)
    expect(screen.queryByText(/Spent:/)).not.toBeInTheDocument()
    expect(screen.queryByText('Budget')).not.toBeInTheDocument()

    // only the shared trip is requested, never the planner's own trips
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/trips/shared/abc123'])
  })

  it('shows an error for a link that does not exist', async () => {
    openSharedLink('nope', { trips: [sharedTrip], items: itinerary })

    expect(await screen.findByText('Shared itinerary not found')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })
})

describe('tabs', () => {
  it('switches between My Trips, Saved Trips and Budget', async () => {
    const { user } = await renderApp()
    const tab = (name) => screen.getByRole('button', { name })
    expect(tab('My Trips')).toHaveAttribute('aria-current', 'page')

    await user.click(tab('Saved Trips'))
    expect(screen.getByRole('heading', { name: 'Saved Trips' })).toBeInTheDocument()
    expect(tab('Saved Trips')).toHaveAttribute('aria-current', 'page')

    await user.click(tab('Budget'))
    expect(screen.getByRole('heading', { name: 'Expense Tracker' })).toBeInTheDocument()

    await user.click(tab('My Trips'))
    expect(screen.getByRole('heading', { name: 'My Itinerary' })).toBeInTheDocument()
  })
})

describe('saved trips tab', () => {
  const miami = { ...chicagoTrip, id: 'trip-2', title: 'Miami Break', startDate: '2026-12-20', endDate: '2026-12-27' }
  const twoTrips = { trips: [chicagoTrip, miami], items: itinerary }
  const savedCardFor = (title) => screen.getByRole('heading', { level: 3, name: title }).closest('article')

  it('bookmarks a trip from its card', async () => {
    const { fetchMock, user } = await renderApp(twoTrips)

    await user.click(screen.getByRole('button', { name: 'Saved Trips' }))
    await user.click(screen.getByRole('button', { name: 'Bookmark Chicago Weekend' }))

    expect(await screen.findByRole('button', { name: 'Remove Chicago Weekend from bookmarks' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/trips/trip-1',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ isBookmarked: true }) }),
    )
  })

  it('opens a trip from its card on the My Trips tab', async () => {
    const { user } = await renderApp(twoTrips) // opens on the last trip, Miami Break

    await user.click(screen.getByRole('button', { name: 'Saved Trips' }))
    await user.click(within(savedCardFor('Chicago Weekend')).getByRole('button', { name: 'Open Trip' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Chicago Weekend' })).toBeInTheDocument()
    await screen.findByRole('heading', { name: 'Brunch' })
    expect(screen.getByRole('button', { name: 'My Trips' })).toHaveAttribute('aria-current', 'page')
  })

  it('the header Save Trip button and the cards stay in sync', async () => {
    const { user } = await renderApp()

    await user.click(screen.getByRole('button', { name: '♡ Save Trip' }))
    await screen.findByRole('button', { name: '♥ Saved' })
    await user.click(screen.getByRole('button', { name: 'Saved Trips' }))

    expect(screen.getByRole('button', { name: 'Remove Chicago Weekend from bookmarks' })).toBeInTheDocument()
  })

  it('remembers the open trip after a reload', async () => {
    const { user } = await renderApp(twoTrips)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Choose a trip' }), 'trip-1')
    await screen.findByRole('heading', { level: 1, name: 'Chicago Weekend' })

    cleanup()
    fakeApi(twoTrips)
    render(<App />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Chicago Weekend' })).toBeInTheDocument()
  })
})
