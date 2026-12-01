// full request -> route -> Prisma -> PostgreSQL tests for view-only share links
const request = require('supertest');
const app = require('../../src/app');
const prisma = require('../../src/db');
const { validTrip, validItem, validExpense } = require('../helpers/fixtures');

const missingId = '00000000-0000-0000-0000-000000000000';
let trip;

const share = async (tripId = trip.id) => request(app).post(`/api/trips/${tripId}/share`);
const viewShared = async (token) => request(app).get(`/api/trips/shared/${token}`);

beforeEach(async () => {
  await prisma.trip.deleteMany();
  trip = (await request(app).post('/api/trips').send(validTrip({ budget: 900, startLat: 41.07, startLng: -85.13 }))).body;
});

afterAll(async () => {
  await prisma.trip.deleteMany();
  await prisma.$disconnect();
});

describe('POST /api/trips/:id/share', () => {
  test('creates a share token', async () => {
    const res = await share();

    expect(res.status).toBe(200);
    expect(res.body.shareToken).toMatch(/^[0-9a-f]{32}$/);
    expect((await request(app).get(`/api/trips/${trip.id}`)).body.shareToken).toBe(res.body.shareToken);
  });

  test('returns the same token when shared again', async () => {
    const first = await share();
    const second = await share();

    expect(second.body.shareToken).toBe(first.body.shareToken);
  });

  test('gives each trip its own token', async () => {
    const other = (await request(app).post('/api/trips').send(validTrip({ title: 'Other' }))).body;

    expect((await share(other.id)).body.shareToken).not.toBe((await share()).body.shareToken);
  });

  test('returns 404 for a missing trip', async () => {
    const res = await share(missingId);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Trip not found' });
  });
});

describe('GET /api/trips/shared/:token', () => {
  test('returns the trip and its items in order', async () => {
    await request(app).post(`/api/trips/${trip.id}/items`).send(validItem({ title: 'Late', time: '18:00' }));
    await request(app).post(`/api/trips/${trip.id}/items`).send(validItem({ title: 'Early', time: '08:00' }));
    const { shareToken } = (await share()).body;

    const res = await viewShared(shareToken);

    expect(res.status).toBe(200);
    expect(res.body.trip).toEqual({
      title: 'Chicago Weekend',
      startLocation: 'Milwaukee, WI',
      destination: 'Chicago, IL',
      startLat: 41.07,
      startLng: -85.13,
      destLat: null,
      destLng: null,
      startDate: '2026-11-13',
      endDate: '2026-11-15',
    });
    expect(res.body.items.map((i) => i.title)).toEqual(['Early', 'Late']);
  });

  // there are no logins yet, so the trip id is all it takes to edit or delete a trip
  test('never reveals the trip id, owner, budget, token or expenses', async () => {
    await request(app).post(`/api/trips/${trip.id}/items`).send(validItem());
    await request(app).post(`/api/trips/${trip.id}/expenses`).send(validExpense());
    const { shareToken } = (await share()).body;

    const res = await viewShared(shareToken);
    const text = JSON.stringify(res.body);

    expect(text).not.toContain(trip.id);
    expect(text).not.toContain(shareToken);
    expect(res.body.trip).not.toHaveProperty('budget');
    expect(res.body.trip).not.toHaveProperty('userId');
    expect(res.body.items[0]).not.toHaveProperty('tripId');
    expect(res.body).not.toHaveProperty('expenses');
  });

  test('returns 404 for an unknown token', async () => {
    await share();

    const res = await viewShared('not-a-real-token');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Shared itinerary not found' });
  });

  test('stops working once the trip is deleted', async () => {
    const { shareToken } = (await share()).body;
    await request(app).delete(`/api/trips/${trip.id}`);

    expect((await viewShared(shareToken)).status).toBe(404);
  });
});
