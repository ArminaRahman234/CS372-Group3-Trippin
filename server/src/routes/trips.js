// routes for trips, their itinerary items and their expenses
// every response uses plain JSON: dates are "YYYY-MM-DD" strings and time is "HH:MM"
const crypto = require('crypto');
const express = require('express');
const prisma = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

const toDateString = (d) => d.toISOString().slice(0, 10);

function serializeItem(item) {
  return { ...item, date: toDateString(item.date) };
}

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

// largest value that fits in the DECIMAL(10, 2) budget and amount columns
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

// JavaScript rolls "2026-02-30" over to March 2, so check the date survives the round trip
const isDateString = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith('0000')) return false;
  const date = new Date(v);
  return !isNaN(date) && toDateString(date) === v;
};
const isTimeString = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
// PostgreSQL can't store the null character in text
const isText = (v) => typeof v === 'string' && !v.includes('\u0000');
const isNonEmpty = (v) => isText(v) && v.trim() !== '';

// smallest and largest value allowed for each number field
const LATITUDE = [-90, 90];
const LONGITUDE = [-180, 180];
const NUMBER_RANGES = {
  budget: [0, MAX_AMOUNT],
  startLat: LATITUDE,
  startLng: LONGITUDE,
  destLat: LATITUDE,
  destLng: LONGITUDE,
  lat: LATITUDE,
  lng: LONGITUDE,
};

// accepts a number or a numeric string; null or "" clears the field
function readNumber(key, v) {
  if (v === null || v === '') return { value: null };
  const n = typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return { error: `${key} must be a number` };
  const [min, max] = NUMBER_RANGES[key];
  if (n < min || n > max) return { error: `${key} must be between ${min} and ${max}` };
  return { value: n };
}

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
      const { value, error } = readNumber(key, body[key]);
      if (error) return { error };
      data[key] = value;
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
  // optional: items added from the Budget tab start without a location
  if (body.location !== undefined || !partial) {
    if (body.location === undefined || body.location === null || body.location === '') {
      data.location = '';
    } else if (!isText(body.location)) {
      return { error: 'location must be text' };
    } else {
      data.location = body.location.trim();
    }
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
  if (body.type !== undefined) {
    if (!isNonEmpty(body.type)) return { error: 'type must be text' };
    data.type = body.type;
  }
  if (body.notes !== undefined) {
    if (body.notes !== null && !isText(body.notes)) return { error: 'notes must be text' };
    data.notes = body.notes || null;
  }
  for (const key of ['lat', 'lng']) {
    if (body[key] !== undefined) {
      const { value, error } = readNumber(key, body[key]);
      if (error) return { error };
      data[key] = value;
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
    const { amount } = body;
    const n = typeof amount === 'number' || typeof amount === 'string' ? Number(amount) : NaN;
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
    } else if (!isText(body.receiptUrl) || !isHttpUrl(body.receiptUrl)) {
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
async function findTrip(id, userId) {
  return prisma.trip.findFirst({ where: { id, userId } });
}

// public read-only view for a shared itinerary link (must stay before requireAuth)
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

// all private trip, item, and expense routes below require a valid session token
router.use(requireAuth);

router.get('/', async (req, res) => {
  const trips = await prisma.trip.findMany({
    where: { userId: req.userId },
    orderBy: { createdAt: 'asc' },
  });
  res.json(trips.map(serializeTrip));
});

router.post('/', async (req, res) => {
  const { data, error } = readTrip(req.body || {}, false);
  if (error) return res.status(400).json({ error });
  const trip = await prisma.trip.create({
    data: { ...data, userId: req.userId },
  });
  res.status(201).json(serializeTrip(trip));
});

// generates (or returns existing) unique share token for a trip
router.post('/:id/share', async (req, res) => {
  const existing = await findTrip(req.params.id, req.userId);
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
  const trip = await findTrip(req.params.id, req.userId);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  res.json(serializeTrip(trip));
});

router.put('/:id', async (req, res) => {
  const existing = await findTrip(req.params.id, req.userId);
  if (!existing) return res.status(404).json({ error: 'Trip not found' });

  const { data, error } = readTrip(req.body || {}, true);
  if (error) return res.status(400).json({ error });

  const start = data.startDate || existing.startDate;
  const end = data.endDate || existing.endDate;
  if (end < start) return res.status(400).json({ error: 'endDate cannot be before startDate' });

  const trip = await prisma.trip.update({ where: { id: existing.id }, data });
  res.json(serializeTrip(trip));
});

// itinerary items and expenses are removed too (cascade in the schema)
router.delete('/:id', async (req, res) => {
  const existing = await findTrip(req.params.id, req.userId);
  if (!existing) return res.status(404).json({ error: 'Trip not found' });
  await prisma.trip.delete({ where: { id: existing.id } });
  res.status(204).end();
});

// ---------- itinerary items ----------

router.get('/:id/items', async (req, res) => {
  if (!(await findTrip(req.params.id, req.userId))) {
    return res.status(404).json({ error: 'Trip not found' });
  }
  const items = await prisma.itineraryItem.findMany({
    where: { tripId: req.params.id },
    orderBy: [{ date: 'asc' }, { time: 'asc' }],
  });
  res.json(items.map(serializeItem));
});

router.post('/:id/items', async (req, res) => {
  if (!(await findTrip(req.params.id, req.userId))) {
    return res.status(404).json({ error: 'Trip not found' });
  }
  const { data, error } = readItem(req.body || {}, false);
  if (error) return res.status(400).json({ error });
  const item = await prisma.itineraryItem.create({ data: { ...data, tripId: req.params.id } });
  res.status(201).json(serializeItem(item));
});

router.put('/:id/items/:itemId', async (req, res) => {
  if (!(await findTrip(req.params.id, req.userId))) {
    return res.status(404).json({ error: 'Trip not found' });
  }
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
  if (!(await findTrip(req.params.id, req.userId))) {
    return res.status(404).json({ error: 'Trip not found' });
  }
  const existing = await prisma.itineraryItem.findFirst({
    where: { id: req.params.itemId, tripId: req.params.id },
  });
  if (!existing) return res.status(404).json({ error: 'Item not found' });
  await prisma.itineraryItem.delete({ where: { id: existing.id } });
  res.status(204).end();
});

// ---------- expenses ----------

router.get('/:id/expenses', async (req, res) => {
  if (!(await findTrip(req.params.id, req.userId))) {
    return res.status(404).json({ error: 'Trip not found' });
  }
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
  if (!(await findTrip(tripId, req.userId))) {
    return res.status(404).json({ error: 'Trip not found' });
  }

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
  if (!(await findTrip(req.params.id, req.userId))) {
    return res.status(404).json({ error: 'Trip not found' });
  }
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
  if (!(await findTrip(req.params.id, req.userId))) {
    return res.status(404).json({ error: 'Trip not found' });
  }
  const existing = await prisma.expense.findFirst({
    where: { id: req.params.expenseId, tripId: req.params.id },
  });
  if (!existing) return res.status(404).json({ error: 'Expense not found' });
  await prisma.expense.delete({ where: { id: existing.id } });
  res.status(204).end();
});

module.exports = router;