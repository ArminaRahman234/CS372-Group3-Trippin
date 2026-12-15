// talks to the express api (replaces the old localStorage tripStorage.js)
// every function returns a promise and throws an Error with a readable message if something fails
const API_URL = import.meta.env.VITE_API_URL || "/api";
const AUTH_TOKEN_KEY = "trippin_auth_token";

export function getAuthToken() {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors in restricted environments
  }
}

export function clearAuthToken() {
  setAuthToken(null);
}

export const typeIcons = { // types of activities
  Flight: "✈️",
  Hotel: "🏨",
  Activity: "🎟️",
  Park: "🌳",
  Shopping: "🛍️",
  Food: "🍽️",
  Transportation: "🚗",
  "Saved Spot": "📍",
};

export const expenseCategories = {
  LODGING: { label: "Lodging", icon: "🏨" },
  TRANSPORTATION: { label: "Transit", icon: "🚗" },
  MEALS: { label: "Meals", icon: "🍽️" },
  ACTIVITIES: { label: "Activities", icon: "🎟️" },
  SHOPPING: { label: "Shopping", icon: "🛍️" },
  OTHER: { label: "Other", icon: "🧾" },
};

// default expense category when logging an expense for an itinerary item
export const itemTypeToExpenseCategory = {
  Hotel: "LODGING",
  Flight: "TRANSPORTATION",
  Transportation: "TRANSPORTATION",
  Food: "MEALS",
  Activity: "ACTIVITIES",
  Park: "ACTIVITIES",
  Shopping: "SHOPPING",
  "Saved Spot": "OTHER",
};

// today's date as "YYYY-MM-DD" in the user's own time zone
// (toISOString() is UTC, which is already "tomorrow" on a US evening)
export function todayDateString() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  let response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error("Cannot reach the server. Is the API running?");
  }

  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }

  return data;
}

// AUTH FUNCTIONS
export function signInWithGoogle(credential) {
  return request("/auth/google", {
    method: "POST",
    body: { credential },
  });
}

export function signInWithEmail(email) {
  return request("/auth/email", {
    method: "POST",
    body: { email },
  });
}

// the database stores date "YYYY-MM-DD" and time "HH:MM"
// the UI also wants a pretty date label, a 12 hour time and an icon

function toUiItem(item) {
  const [year, month, day] = item.date.split("-");

  let formattedTime = "";
  if (item.time) {
    const [hours, minutes] = item.time.split(":");
    const timeDate = new Date();
    timeDate.setHours(hours, minutes);
    formattedTime = timeDate.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  }

  return {
    ...item,
    rawDate: item.date,
    rawTime: item.time || "",
    date: new Date(year, month - 1, day).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    }),
    time: formattedTime,
    icon: typeIcons[item.type] || "📍",
  };
}

function toApiItem(item) {
  return {
    title: item.title,
    type: item.type,
    location: item.location,
    lat: item.lat ?? null,
    lng: item.lng ?? null,
    date: item.rawDate,
    time: item.rawTime,
    notes: item.notes || null,
  };
}

function toUiExpense(expense) {
  const [year, month, day] = expense.date.split("-");
  const meta = expenseCategories[expense.category] || expenseCategories.OTHER;

  return {
    ...expense,
    rawDate: expense.date,
    date: new Date(year, month - 1, day).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
    categoryLabel: meta.label,
    icon: meta.icon,
  };
}

function toApiExpense(expense) {
  return {
    description: expense.description,
    amount: Number(expense.amount),
    category: expense.category,
    date: expense.rawDate || expense.date,
    receiptUrl: expense.receiptUrl || null,
    itineraryItemId: expense.itineraryItemId || null,
  };
}

// --- TRIP FUNCTIONS ---
export function getTrips() {
  return request("/trips");
}

export function addTrip(tripData) {
  return request("/trips", { method: "POST", body: tripData });
}

export function updateTrip(tripId, updatedData) {
  return request(`/trips/${tripId}`, { method: "PUT", body: updatedData });
}

// the server also deletes the trip's itinerary items
export function deleteTrip(tripId) {
  return request(`/trips/${tripId}`, { method: "DELETE" });
}

export function shareTrip(tripId) {
  return request(`/trips/${tripId}/share`, { method: "POST" });
}

export async function getSharedTrip(token) {
  const data = await request(`/trips/shared/${encodeURIComponent(token)}`);
  return {
    trip: data.trip,
    items: (data.items || []).map(toUiItem),
  };
}

// --- ITINERARY FUNCTIONS ---
export async function getItineraryItems(tripId) {
  const items = await request(`/trips/${tripId}/items`);
  return items.map(toUiItem);
}

export async function createItineraryItem(tripId, itemData) {
  return toUiItem(await request(`/trips/${tripId}/items`, { method: "POST", body: toApiItem(itemData) }));
}

export async function updateItineraryItem(tripId, itemId, itemData) {
  return toUiItem(
    await request(`/trips/${tripId}/items/${itemId}`, { method: "PUT", body: toApiItem(itemData) })
  );
}

export function deleteItineraryItem(tripId, itemId) {
  return request(`/trips/${tripId}/items/${itemId}`, { method: "DELETE" });
}

// --- EXPENSE FUNCTIONS ---
export async function getExpenses(tripId) {
  const expenses = await request(`/trips/${tripId}/expenses`);
  return expenses.map(toUiExpense);
}

// options.addToItinerary = true also creates a new itinerary item linked to the expense
// returns { expense, item } where item is the new itinerary item (or null)
export async function createExpense(tripId, expenseData, { addToItinerary = false } = {}) {
  const body = toApiExpense(expenseData);
  if (addToItinerary) {
    body.addToItinerary = true;
    body.itineraryItemId = null;
  }

  const { itineraryItem, ...saved } = await request(`/trips/${tripId}/expenses`, {
    method: "POST",
    body,
  });

  return {
    expense: toUiExpense(saved),
    item: itineraryItem ? toUiItem(itineraryItem) : null,
  };
}

export async function updateExpense(tripId, expenseId, expenseData) {
  return toUiExpense(
    await request(`/trips/${tripId}/expenses/${expenseId}`, {
      method: "PUT",
      body: toApiExpense(expenseData),
    })
  );
}

export function deleteExpense(tripId, expenseId) {
  return request(`/trips/${tripId}/expenses/${expenseId}`, { method: "DELETE" });
}