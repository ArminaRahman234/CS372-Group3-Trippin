# 🌎 Trippin — Travel Planner

**CS 37200: Web App Development**

Trippin is a modern travel planning web application designed to make organizing trips easier. Instead of keeping itineraries, locations, budgets, booking information, and travel notes across multiple apps, Trippin brings everything together into one simple dashboard.

Users can create trips, organize itinerary items, explore locations on an interactive map, track expenses, save multiple trips, and share their travel plans with others.

---

### Deployment

* **Front-End**: Vercel — [https://cs-372-group3-trippin.vercel.app](https://cs-372-group3-trippin.vercel.app) (root directory: `client`, with `client/vercel.json` rewriting routes to `/index.html` for `/shared/:token` links)
* **Back-End**: Render — [https://trippin-api.onrender.com/api](https://trippin-api.onrender.com/api)
* **Database**: PostgreSQL with Prisma ORM

## ✨ Features

### 🔐 User Accounts & Authentication

* Sign in with Google OAuth or email
* Keep trips, itineraries, and budgets scoped to your account
* View account details and sign out from the navbar profile menu

### 🧳 Trip Management

* Create a trip with a title, starting location, destination, and travel dates
* Save multiple trips
* Edit and delete trip information
* Bookmark trips for easier access

### 📅 Itinerary Management

* Add, edit, and delete itinerary items
* Organize flights, hotels, rental cars, activities, parks, shopping locations, and other stops
* Keep scheduled and flexible activities together

### 🗺️ Interactive Map

* Interactive Google Maps integration
* Search for points of interest
* Bookmark locations
* Display itinerary stops on the map
* View routes between locations
* Estimate travel times between stops

### 💰 Budget & Expense Tracking

* Set a total trip budget
* Manually log expenses
* Organize expenses into categories such as:

  * Lodging
  * Transportation
  * Meals
  * Activities
  * Shopping
* Monitor spending throughout the trip

### 🔗 Trip Sharing

* Generate a shareable link for a trip
* Allow friends and travel companions to view an itinerary without editing it

### 🧾 Stretch Goal

* Upload receipt images or booking confirmation documents
* Attach uploaded files to expenses

---

## 🛠️ Technology Stack

### Front-End

* React 19
* Vite
* Tailwind CSS
* `@react-google-maps/api`
* `@react-oauth/google`
* JavaScript
* HTML/CSS

### Back-End

* Node.js
* Express.js
* REST API
* `google-auth-library`
* `jsonwebtoken`

### Database

* PostgreSQL
* Prisma ORM

### Testing

* Jest
* Supertest

### Deployment

* Vercel — Front-End
* Render or Railway — Back-End and PostgreSQL

### Version Control

* Git
* GitHub
* Feature branches
* Pull requests

---

## 📂 Planned Project Structure

```text
CS372-Group3-Trippin/
│
├── client/                 # React front-end (Vite)
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── vercel.json
│   ├── vite.config.js
│   └── package.json
│
├── server/                 # Node/Express back-end
│   ├── src/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   └── index.js
│   ├── prisma/
│   │   └── schema.prisma
│   ├── tests/
│   └── package.json
│
├── .gitignore
└── README.md
```

*The project structure may change as development progresses.*

---

## ⚙️ Local Setup

The exact setup instructions will be updated as development progresses.

**Requirements:** Node.js (LTS) and npm

```bash
# Clone the repository and enter
git clone <repository-url>
cd CS372-Group3-Trippin
```
Run the client and the server in **two seperate termianals**.

**Client** (http://localhost:5173)

```bash
cd client
npm install
npm run dev
```

**Server** (http://localhost:5000)

The server needs a PostgreSQL database. Install PostgreSQL locally (for example `brew install postgresql@16` on macOS), then:

```bash
cd server
npm install
createdb trippin                 # make an empty database
cp .env.example .env             # then set DATABASE_URL in .env
npm run db:migrate               # create the tables from prisma/schema.prisma
npm run db:seed                  # optional: add a demo trip
npm run dev
```
To check the server is running, visit http://localhost:5000/api/health. To check it can reach the database, visit http://localhost:5000/api/health/db.

**Database commands** (run inside `server/`)

| Command | What it does |
| --- | --- |
| `npm run db:migrate` | Applies new migrations. After editing `schema.prisma`, it also creates a migration for the change |
| `npm run db:seed` | Adds a demo user and trip |
| `npm run db:studio` | Opens Prisma Studio to browse the data in your browser |
| `npm run db:reset` | Deletes all data and re-runs every migration |

The schema lives in `server/prisma/schema.prisma` and has four tables: `User`, `Trip`, `ItineraryItem` and `Expense`. Deleting a trip also deletes its itinerary items and expenses. An expense can be linked to one itinerary item (`itineraryItemId`); deleting that item keeps the expense and just removes the link.

Environment variables such as database credentials and Google Maps API keys should be stored in a `.env` file and should **not** be committed to GitHub.

---

## 🔒 Environment Variables

Front-end (`client/.env` — Vite requires the `VITE_` prefix):

```env
VITE_API_URL=http://localhost:5000/api
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
VITE_GOOGLE_CLIENT_ID=your_google_oauth_client_id
```

Back-end (`server/.env`):

```env
DATABASE_URL=your_postgresql_database_url
GOOGLE_MAPS_API_KEY=your_google_maps_api_key
GOOGLE_CLIENT_ID=your_google_oauth_client_id
JWT_SECRET=your_jwt_secret
PORT=5000
```

A `.env.example` file is included in the repository to show which environment variables are required without exposing private API keys.

---

## 🧪 Testing

The back-end uses **Jest** and **Supertest** for testing.

Covered so far:

* Trip CRUD endpoints, including the trip budget
* Itinerary item CRUD endpoints
* Expense CRUD endpoints, including links to itinerary items and "add to itinerary"
* Input validation and error handling
* Health checks and database interactions

The front-end uses **Vitest** and **React Testing Library**. Run `npm test` inside `client/`.

Run these inside `server/`:

| Command | What it does |
| --- | --- |
| `npm test` | Runs every test |
| `npm run test:unit` | Validation and error handling tests, no database needed |
| `npm run test:integration` | Tests that read and write a real PostgreSQL database |

The integration tests **delete data**, so they use their own database. By default it is your `DATABASE_URL` database name with `_test` added (for example `trippin_test`), and it is created automatically on the first run. To use a different one, set `TEST_DATABASE_URL` in `server/.env` (the name must end in `_test`).

---

## 🎯 Project Goal

The goal of Trippin is to create a practical full-stack web application while demonstrating concepts learned in **CS 37200 Web App Development**, including React development, REST APIs, database integration, testing, version control, deployment, and team-based software development.

By the end of the project, Trippin will provide users with one organized place to plan, manage, track, and share their trips.

---

**Trippin — Plan less. Travel more. ✈️**
