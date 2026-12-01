// full request -> route -> Prisma -> PostgreSQL tests for expenses
const request = require('supertest');
const app = require('../../src/app');
const prisma = require('../../src/db');
const { validTrip, validItem, validExpense } = require('../helpers/fixtures');

const missingId = '00000000-0000-0000-0000-000000000000';
let trip;
let otherTrip;

const expensesUrl = (tripId) => `/api/trips/${tripId}/expenses`;
const createExpense = async (overrides, tripId = trip.id) =>
  (await request(app).post(expensesUrl(tripId)).send(validExpense(overrides))).body;
const createItem = async (overrides, tripId = trip.id) =>
  (await request(app).post(`/api/trips/${tripId}/items`).send(validItem(overrides))).body;
const listExpenses = async (tripId = trip.id) => (await request(app).get(expensesUrl(tripId))).body;
const listItems = async (tripId = trip.id) => (await request(app).get(`/api/trips/${tripId}/items`)).body;

beforeEach(async () => {
  await prisma.trip.deleteMany();
  trip = (await request(app).post('/api/trips').send(validTrip())).body;
  otherTrip = (await request(app).post('/api/trips').send(validTrip({ title: 'Other' }))).body;
});

afterAll(async () => {
  await prisma.trip.deleteMany();
  await prisma.$disconnect();
});

describe('POST /api/trips/:id/expenses', () => {
  test('creates an expense', async () => {
    const res = await request(app)
      .post(expensesUrl(trip.id))
      .send(validExpense({ receiptUrl: 'https://example.com/receipt.pdf' }));

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      tripId: trip.id,
      description: 'Palmer House',
      amount: 320.5,
      category: 'LODGING',
      date: '2026-11-13',
      receiptUrl: 'https://example.com/receipt.pdf',
      itineraryItemId: null,
    });
    expect(res.body.itineraryItem).toBeUndefined();
  });

  test('uses OTHER when no category is sent', async () => {
    const expense = await createExpense({ category: undefined });

    expect(expense.category).toBe('OTHER');
  });

  test('links an itinerary item from the same trip', async () => {
    const item = await createItem();

    const res = await request(app).post(expensesUrl(trip.id)).send(validExpense({ itineraryItemId: item.id }));

    expect(res.status).toBe(201);
    expect(res.body.itineraryItemId).toBe(item.id);
  });

  test.each([
    ['an item from another trip', async () => (await createItem({}, otherTrip.id)).id],
    ['an item that does not exist', async () => missingId],
  ])('rejects %s', async (_, getItemId) => {
    const itineraryItemId = await getItemId();

    const res = await request(app).post(expensesUrl(trip.id)).send(validExpense({ itineraryItemId }));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'itineraryItemId is not an item on this trip' });
    expect(await prisma.expense.count()).toBe(0);
  });

  test('addToItinerary also creates a linked itinerary item', async () => {
    const res = await request(app)
      .post(expensesUrl(trip.id))
      .send(validExpense({ description: 'Deep dish', category: 'MEALS', addToItinerary: true }));

    expect(res.status).toBe(201);
    expect(res.body.itineraryItem).toMatchObject({
      tripId: trip.id,
      title: 'Deep dish',
      type: 'Food',
      location: '',
      date: '2026-11-13',
      time: '',
    });
    expect(res.body.itineraryItemId).toBe(res.body.itineraryItem.id);
    expect((await listItems()).map((i) => i.title)).toEqual(['Deep dish']);
  });

  test('without addToItinerary no itinerary item is created', async () => {
    await createExpense();

    expect(await listItems()).toEqual([]);
  });

  test('saves nothing when the body is invalid', async () => {
    const res = await request(app).post(expensesUrl(trip.id)).send(validExpense({ amount: 0, addToItinerary: true }));

    expect(res.status).toBe(400);
    expect(await prisma.expense.count()).toBe(0);
    expect(await prisma.itineraryItem.count()).toBe(0);
  });

  test('returns 404 for a missing trip', async () => {
    const res = await request(app).post(expensesUrl(missingId)).send(validExpense());

    expect(res.status).toBe(404);
    expect(await prisma.expense.count()).toBe(0);
  });
});

describe('GET /api/trips/:id/expenses', () => {
  test("returns only this trip's expenses, newest date first", async () => {
    await createExpense({ description: 'Hotel', date: '2026-11-13' });
    await createExpense({ description: 'Brunch', date: '2026-11-15' });
    await createExpense({ description: 'Not mine' }, otherTrip.id);

    const res = await request(app).get(expensesUrl(trip.id));

    expect(res.status).toBe(200);
    expect(res.body.map((e) => e.description)).toEqual(['Brunch', 'Hotel']);
  });

  test('returns 404 for a missing trip', async () => {
    const res = await request(app).get(expensesUrl(missingId));

    expect(res.status).toBe(404);
  });
});

describe('PUT /api/trips/:id/expenses/:expenseId', () => {
  test('changes only the fields that were sent and keeps the link', async () => {
    const item = await createItem();
    const expense = await createExpense({ itineraryItemId: item.id });

    const res = await request(app).put(`${expensesUrl(trip.id)}/${expense.id}`).send({ description: 'Renamed' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      description: 'Renamed',
      amount: expense.amount,
      category: expense.category,
      itineraryItemId: item.id,
    });
  });

  test('can unlink the itinerary item and clear the receipt', async () => {
    const item = await createItem();
    const expense = await createExpense({ itineraryItemId: item.id, receiptUrl: 'https://example.com/r.pdf' });

    const res = await request(app)
      .put(`${expensesUrl(trip.id)}/${expense.id}`)
      .send({ itineraryItemId: null, receiptUrl: '' });

    expect(res.body).toMatchObject({ itineraryItemId: null, receiptUrl: null });
  });

  test("rejects linking another trip's item", async () => {
    const expense = await createExpense();
    const otherItem = await createItem({}, otherTrip.id);

    const res = await request(app)
      .put(`${expensesUrl(trip.id)}/${expense.id}`)
      .send({ itineraryItemId: otherItem.id });

    expect(res.status).toBe(400);
    expect((await listExpenses())[0].itineraryItemId).toBeNull();
  });

  test('cannot edit an expense through a different trip', async () => {
    const expense = await createExpense();

    const res = await request(app).put(`${expensesUrl(otherTrip.id)}/${expense.id}`).send({ amount: 1 });

    expect(res.status).toBe(404);
    expect((await listExpenses())[0].amount).toBe(expense.amount);
  });
});

describe('DELETE /api/trips/:id/expenses/:expenseId', () => {
  test('deletes the expense', async () => {
    const expense = await createExpense();

    const res = await request(app).delete(`${expensesUrl(trip.id)}/${expense.id}`);

    expect(res.status).toBe(204);
    expect(await listExpenses()).toEqual([]);
  });

  test('cannot delete an expense through a different trip', async () => {
    const expense = await createExpense();

    const res = await request(app).delete(`${expensesUrl(otherTrip.id)}/${expense.id}`);

    expect(res.status).toBe(404);
    expect(await listExpenses()).toHaveLength(1);
  });

  test('leaves the linked itinerary item alone', async () => {
    const item = await createItem();
    const expense = await createExpense({ itineraryItemId: item.id });

    await request(app).delete(`${expensesUrl(trip.id)}/${expense.id}`);

    expect((await listItems()).map((i) => i.id)).toEqual([item.id]);
  });
});

describe('deleting a linked itinerary item', () => {
  test('keeps the expense and clears its link', async () => {
    const item = await createItem();
    const expense = await createExpense({ itineraryItemId: item.id });

    await request(app).delete(`/api/trips/${trip.id}/items/${item.id}`);

    const [kept] = await listExpenses();
    expect(kept).toMatchObject({ id: expense.id, itineraryItemId: null });
  });
});
