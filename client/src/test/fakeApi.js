// a small in-memory stand-in for the Express API, used in place of fetch
// it answers with the same JSON shapes as server/src/routes/trips.js
import { vi } from 'vitest'

const reply = (status, body) => ({
  ok: status < 400,
  status,
  json: async () => body,
})

// same item type the server picks when an expense is also added to the itinerary
const categoryToItemType = {
  LODGING: 'Hotel',
  TRANSPORTATION: 'Transportation',
  MEALS: 'Food',
  ACTIVITIES: 'Activity',
  SHOPPING: 'Shopping',
  OTHER: 'Activity',
}

// the server stores an empty budget as null
function normalizeTrip(data) {
  if (data && 'budget' in data) {
    const { budget } = data
    return { ...data, budget: budget === '' || budget == null ? null : Number(budget) }
  }
  return data
}

export function fakeApi({ trips = [], items = {}, expenses = {} } = {}) {
  // copies, so a test that edits data never changes the shared fixtures
  const db = structuredClone({ trips, items, expenses })
  let nextId = 1

  const fetchMock = vi.fn(async (url, { method = 'GET', body } = {}) => {
    // "/api/trips/:tripId/items/:itemId", "/api/trips/:tripId/expenses/:expenseId",
    // "/api/trips/:tripId/share" or "/api/trips/shared/:token"
    const [, , , tripId, child, childId] = url.split('/')
    const data = body ? normalizeTrip(JSON.parse(body)) : undefined

    if (!tripId) {
      if (method === 'GET') return reply(200, db.trips)
      const trip = { id: `new-${nextId++}`, isBookmarked: false, budget: null, ...data }
      db.trips.push(trip)
      return reply(201, trip)
    }

    // public view-only link: no ids, budget or token, like the server
    if (tripId === 'shared') {
      const trip = db.trips.find((t) => t.shareToken === child)
      if (!trip) return reply(404, { error: 'Shared itinerary not found' })
      const { id, userId, shareToken, budget, isBookmarked, ...publicTrip } = trip
      const sharedItems = (db.items[id] ?? []).map(({ tripId: _tripId, ...item }) => item)
      return reply(200, { trip: publicTrip, items: sharedItems })
    }

    if (child === 'share') {
      const trip = db.trips.find((t) => t.id === tripId)
      trip.shareToken ??= `share-${tripId}`
      return reply(200, { shareToken: trip.shareToken })
    }

    if (!child) {
      if (method === 'DELETE') {
        db.trips = db.trips.filter((t) => t.id !== tripId)
        return reply(204)
      }
      const trip = db.trips.find((t) => t.id === tripId)
      Object.assign(trip, data)
      return reply(200, { ...trip })
    }

    if (child === 'expenses') {
      const list = (db.expenses[tripId] ??= [])
      if (method === 'GET') return reply(200, list)
      if (method === 'POST') {
        const { addToItinerary, ...fields } = data
        const expense = { id: `new-${nextId++}`, tripId, category: 'OTHER', itineraryItemId: null, ...fields }
        let itineraryItem
        if (addToItinerary) {
          itineraryItem = {
            id: `new-${nextId++}`,
            tripId,
            title: expense.description,
            type: categoryToItemType[expense.category],
            location: '',
            lat: null,
            lng: null,
            date: expense.date,
            time: '',
            notes: null,
          }
          ;(db.items[tripId] ??= []).push(itineraryItem)
          expense.itineraryItemId = itineraryItem.id
        }
        list.push(expense)
        return reply(201, itineraryItem ? { ...expense, itineraryItem } : expense)
      }
      if (method === 'DELETE') {
        db.expenses[tripId] = list.filter((e) => e.id !== childId)
        return reply(204)
      }
      const expense = list.find((e) => e.id === childId)
      Object.assign(expense, data)
      return reply(200, { ...expense })
    }

    const list = (db.items[tripId] ??= [])
    if (method === 'GET') return reply(200, list)
    if (method === 'POST') {
      const item = { id: `new-${nextId++}`, tripId, ...data }
      list.push(item)
      return reply(201, item)
    }
    if (method === 'DELETE') {
      db.items[tripId] = list.filter((i) => i.id !== childId)
      // the server keeps the item's expenses and clears their link
      for (const exp of db.expenses[tripId] ?? []) {
        if (exp.itineraryItemId === childId) exp.itineraryItemId = null
      }
      return reply(204)
    }
    const item = list.find((i) => i.id === childId)
    Object.assign(item, data)
    return reply(200, { ...item })
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
