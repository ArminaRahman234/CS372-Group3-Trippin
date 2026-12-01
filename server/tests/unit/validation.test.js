// checks that bad request bodies are rejected before anything reaches the database
const request = require('supertest');

jest.mock('../../src/db', () => ({
  trip: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
  itineraryItem: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
  expense: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
  $transaction: jest.fn(),
}));

const prisma = require('../../src/db');
const app = require('../../src/app');
const { validTrip, validItem, validExpense } = require('../helpers/fixtures');

// a trip the way Prisma would return it
const storedTrip = {
  id: 'trip-1',
  title: 'Chicago Weekend',
  startLocation: 'Milwaukee, WI',
  destination: 'Chicago, IL',
  startDate: new Date('2026-11-13'),
  endDate: new Date('2026-11-15'),
  budget: null,
};

// an itinerary item and an expense the way Prisma would return them
const storedItem = {
  id: 'item-1',
  tripId: 'trip-1',
  title: 'Palmer House',
  type: 'Hotel',
  location: '',
  date: new Date('2026-11-13'),
  time: '',
};

const storedExpense = {
  id: 'exp-1',
  tripId: 'trip-1',
  description: 'Palmer House',
  amount: 320.5,
  category: 'LODGING',
  date: new Date('2026-11-13'),
  receiptUrl: null,
  itineraryItemId: null,
};

describe('POST /api/trips validation', () => {
  test.each([
    [{ title: undefined }, 'title is required'],
    [{ title: '   ' }, 'title is required'],
    [{ title: 42 }, 'title is required'],
    [{ startLocation: '' }, 'startLocation is required'],
    [{ destination: undefined }, 'destination is required'],
    [{ startDate: undefined }, 'startDate must be YYYY-MM-DD'],
    [{ startDate: '11/13/2026' }, 'startDate must be YYYY-MM-DD'],
    [{ endDate: '2026-13-01' }, 'endDate must be YYYY-MM-DD'],
    [{ endDate: '2026-11-12' }, 'endDate cannot be before startDate'],
    [{ budget: 'lots' }, 'budget must be a number'],
    [{ startLat: 'north' }, 'startLat must be a number'],
    [{ destLng: 'west' }, 'destLng must be a number'],
    [{ budget: true }, 'budget must be a number'],
    [{ budget: [] }, 'budget must be a number'],
    [{ budget: -1 }, 'budget must be between 0 and 99999999.99'],
    [{ budget: 100000000 }, 'budget must be between 0 and 99999999.99'],
    [{ startLat: 90.1 }, 'startLat must be between -90 and 90'],
    [{ destLng: -180.1 }, 'destLng must be between -180 and 180'],
    [{ title: 'a\u0000b' }, 'title is required'],
    [{ isBookmarked: 'yes' }, 'isBookmarked must be true or false'],
  ])('rejects %p', async (change, message) => {
    const res = await request(app).post('/api/trips').send(validTrip(change));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    expect(prisma.trip.create).not.toHaveBeenCalled();
  });

  test('rejects a request with no body', async () => {
    const res = await request(app).post('/api/trips');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'title is required' });
  });

  test('trims text, converts numbers and ignores fields it does not allow', async () => {
    prisma.trip.create.mockResolvedValue(storedTrip);

    await request(app)
      .post('/api/trips')
      .send(validTrip({ title: '  Spaced Out  ', budget: '250.50', startLat: '', id: 'mine', shareToken: 'abc' }));

    expect(prisma.trip.create).toHaveBeenCalledWith({
      data: {
        title: 'Spaced Out',
        startLocation: 'Milwaukee, WI',
        destination: 'Chicago, IL',
        startDate: new Date('2026-11-13'),
        endDate: new Date('2026-11-15'),
        budget: 250.5,
        startLat: null,
      },
    });
  });
});

describe('itinerary item validation', () => {
  beforeEach(() => {
    prisma.trip.findUnique.mockResolvedValue(storedTrip);
  });

  test.each([
    [{ title: '' }, 'title is required'],
    [{ date: 'tomorrow' }, 'date must be YYYY-MM-DD'],
    [{ time: undefined }, 'time must be HH:MM'],
    [{ time: '24:00' }, 'time must be HH:MM'],
    [{ time: '9:00' }, 'time must be HH:MM'],
    [{ time: '10:60' }, 'time must be HH:MM'],
    [{ lat: 'up' }, 'lat must be a number'],
    [{ lng: 'left' }, 'lng must be a number'],
    [{ lat: -91 }, 'lat must be between -90 and 90'],
    [{ lng: 181 }, 'lng must be between -180 and 180'],
    [{ type: {} }, 'type must be text'],
    [{ type: '' }, 'type must be text'],
    [{ notes: 5 }, 'notes must be text'],
    [{ notes: 'a\u0000b' }, 'notes must be text'],
    [{ location: 5 }, 'location must be text'],
    [{ location: 'a\u0000b' }, 'location must be text'],
  ])('POST rejects %p', async (change, message) => {
    const res = await request(app).post('/api/trips/trip-1/items').send(validItem(change));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    expect(prisma.itineraryItem.create).not.toHaveBeenCalled();
  });

  // items added from the Budget tab have no location or time yet
  test.each([
    [{ location: undefined, time: '' }],
    [{ location: '', time: null }],
  ])('POST accepts an item with no location or time (%p)', async (change) => {
    prisma.itineraryItem.create.mockResolvedValue(storedItem);

    const res = await request(app).post('/api/trips/trip-1/items').send(validItem(change));

    expect(res.status).toBe(201);
    expect(prisma.itineraryItem.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ location: '', time: '' }),
    });
  });

  test('PUT rejects a bad field without saving', async () => {
    prisma.itineraryItem.findFirst.mockResolvedValue({ id: 'item-1', tripId: 'trip-1' });

    const res = await request(app).put('/api/trips/trip-1/items/item-1').send({ time: 'noon' });

    expect(res.status).toBe(400);
    expect(prisma.itineraryItem.update).not.toHaveBeenCalled();
  });
});

describe('expense validation', () => {
  beforeEach(() => {
    prisma.trip.findUnique.mockResolvedValue(storedTrip);
  });

  test.each([
    [{ description: '' }, 'description is required'],
    [{ description: '   ' }, 'description is required'],
    [{ amount: undefined }, 'amount must be a positive number'],
    [{ amount: 0 }, 'amount must be a positive number'],
    [{ amount: -5 }, 'amount must be a positive number'],
    [{ amount: 'lots' }, 'amount must be a positive number'],
    [{ amount: 100000000 }, 'amount cannot be more than 99999999.99'],
    [{ category: 'FOOD' }, 'category must be one of: LODGING, TRANSPORTATION, MEALS, ACTIVITIES, SHOPPING, OTHER'],
    [{ date: '11/13/2026' }, 'date must be YYYY-MM-DD'],
    [{ receiptUrl: 'javascript:alert(1)' }, 'receiptUrl must be an http(s) link'],
    [{ receiptUrl: 'not a link' }, 'receiptUrl must be an http(s) link'],
    [{ itineraryItemId: 42 }, 'itineraryItemId must be a string'],
    [{ amount: true }, 'amount must be a positive number'],
    [{ amount: [5] }, 'amount must be a positive number'],
    [{ amount: '' }, 'amount must be a positive number'],
    [{ description: 'a\u0000b' }, 'description is required'],
    [{ receiptUrl: 'https://example.com/a\u0000b' }, 'receiptUrl must be an http(s) link'],
    [{ date: '2026-02-30' }, 'date must be YYYY-MM-DD'],
  ])('POST rejects %p', async (change, message) => {
    const res = await request(app).post('/api/trips/trip-1/expenses').send(validExpense(change));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    expect(prisma.expense.create).not.toHaveBeenCalled();
  });

  test('trims text, upper-cases the category and ignores fields it does not allow', async () => {
    prisma.expense.create.mockResolvedValue(storedExpense);

    await request(app)
      .post('/api/trips/trip-1/expenses')
      .send(validExpense({ description: '  Deep dish  ', amount: '45', category: 'meals', id: 'mine', tripId: 'other' }));

    expect(prisma.expense.create).toHaveBeenCalledWith({
      data: {
        description: 'Deep dish',
        amount: 45,
        category: 'MEALS',
        date: new Date('2026-11-13'),
        tripId: 'trip-1',
      },
    });
  });

  test('POST rejects an itinerary item from another trip', async () => {
    prisma.itineraryItem.findFirst.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/trips/trip-1/expenses')
      .send(validExpense({ itineraryItemId: 'someone-elses-item' }));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'itineraryItemId is not an item on this trip' });
    expect(prisma.itineraryItem.findFirst).toHaveBeenCalledWith({
      where: { id: 'someone-elses-item', tripId: 'trip-1' },
    });
    expect(prisma.expense.create).not.toHaveBeenCalled();
  });

  test('POST rejects linking an item and adding a new one at the same time', async () => {
    const res = await request(app)
      .post('/api/trips/trip-1/expenses')
      .send(validExpense({ itineraryItemId: 'item-1', addToItinerary: true }));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Use either itineraryItemId or addToItinerary, not both' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  test('addToItinerary creates the item and the expense in one transaction', async () => {
    prisma.$transaction.mockImplementation((work) => work(prisma));
    prisma.itineraryItem.create.mockResolvedValue(storedItem);
    prisma.expense.create.mockResolvedValue({ ...storedExpense, itineraryItemId: 'item-1' });

    const res = await request(app)
      .post('/api/trips/trip-1/expenses')
      .send(validExpense({ addToItinerary: true }));

    expect(res.status).toBe(201);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.itineraryItem.create).toHaveBeenCalledWith({
      data: {
        title: 'Palmer House',
        type: 'Hotel',
        location: '',
        date: new Date('2026-11-13'),
        time: '',
        tripId: 'trip-1',
      },
    });
    expect(prisma.expense.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tripId: 'trip-1', itineraryItemId: 'item-1' }),
    });
    expect(res.body).toMatchObject({
      itineraryItemId: 'item-1',
      itineraryItem: { id: 'item-1', date: '2026-11-13', time: '' },
    });
  });

  test('a failed transaction saves nothing and returns 500', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    prisma.$transaction.mockRejectedValue(new Error('insert failed'));

    const res = await request(app)
      .post('/api/trips/trip-1/expenses')
      .send(validExpense({ addToItinerary: true }));

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Something went wrong on the server' });
    log.mockRestore();
  });

  test('PUT returns 404 for an expense that is not on the trip', async () => {
    prisma.expense.findFirst.mockResolvedValue(null);

    const res = await request(app).put('/api/trips/trip-1/expenses/exp-9').send({ amount: 10 });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Expense not found' });
  });

  test('PUT rejects a bad field without saving', async () => {
    prisma.expense.findFirst.mockResolvedValue(storedExpense);

    const res = await request(app).put('/api/trips/trip-1/expenses/exp-1').send({ amount: -1 });

    expect(res.status).toBe(400);
    expect(prisma.expense.update).not.toHaveBeenCalled();
  });
});

describe('when the database fails', () => {
  test('the client gets a plain 500 without internal details', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    prisma.trip.findUnique.mockRejectedValue(new Error('password authentication failed'));

    const res = await request(app).get('/api/trips/trip-1');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Something went wrong on the server' });
    log.mockRestore();
  });

  test('the database health check reports 503', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    prisma.$queryRaw = jest.fn().mockRejectedValue(new Error('connection refused'));

    const res = await request(app).get('/api/health/db');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', database: 'unreachable' });
    log.mockRestore();
  });
});

describe('dates', () => {
  test.each(['2026-02-30', '2027-02-29', '2026-04-31', '0000-01-01'])('rejects %s, which does not exist', async (date) => {
    const res = await request(app)
      .post('/api/trips')
      .send(validTrip({ startDate: date, endDate: '2028-01-01' }));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'startDate must be YYYY-MM-DD' });
    expect(prisma.trip.create).not.toHaveBeenCalled();
  });

  test('accepts a real leap day', async () => {
    prisma.trip.create.mockResolvedValue(storedTrip);

    const res = await request(app)
      .post('/api/trips')
      .send(validTrip({ startDate: '2028-02-29', endDate: '2028-03-01' }));

    expect(res.status).toBe(201);
  });
});

describe('requests that cannot be handled', () => {
  test.each([
    ['broken JSON', '{"title": ', 400, 'Request body is not valid JSON'],
    ['a body that is too large', JSON.stringify({ title: 'x'.repeat(200000) }), 413, 'Request body is too large'],
  ])('%s gets a clear error', async (name, body, status, message) => {
    const res = await request(app).post('/api/trips').set('Content-Type', 'application/json').send(body);

    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error: message });
  });

  test('a badly encoded address gets a 400', async () => {
    const res = await request(app).get('/api/trips/%E0%A4%A');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Bad request' });
  });

  test('an unknown address gets a JSON 404', async () => {
    const res = await request(app).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
