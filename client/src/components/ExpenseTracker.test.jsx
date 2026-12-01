import { render, screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import ExpenseTracker from './ExpenseTracker'
import { expenseCategories } from '../services/api'
import { chicagoTrip } from '../test/fixtures'

// an expense the way the UI holds it (see toUiExpense in services/api.js)
const uiExpense = (overrides = {}) => {
  const expense = {
    id: 'exp-1',
    description: 'Palmer House',
    amount: 320,
    category: 'LODGING',
    rawDate: '2026-11-13',
    date: 'Nov 13, 2026',
    receiptUrl: null,
    itineraryItemId: null,
    ...overrides,
  }
  const meta = expenseCategories[expense.category]
  return { ...expense, categoryLabel: meta.label, icon: meta.icon }
}

const hotel = uiExpense()
const train = uiExpense({ id: 'exp-2', description: 'Train tickets', amount: 52.5, category: 'TRANSPORTATION' })

// an itinerary item the way the UI holds it (see toUiItem in services/api.js)
const navyPier = {
  id: 'item-1',
  title: 'Navy Pier',
  type: 'Activity',
  icon: '🎟️',
  location: 'Navy Pier, Chicago',
  date: 'Saturday, November 14',
  rawDate: '2026-11-14',
  time: '1:00 PM',
  rawTime: '13:00',
}

let alertMock

beforeEach(() => {
  alertMock = vi.spyOn(window, 'alert').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

function renderTracker(overrides = {}) {
  const props = {
    activeTrip: { ...chicagoTrip, budget: 500 },
    expenses: [hotel, train],
    itineraryItems: [navyPier],
    prefilledExpense: null,
    onClearPrefilledExpense: vi.fn(),
    onSaveExpense: vi.fn().mockResolvedValue(true),
    onDeleteExpense: vi.fn(),
    onEditTripBudget: vi.fn(),
    ...overrides,
  }
  const view = render(<ExpenseTracker {...props} />)
  return { ...props, ...view, user: userEvent.setup() }
}

// the box around a summary number, found by its label ("TOTAL SPENT", "REMAINING", ...)
const metric = (label) => screen.getByText(label).parentElement
const expenseTitles = () => screen.queryAllByRole('heading', { level: 4 }).map((h) => h.textContent)
const rowFor = (description) => screen.getByRole('heading', { name: description }).closest('.itinerary-card')
const openNewForm = (user) => user.click(screen.getByRole('button', { name: '+ Log Expense' }))
const submit = (user, name = 'Add Expense') => user.click(screen.getByRole('button', { name }))
const formIsOpen = () => screen.queryByRole('button', { name: /Add Expense|Save Changes/ }) !== null

describe('budget summary', () => {
  it('shows the total spent, the budget and what is left', () => {
    renderTracker()

    expect(within(metric('TOTAL SPENT')).getByText('$372.50')).toBeInTheDocument()
    expect(within(metric('OVERALL BUDGET')).getByText('$500.00')).toBeInTheDocument()
    expect(within(metric('REMAINING')).getByText('$127.50')).toBeInTheDocument()
    expect(screen.getByText('75% of budget used')).toBeInTheDocument()
  })

  it('shows how far over budget the trip is', () => {
    renderTracker({ activeTrip: { ...chicagoTrip, budget: 300 } })

    expect(within(metric('OVER BUDGET')).getByText('$72.50')).toBeInTheDocument()
    expect(screen.queryByText('REMAINING')).not.toBeInTheDocument()
    expect(screen.getByText('124% of budget used')).toBeInTheDocument()
  })

  it('offers to set a budget when the trip has none', async () => {
    const { onEditTripBudget, user } = renderTracker({ activeTrip: { ...chicagoTrip, budget: null } })

    expect(screen.queryByText('REMAINING')).not.toBeInTheDocument()
    expect(screen.queryByText(/of budget used/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '+ Set Trip Budget' }))

    expect(onEditTripBudget).toHaveBeenCalledTimes(1)
  })

  it('shows each category share of the spending', () => {
    renderTracker()

    const lodging = screen.getByRole('button', { name: /Lodging/ })
    expect(within(lodging).getByText('86%')).toBeInTheDocument()
    expect(within(lodging).getByText('$320.00')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /Meals/ })).getByText('0%')).toBeInTheDocument()
  })
})

describe('expense list', () => {
  it('shows a message when nothing is logged', () => {
    renderTracker({ expenses: [] })

    expect(screen.getByText('No expenses logged yet for this trip.')).toBeInTheDocument()
    expect(within(metric('TOTAL SPENT')).getByText('$0.00')).toBeInTheDocument()
  })

  it('filters by category and shows everything again', async () => {
    const { user } = renderTracker()
    expect(expenseTitles()).toEqual(['Palmer House', 'Train tickets'])

    await user.click(screen.getByRole('button', { name: /Lodging/ }))
    expect(expenseTitles()).toEqual(['Palmer House'])

    await user.click(screen.getByRole('button', { name: 'Show All' }))
    expect(expenseTitles()).toEqual(['Palmer House', 'Train tickets'])
  })

  it('shows the linked itinerary item and its time', () => {
    renderTracker({ expenses: [uiExpense({ description: 'Pier tickets', itineraryItemId: 'item-1' })] })

    const row = rowFor('Pier tickets')
    expect(within(row).getByText('📌 Navy Pier')).toBeInTheDocument()
    expect(within(row).getByText('🕐 1:00 PM')).toBeInTheDocument()
  })

  it('only links receipts that are http(s) urls', () => {
    renderTracker({
      expenses: [
        uiExpense({ receiptUrl: 'https://example.com/receipt.pdf' }),
        uiExpense({ id: 'exp-2', description: 'Sketchy', receiptUrl: 'javascript:alert(1)' }),
      ],
    })

    expect(within(rowFor('Palmer House')).getByRole('link', { name: /Receipt/ })).toHaveAttribute(
      'href',
      'https://example.com/receipt.pdf',
    )
    expect(within(rowFor('Sketchy')).queryByRole('link')).not.toBeInTheDocument()
  })

  it('passes the expense id to Delete', async () => {
    const { onDeleteExpense, user } = renderTracker()

    await user.click(within(rowFor('Train tickets')).getByRole('button', { name: 'Delete' }))

    expect(onDeleteExpense).toHaveBeenCalledWith('exp-2')
  })
})

describe('expense form', () => {
  it('saves a new expense and closes', async () => {
    const { onSaveExpense, user } = renderTracker()

    await openNewForm(user)
    expect(screen.getByLabelText(/Date/)).toHaveValue('2026-11-13') // defaults to the trip start
    await user.type(screen.getByLabelText(/Description/), 'Deep dish pizza')
    await user.type(screen.getByLabelText(/Amount/), '45')
    await user.selectOptions(screen.getByLabelText(/Category/), 'MEALS')
    await submit(user)

    expect(onSaveExpense).toHaveBeenCalledWith(
      {
        description: 'Deep dish pizza',
        amount: 45,
        category: 'MEALS',
        rawDate: '2026-11-13',
        receiptUrl: null,
        itineraryItemId: null,
      },
      null,
      { addToItinerary: false },
    )
    await vi.waitFor(() => expect(formIsOpen()).toBe(false))
  })

  it('keeps the form and what was typed when saving fails', async () => {
    const { onSaveExpense, user } = renderTracker({ onSaveExpense: vi.fn().mockResolvedValue(false) })

    await openNewForm(user)
    await user.type(screen.getByLabelText(/Description/), 'Deep dish pizza')
    await user.type(screen.getByLabelText(/Amount/), '45')
    await submit(user)

    await vi.waitFor(() => expect(onSaveExpense).toHaveBeenCalledTimes(1))
    expect(screen.getByLabelText(/Description/)).toHaveValue('Deep dish pizza')
    expect(await screen.findByRole('button', { name: 'Add Expense' })).toBeEnabled()
  })

  it('requires a description', async () => {
    const { onSaveExpense, user } = renderTracker()

    await openNewForm(user)
    await user.type(screen.getByLabelText(/Amount/), '45')
    await submit(user)

    expect(alertMock).toHaveBeenCalledWith('Please enter an expense description.')
    expect(onSaveExpense).not.toHaveBeenCalled()
  })

  it('rejects receipt links that are not http(s)', async () => {
    const { onSaveExpense, user } = renderTracker()

    await openNewForm(user)
    await user.type(screen.getByLabelText(/Description/), 'Deep dish pizza')
    await user.type(screen.getByLabelText(/Amount/), '45')
    await user.type(screen.getByLabelText(/Receipt Link/), 'ftp://files.example.com/receipt.pdf')
    await submit(user)

    expect(alertMock).toHaveBeenCalledWith('Receipt link must start with http:// or https://')
    expect(onSaveExpense).not.toHaveBeenCalled()
  })

  it('fills in the details from a linked itinerary item and saves its id', async () => {
    const { onSaveExpense, user } = renderTracker()

    await openNewForm(user)
    await user.selectOptions(screen.getByLabelText(/Link to Itinerary Item/), 'item-1')

    expect(screen.getByLabelText(/Description/)).toHaveValue('Navy Pier')
    expect(screen.getByLabelText(/Category/)).toHaveValue('ACTIVITIES')
    expect(screen.getByLabelText(/Date/)).toHaveValue('2026-11-14')
    // already in the itinerary, so there's nothing to add
    expect(screen.queryByLabelText(/Also add this to my itinerary/)).not.toBeInTheDocument()

    await user.type(screen.getByLabelText(/Amount/), '25')
    await submit(user)

    expect(onSaveExpense).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Navy Pier', amount: 25, itineraryItemId: 'item-1' }),
      null,
      { addToItinerary: false },
    )
  })

  it('only adds to the itinerary when the box is ticked', async () => {
    const { onSaveExpense, user } = renderTracker()

    await openNewForm(user)
    await user.type(screen.getByLabelText(/Description/), 'Museum tickets')
    await user.type(screen.getByLabelText(/Amount/), '40')
    expect(screen.getByLabelText(/Also add this to my itinerary/)).not.toBeChecked()
    await user.click(screen.getByLabelText(/Also add this to my itinerary/))
    await submit(user)

    expect(onSaveExpense).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Museum tickets', itineraryItemId: null }),
      null,
      { addToItinerary: true },
    )
  })

  it('will not add an item to the itinerary outside the trip dates', async () => {
    const { onSaveExpense, user } = renderTracker()

    await openNewForm(user)
    await user.type(screen.getByLabelText(/Description/), 'Airport parking')
    await user.type(screen.getByLabelText(/Amount/), '60')
    fireEvent.change(screen.getByLabelText(/Date/), { target: { value: '2026-11-20' } })
    await user.click(screen.getByLabelText(/Also add this to my itinerary/))
    await submit(user)

    expect(alertMock).toHaveBeenCalledWith(expect.stringContaining('must be within the trip'))
    expect(onSaveExpense).not.toHaveBeenCalled()
  })

  it('edits an existing expense', async () => {
    const { onSaveExpense, user } = renderTracker()

    await user.click(within(rowFor('Palmer House')).getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('heading', { name: 'Edit Expense' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Description/)).toHaveValue('Palmer House')
    expect(screen.queryByLabelText(/Also add this to my itinerary/)).not.toBeInTheDocument()

    const amount = screen.getByLabelText(/Amount/)
    await user.clear(amount)
    await user.type(amount, '350')
    await submit(user, 'Save Changes')

    expect(onSaveExpense).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Palmer House', amount: 350 }),
      'exp-1',
      { addToItinerary: false },
    )
  })

  it('closes without saving on Cancel', async () => {
    const { onSaveExpense, user } = renderTracker()

    await openNewForm(user)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(formIsOpen()).toBe(false)
    expect(onSaveExpense).not.toHaveBeenCalled()
  })
})

describe('opening from an itinerary card', () => {
  it('opens a new expense for the item', () => {
    const { onClearPrefilledExpense } = renderTracker({
      prefilledExpense: {
        itineraryItemId: 'item-1',
        description: 'Navy Pier',
        category: 'ACTIVITIES',
        rawDate: '2026-11-14',
      },
    })

    expect(screen.getByRole('heading', { name: 'Log Trip Expense' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Description/)).toHaveValue('Navy Pier')
    expect(screen.getByLabelText(/Link to Itinerary Item/)).toHaveValue('item-1')
    expect(onClearPrefilledExpense).toHaveBeenCalledTimes(1)
  })

  it('opens the existing expense for editing', () => {
    renderTracker({ prefilledExpense: { existingExpense: hotel } })

    expect(screen.getByRole('heading', { name: 'Edit Expense' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Amount/)).toHaveValue(320)
  })
})
