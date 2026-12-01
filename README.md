# 🌎 Trippin — Travel Planner

**CS 37200: Web App Development**

Trippin keeps a trip's itinerary, map, budget and notes in one place instead of spreading them across several apps. Create a trip, schedule each stop, see the route on a map, track spending and share a view-only copy with the people travelling with you.

## 🔗 Live Demo

Not deployed yet. These links will be filled in when the deployment issues (#20, #21, #22) are finished.

| Part | Address |
| --- | --- |
| Web app (Vercel) | _coming soon_ |
| API (Render) | _coming soon_ |

Presentation material: [demo script](docs/demo-script.md) · [slides](docs/slides.html) (download the file and open it in a browser)

## 📸 Screenshots

| Itinerary | Budget and expenses |
| --- | --- |
| ![Itinerary items grouped by day](docs/screenshots/itinerary.png) | ![Budget summary, category totals and expense list](docs/screenshots/budget.png) |

| Saved trips | Add an itinerary item |
| --- | --- |
| ![Saved trips shown as cards with a bookmark filter](docs/screenshots/saved-trips.png) | ![Form for adding an itinerary item](docs/screenshots/add-item.png) |

**Shared, view-only link**

![Header of a shared view-only itinerary](docs/screenshots/shared-view.png)

## ✨ Features

**Trips**

- Create, edit and delete trips with a title, start, destination, dates and optional budget
- Switch between trips, or browse them as cards on the **Saved Trips** tab
- Bookmark trips and filter to just the bookmarked ones
- The app remembers which trip you had open

**Itinerary**

- Add, edit and delete items: flights, hotels, activities, parks, shopping, food, transportation and saved spots
- Items are grouped by day and sorted by time; location, time and notes are optional

**Map** (Google Maps)

- Location fields suggest places as you type
- Search for a place and bookmark it straight into the itinerary
- Pins and a connecting route line, for the whole trip or one day
- Driving time and distance from the previous stop

**Budget and expenses**

- Log expenses by category: lodging, transit, meals, activities, shopping and other
- See total spent, amount remaining or over budget, and a breakdown by category
- Link an expense to an itinerary item, or add it to the itinerary while logging it
- Attach a link to a receipt

**Sharing**

- **Share Trip** copies a link that shows the itinerary and map without any editing controls, and without the budget

### Known limitations

- There are no user accounts, so everyone using the same server sees and can edit the same trips.
- Receipts can be linked but not uploaded (stretch goal, #17).

## 🛠️ Technology Stack

| Area | Tools |
| --- | --- |
| Front-end | React 19, Vite, `@react-google-maps/api`, JavaScript, CSS |
| Back-end | Node.js, Express 5 (REST API) |
| Database | PostgreSQL with Prisma ORM |
| Testing | Vitest and React Testing Library (client), Jest and Supertest (server) |
| Linting | oxlint (client) |
| Deployment | Vercel (front-end), Render (API); database host being decided in #20 |

## 📂 Project Structure

```text
CS372-Group3-Trippin/
├── client/                  # React front-end (Vite)
│   ├── src/
│   │   ├── components/      # forms, map, saved trips, expense tracker
│   │   ├── hooks/           # travel time calculation
│   │   ├── services/        # API calls, Maps settings, browser preferences
│   │   ├── test/            # fake API and sample data for tests
│   │   ├── App.jsx
│   │   └── main.jsx
│   └── vite.config.js
├── server/                  # Express API
│   ├── prisma/              # schema, migrations, demo data
│   ├── src/
│   │   ├── routes/trips.js  # all trip, item, expense and share routes
│   │   ├── app.js
│   │   └── index.js
│   └── tests/               # unit and integration tests
├── docs/                    # API reference, screenshots, demo material
└── README.md
```

## ⚙️ Local Setup

### Requirements

- Node.js 22.13 or newer, and npm
- PostgreSQL (on macOS: `brew install postgresql@16`, then `brew services start postgresql@16`)
- A Google Maps API key for the map features ([setup guide](google_maps_api_setup_guide.md))

```bash
git clone https://github.com/ArminaRahman234/CS372-Group3-Trippin.git
cd CS372-Group3-Trippin
```

Run the server and the client in **two separate terminals**.

### 1. Server (http://localhost:5000)

```bash
cd server
npm install
createdb trippin          # make an empty database
cp .env.example .env      # then set DATABASE_URL in .env
npm run db:migrate        # create the tables
npm run db:seed           # optional: add a demo trip
npm run dev
```

Check http://localhost:5000/api/health (server) and http://localhost:5000/api/health/db (database).

### 2. Client (http://localhost:5173)

```bash
cd client
npm install
cp .env.example .env      # then set VITE_GOOGLE_MAPS_API_KEY in .env
npm run dev
```

> **macOS:** AirPlay uses port 5000. If the server cannot start or the app cannot reach it, set `PORT=5001` in `server/.env`, add `VITE_API_PROXY=http://localhost:5001` to `client/.env`, and restart both.

### Environment variables

Real values go in `.env` files, which are ignored by Git. **Never commit them.**

| File | Name | Needed | Purpose |
| --- | --- | --- | --- |
| `server/.env` | `DATABASE_URL` | Yes | PostgreSQL connection string |
| `server/.env` | `PORT` | No | Server port, default `5000` |
| `server/.env` | `TEST_DATABASE_URL` | No | Database for integration tests; name must end in `_test` |
| `client/.env` | `VITE_GOOGLE_MAPS_API_KEY` | For the map | Google Maps API key |
| `client/.env` | `VITE_API_PROXY` | No | Where the dev server forwards `/api`, default `http://localhost:5000` |
| `client/.env` | `VITE_API_URL` | Deployed builds | Full API address ending in `/api` |

### Database commands (run inside `server/`)

| Command | What it does |
| --- | --- |
| `npm run db:migrate` | Applies new migrations. After editing `schema.prisma`, it also creates a migration for the change |
| `npm run db:deploy` | Applies existing migrations only, for a hosted database |
| `npm run db:seed` | Adds a demo user and trip |
| `npm run db:studio` | Opens Prisma Studio to browse the data in your browser |
| `npm run db:reset` | Deletes all data and re-runs every migration |

The schema in `server/prisma/schema.prisma` has four tables: `User`, `Trip`, `ItineraryItem` and `Expense`. Deleting a trip also deletes its itinerary items and expenses. An expense can be linked to one itinerary item; deleting that item keeps the expense and removes the link.

## 📡 API

All addresses start with `/api`. Requests and responses are JSON. Full field rules and examples are in the **[API reference](docs/api.md)**.

| Method | Address | Purpose |
| --- | --- | --- |
| GET | `/health`, `/health/db` | Server and database checks |
| GET, POST | `/trips` | List or create trips |
| GET, PUT, DELETE | `/trips/:id` | Read, update or delete a trip |
| POST | `/trips/:id/share` | Get the trip's share token |
| GET | `/trips/shared/:token` | Read-only shared itinerary |
| GET, POST | `/trips/:id/items` | List or add itinerary items |
| PUT, DELETE | `/trips/:id/items/:itemId` | Update or delete an item |
| GET, POST | `/trips/:id/expenses` | List or add expenses |
| PUT, DELETE | `/trips/:id/expenses/:expenseId` | Update or delete an expense |

## 🧪 Testing

**Client** (inside `client/`):

| Command | What it does |
| --- | --- |
| `npm test` | Component and service tests; stays open and re-runs on changes |
| `npm test -- --run` | Runs the tests once |
| `npm run lint` | Checks the code |
| `npm run build` | Builds the production files |

**Server** (inside `server/`):

| Command | What it does |
| --- | --- |
| `npm test` | Runs every test |
| `npm run test:unit` | Validation and error handling, no database needed |
| `npm run test:integration` | Tests that read and write a real PostgreSQL database |

The integration tests **delete data**, so they use their own database. By default it is your `DATABASE_URL` database name with `_test` added (for example `trippin_test`), created on the first run. To use a different one, set `TEST_DATABASE_URL` (the name must end in `_test`).

## 🚀 Deployment

The app is not deployed yet.

| Part | Host | Issue |
| --- | --- | --- |
| Database | To be decided | #20 |
| API | Render | #21 |
| Front-end | Vercel | #22 |

The deployed front-end needs `VITE_API_URL` and `VITE_GOOGLE_MAPS_API_KEY` set when it is built.

## 👥 Team

[@ArminaRahman234](https://github.com/ArminaRahman234) · [@mabickel04](https://github.com/mabickel04) · [@Riddhi0124](https://github.com/Riddhi0124)

Work is tracked on the [project board](https://github.com/users/ArminaRahman234/projects/1) and merged through feature branches and pull requests.

---

**Trippin — Plan less. Travel more. ✈️**
