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
    [{ budget: -5 }, 'budget must be between 0 and 99999999.99'],
    [{ budget: 100000000 }, 'budget must be between 0 and 99999999.99'],
    [{ startLat: 'north' }, 'startLat must be a number'],
    [{ destLng: 'west' }, 'destLng must be a number'],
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

// bugs found while writing these tests
// test.failing passes while the bug exists; once it's fixed, change it to a normal test
describe('known bugs', () => {
  test.failing('a date that does not exist (Feb 30) is rejected', async () => {
    prisma.trip.create.mockResolvedValue(storedTrip);

    const res = await request(app)
      .post('/api/trips')
      .send(validTrip({ startDate: '2026-02-30', endDate: '2026-03-05' }));

    expect(res.status).toBe(400);
  });

  test.failing('broken JSON gets a 400, not a 500', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app)
      .post('/api/trips')
      .set('Content-Type', 'application/json')
      .send('{"title": ');

    expect(res.status).toBe(400);
  });
});
