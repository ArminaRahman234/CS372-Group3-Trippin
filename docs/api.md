# Trippin API reference

Local base address: `http://localhost:5000/api`. Send request bodies as JSON with `Content-Type: application/json`.

There is **no authentication**: anyone who can reach the API and knows a trip's id can change or delete it.

## Formats

- Dates are `"YYYY-MM-DD"` and must be real calendar dates.
- Times are 24-hour `"HH:MM"`.
- Ids are strings.
- Latitude is between -90 and 90, longitude between -180 and 180.
- Optional number fields accept a number or a numeric string. `null` or `""` clears them.

`PUT` changes only the fields you send. `DELETE` returns `204` with no body.

## Errors

Errors look like `{ "error": "title is required" }`.

| Status | Meaning |
| --- | --- |
| 400 | A field is missing or invalid, or the body is not valid JSON |
| 404 | The trip, item, expense, share link or address does not exist |
| 413 | The request body is too large |
| 500 | Unexpected server error |

## Health

| Request | Response |
| --- | --- |
| `GET /health` | `200 { "status": "ok" }` |
| `GET /health/db` | `200 { "status": "ok", "database": "connected" }`, or `503 { "status": "error", "database": "unreachable" }` |

## Trips

| Request | Response |
| --- | --- |
| `GET /trips` | `200` array of trips, oldest first |
| `POST /trips` | `201` the new trip |
| `GET /trips/:id` | `200` the trip |
| `PUT /trips/:id` | `200` the updated trip |
| `DELETE /trips/:id` | `204`; also deletes its items and expenses |

| Field | Required on create | Rules |
| --- | --- | --- |
| `title` | Yes | Non-empty text |
| `startLocation` | Yes | Non-empty text |
| `destination` | Yes | Non-empty text |
| `startDate` | Yes | Date |
| `endDate` | Yes | Date, not before `startDate` |
| `startLat`, `startLng`, `destLat`, `destLng` | No | Coordinates |
| `budget` | No | 0 to 99999999.99 |
| `isBookmarked` | No | `true` or `false`, default `false` |

Example:

```json
POST /api/trips
{
  "title": "Chicago Weekend",
  "startLocation": "Milwaukee, WI",
  "destination": "Chicago, IL",
  "startDate": "2026-11-13",
  "endDate": "2026-11-15",
  "budget": 500
}
```

Responses also include `id`, `shareToken`, `userId`, `createdAt` and `updatedAt`. Fields not set are `null`.

## Itinerary items

| Request | Response |
| --- | --- |
| `GET /trips/:id/items` | `200` array, sorted by date then time |
| `POST /trips/:id/items` | `201` the new item |
| `PUT /trips/:id/items/:itemId` | `200` the updated item |
| `DELETE /trips/:id/items/:itemId` | `204`; linked expenses are kept and unlinked |

| Field | Required on create | Rules |
| --- | --- | --- |
| `title` | Yes | Non-empty text |
| `date` | Yes | Date |
| `time` | Yes | Time, or `""` / `null` for no set time |
| `location` | No | Text, may be empty |
| `type` | No | Non-empty text, default `"Activity"`. The app uses `Flight`, `Hotel`, `Activity`, `Park`, `Shopping`, `Food`, `Transportation`, `Saved Spot` |
| `notes` | No | Text or `null` |
| `lat`, `lng` | No | Coordinates |

The API does not require an item's date to fall inside the trip; the app's forms check that.

## Expenses

| Request | Response |
| --- | --- |
| `GET /trips/:id/expenses` | `200` array, newest date first |
| `POST /trips/:id/expenses` | `201` the new expense |
| `PUT /trips/:id/expenses/:expenseId` | `200` the updated expense |
| `DELETE /trips/:id/expenses/:expenseId` | `204` |

| Field | Required on create | Rules |
| --- | --- | --- |
| `description` | Yes | Non-empty text |
| `amount` | Yes | More than 0, up to 99999999.99 |
| `date` | Yes | Date |
| `category` | No | `LODGING`, `TRANSPORTATION`, `MEALS`, `ACTIVITIES`, `SHOPPING` or `OTHER` (default) |
| `receiptUrl` | No | `http` or `https` link; `null` or `""` removes it |
| `itineraryItemId` | No | An item on the same trip; `null` or `""` unlinks it |
| `addToItinerary` | No | Create only. `true` also creates an itinerary item and links it. Cannot be combined with `itineraryItemId` |

Example:

```json
POST /api/trips/:id/expenses
{
  "description": "Boat tour tickets",
  "amount": 78,
  "category": "ACTIVITIES",
  "date": "2026-11-14",
  "addToItinerary": true
}
```

When `addToItinerary` is `true`, the response also contains the new item as `itineraryItem`.

## Sharing

| Request | Response |
| --- | --- |
| `POST /trips/:id/share` | `200 { "shareToken": "..." }`. The same token is returned every time |
| `GET /trips/shared/:token` | `200 { "trip": { ... }, "items": [ ... ] }` |

The shared response is read-only and leaves out the trip id, budget, owner, bookmark and share token. Items leave out `tripId` and timestamps. Expenses are not included.

The web app shows a shared trip at `/shared/<token>`.
