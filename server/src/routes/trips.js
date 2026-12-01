// routes for trips, their itinerary items and their expenses
// every response uses plain JSON: dates are "YYYY-MM-DD" strings and time is "HH:MM"
const crypto = require('crypto');
const express = require('express');
const prisma = require('../db');

const router = express.Router();

const toDateString = (d) => d.toISOString().slice(0, 10);

function serializeItem(item) {
  return { ...item, date: toDateString(item.date) };
}

// what a view-only share link is allowed to see.
// there are no logins yet, so anyone who knows a trip's id can edit or delete it:
// the shared view must never send the trip id (or the item's tripId), the share token,
// the owner or the private budget
function serializeSharedTrip(trip) {
  return {
    title: trip.title,
    startLocation: trip.startLocation,
    destination: trip.destination,
    startLat: trip.startLat,
    startLng: trip.startLng,
    destLat: trip.destLat,
    destLng: trip.destLng,
    startDate: toDateString(trip.startDate),
    endDate: toDateString(trip.endDate),
  };
}

function serializeSharedItem(item) {
  const { tripId, createdAt, updatedAt, ...rest } = item; // item id stays, the client uses it as a list key
  return serializeItem(rest);
}

function serializeTrip(trip) {
  const { itineraryItems, ...rest } = trip;
  return {
    ...rest,
    startDate: toDateString(trip.startDate),
    endDate: toDateString(trip.endDate),
    budget: trip.budget === null ? null : Number(trip.budget),
  };
}

const VALID_CATEGORIES = ['LODGING', 'TRANSPORTATION', 'MEALS', 'ACTIVITIES', 'SHOPPING', 'OTHER'];

// largest value that fits in the Decimal(10, 2) amount column
const MAX_AMOUNT = 99999999.99;

// itinerary item type to use when an expense is also added to the itinerary
const CATEGORY_TO_ITEM_TYPE = {
  LODGING: 'Hotel',
  TRANSPORTATION: 'Transportation',
  MEALS: 'Food',
  ACTIVITIES: 'Activity',
  SHOPPING: 'Shopping',
  OTHER: 'Activity',
};

function serializeExpense(expense) {
  return {
    ...expense,
    amount: Number(expense.amount),
    date: toDateString(expense.date),
  };
}

const isDateString = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v));
const isTimeString = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isNonEmpty = (v) => typeof v === 'string' && v.trim() !== '';
const numOrNull = (v) => (v === undefined || v === null || v === '' ? null : Number(v));

// only allow normal web links, so a stored "javascript:" url can never end up in an href
function isHttpUrl(v) {
  if (typeof v !== 'string') return false;
  try {
    const url = new URL(v);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

// pulls the trip fields we allow from the request body, checking them as we go
// partial = true is used for PUT so only the fields that were sent get changed
function readTrip(body, partial) {
  const data = {};
  for (const key of ['title', 'startLocation', 'destination']) {
    if (body[key] !== undefined || !partial) {
      if (!isNonEmpty(body[key])) return { error: `${key} is required` };
      data[key] = body[key].trim();
    }
  }
  for (const key of ['startDate', 'endDate']) {
    if (body[key] !== undefined || !partial) {
      if (!isDateString(body[key])) return { error: `${key} must be YYYY-MM-DD` };
      data[key] = new Date(body[key]);
    }
  }
  for (const key of ['startLat', 'startLng', 'destLat', 'destLng', 'budget']) {
    if (body[key] !== undefined) {
      const n = numOrNull(body[key]);
      if (n !== null && !Number.isFinite(n)) return { error: `${key} must be a number` };
      if (key === 'budget' && n !== null && (n < 0 || n > MAX_AMOUNT)) {
        return { error: `budget must be between 0 and ${MAX_AMOUNT}` };
      }
      data[key] = n;
    }
  }
  if (body.isBookmarked !== undefined) {
    if (typeof body.isBookmarked !== 'boolean') return { error: 'isBookmarked must be true or false' };
    data.isBookmarked = body.isBookmarked;
  }
  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    return { error: 'endDate cannot be before startDate' };
  }
  return { data };
}

function readItem(body, partial) {
  const data = {};
  if (body.title !== undefined || !partial) {
    if (!isNonEmpty(body.title)) return { error: 'title is required' };
    data.title = body.title.trim();
  }
  if (body.location !== undefined || !partial) {
    data.location = typeof body.location === 'string' ? body.location.trim() : '';
  }
  if (body.date !== undefined || !partial) {
    if (!isDateString(body.date)) return { error: 'date must be YYYY-MM-DD' };
    data.date = new Date(body.date);
  }
  if (body.time !== undefined || !partial) {
    if (body.time === '' || body.time === null) {
      data.time = '';
    } else if (!isTimeString(body.time)) {
      return { error: 'time must be HH:MM' };
    } else {
      data.time = body.time;
    }
  }
  if (body.type !== undefined) data.type = String(body.type);
  if (body.notes !== undefined) data.notes = body.notes || null;
  for (const key of ['lat', 'lng']) {
    if (body[key] !== undefined) {
      const n = numOrNull(body[key]);
      if (n !== null && !Number.isFinite(n)) return { error: `${key} must be a number` };
      data[key] = n;
    }
  }
  return { data };
}

function readExpense(body, partial) {
  const data = {};
  if (body.description !== undefined || !partial) {
    if (!isNonEmpty(body.description)) return { error: 'description is required' };
    data.description = body.description.trim();
  }
  if (body.amount !== undefined || !partial) {
    const n = Number(body.amount);
    if (!Number.isFinite(n) || n <= 0) return { error: 'amount must be a positive number' };
    if (n > MAX_AMOUNT) return { error: `amount cannot be more than ${MAX_AMOUNT}` };
    data.amount = n;
  }
  if (body.category !== undefined) {
    const cat = String(body.category).toUpperCase();
    if (!VALID_CATEGORIES.includes(cat)) {
      return { error: `category must be one of: ${VALID_CATEGORIES.join(', ')}` };
    }
    data.category = cat;
  }
  if (body.date !== undefined || !partial) {
    if (!isDateString(body.date)) return { error: 'date must be YYYY-MM-DD' };
    data.date = new Date(body.date);
  }
  if (body.receiptUrl !== undefined) {
    if (body.receiptUrl === null || body.receiptUrl === '') {
      data.receiptUrl = null;
    } else if (!isHttpUrl(body.receiptUrl)) {
      return { error: 'receiptUrl must be an http(s) link' };
    } else {
      data.receiptUrl = body.receiptUrl.trim();
    }
  }
  // null (or "") unlinks the expense; the route checks the item belongs to this trip
  if (body.itineraryItemId !== undefined) {
    if (body.itineraryItemId === null || body.itineraryItemId === '') {
      data.itineraryItemId = null;
    } else if (!isNonEmpty(body.itineraryItemId)) {
      return { error: 'itineraryItemId must be a string' };
    } else {
      data.itineraryItemId = body.itineraryItemId;
    }
  }
  return { data };
}

// an expense can only be linked to an itinerary item from the same trip
async function itemBelongsToTrip(itemId, tripId) {
  const item = await prisma.itineraryItem.findFirst({ where: { id: itemId, tripId } });
  return item !== null;
}

// express 5 forwards rejected promises to the error handler, so no try/catch needed
async function findTrip(id) {
  return prisma.trip.findUnique({ where: { id } });
}

// ---------- trips ----------

router.get('/', async (req, res) => {
  const trips = await prisma.trip.findMany({ orderBy: { createdAt: 'asc' } });
  res.json(trips.map(serializeTrip));
});

router.post('/', async (req, res) => {
  const { data, error } = readTrip(req.body || {}, false);
  if (error) return res.status(400).json({ error });
  const trip = await prisma.trip.create({ data });
  res.status(201).json(serializeTrip(trip));
});

// public read-only view for a shared itinerary link (must stay above GET /:id)
router.get('/shared/:token', async (req, res) => {
  const trip = await prisma.trip.findUnique({
    where: { shareToken: req.params.token },
    include: {
      itineraryItems: {
        orderBy: [{ date: 'asc' }, { time: 'asc' }],
      },
    },
  });
  if (!trip) return res.status(404).json({ error: 'Shared itinerary not found' });

  res.json({
    trip: serializeSharedTrip(trip),
    items: trip.itineraryItems.map(serializeSharedItem),
  });
});

// generates (or returns existing) unique share token for a trip
router.post('/:id/share', async (req, res) => {
  const existing = await findTrip(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Trip not found' });

  if (existing.shareToken) {
    return res.json({ shareToken: existing.shareToken });
  }

  const shareToken = crypto.randomBytes(16).toString('hex');
  const updated = await prisma.trip.update({
    where: { id: existing.id },
    data: { shareToken },
  });

  res.json({ shareToken: updated.shareToken });
});

router.get('/:id', async (req, res) => {
  const trip = await findTrip(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  res.json(serializeTrip(trip));
});

router.put('/:id', async (req, res) => {
  const existing = await findTrip(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Trip not found' });

  const { data, error } = readTrip(req.body || {}, true);
  if (error) return res.status(400).json({ error });

  const start = data.startDate || existing.startDate;
  const end = data.endDate || existing.endDate;
  if (end < start) return res.status(400).json({ error: 'endDate cannot be before startDate' });

  const trip = await prisma.trip.update({ where: { id: req.params.id }, data });
  res.json(serializeTrip(trip));
});

// itinerary items and expenses are removed too (cascade in the schema)
router.delete('/:id', async (req, res) => {
  const existing = await findTrip(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Trip not found' });
  await prisma.trip.delete({ where: { id: req.params.id } });
  res.status(204).end();
});

// ---------- itinerary items ----------

router.get('/:id/items', async (req, res) => {
  if (!(await findTrip(req.params.id))) return res.status(404).json({ error: 'Trip not found' });
  const items = await prisma.itineraryItem.findMany({
    where: { tripId: req.params.id },
    orderBy: [{ date: 'asc' }, { time: 'asc' }],
  });
  res.json(items.map(serializeItem));
});

router.post('/:id/items', async (req, res) => {
  if (!(await findTrip(req.params.id))) return res.status(404).json({ error: 'Trip not found' });
  const { data, error } = readItem(req.body || {}, false);
  if (error) return res.status(400).json({ error });
  const item = await prisma.itineraryItem.create({ data: { ...data, tripId: req.params.id } });
  res.status(201).json(serializeItem(item));
});

router.put('/:id/items/:itemId', async (req, res) => {
  const existing = await prisma.itineraryItem.findFirst({
    where: { id: req.params.itemId, tripId: req.params.id },
  });
  if (!existing) return res.status(404).json({ error: 'Item not found' });
  const { data, error } = readItem(req.body || {}, true);
  if (error) return res.status(400).json({ error });
  const item = await prisma.itineraryItem.update({ where: { id: existing.id }, data });
  res.json(serializeItem(item));
});

// expenses linked to the item are kept; the schema just clears their itineraryItemId
router.delete('/:id/items/:itemId', async (req, res) => {
  const existing = await prisma.itineraryItem.findFirst({
    where: { id: req.params.itemId, tripId: req.params.id },
  });
  if (!existing) return res.status(404).json({ error: 'Item not found' });
  await prisma.itineraryItem.delete({ where: { id: existing.id } });
  res.status(204).end();
});

// ---------- expenses ----------

router.get('/:id/expenses', async (req, res) => {
  if (!(await findTrip(req.params.id))) return res.status(404).json({ error: 'Trip not found' });
  const expenses = await prisma.expense.findMany({
    where: { tripId: req.params.id },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  });
  res.json(expenses.map(serializeExpense));
});

// body can include itineraryItemId to link an existing item,
// or addToItinerary: true to also create a new item for this expense
router.post('/:id/expenses', async (req, res) => {
  const tripId = req.params.id;
  if (!(await findTrip(tripId))) return res.status(404).json({ error: 'Trip not found' });

  const body = req.body || {};
  const { data, error } = readExpense(body, false);
  if (error) return res.status(400).json({ error });

  const addToItinerary = body.addToItinerary === true;
  if (addToItinerary && data.itineraryItemId) {
    return res.status(400).json({ error: 'Use either itineraryItemId or addToItinerary, not both' });
  }
  if (data.itineraryItemId && !(await itemBelongsToTrip(data.itineraryItemId, tripId))) {
    return res.status(400).json({ error: 'itineraryItemId is not an item on this trip' });
  }

  if (!addToItinerary) {
    const expense = await prisma.expense.create({ data: { ...data, tripId } });
    return res.status(201).json(serializeExpense(expense));
  }

  // create the item and the expense together, so a failure never leaves only one of them saved
  const { expense, item } = await prisma.$transaction(async (tx) => {
    const item = await tx.itineraryItem.create({
      data: {
        title: data.description,
        type: CATEGORY_TO_ITEM_TYPE[data.category || 'OTHER'],
        location: '',
        date: data.date,
        time: '',
        tripId,
      },
    });
    const expense = await tx.expense.create({ data: { ...data, tripId, itineraryItemId: item.id } });
    return { expense, item };
  });

  res.status(201).json({ ...serializeExpense(expense), itineraryItem: serializeItem(item) });
});

router.put('/:id/expenses/:expenseId', async (req, res) => {
  const existing = await prisma.expense.findFirst({
    where: { id: req.params.expenseId, tripId: req.params.id },
  });
  if (!existing) return res.status(404).json({ error: 'Expense not found' });
  const { data, error } = readExpense(req.body || {}, true);
  if (error) return res.status(400).json({ error });
  if (data.itineraryItemId && !(await itemBelongsToTrip(data.itineraryItemId, req.params.id))) {
    return res.status(400).json({ error: 'itineraryItemId is not an item on this trip' });
  }
  const expense = await prisma.expense.update({ where: { id: existing.id }, data });
  res.json(serializeExpense(expense));
});

router.delete('/:id/expenses/:expenseId', async (req, res) => {
  const existing = await prisma.expense.findFirst({
    where: { id: req.params.expenseId, tripId: req.params.id },
  });
  if (!existing) return res.status(404).json({ error: 'Expense not found' });
  await prisma.expense.delete({ where: { id: existing.id } });
  res.status(204).end();
});

module.exports = router;
