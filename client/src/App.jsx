import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { GoogleLogin, googleLogout } from "@react-oauth/google";
import "./App.css";
import TripForm from "./components/TripForm";
import { ItineraryItem, ItineraryForm } from "./components/ItineraryForm";
import MapContainer from "./components/MapContainer";
import { useTravelTimes } from "./hooks/useTravelTimes";
import ExpenseTracker from "./components/ExpenseTracker";
import SavedTrips from "./components/SavedTrips";

import {
  getAuthToken,
  setAuthToken,
  clearAuthToken,
  signInWithGoogle,
  signInWithEmail,
  getTrips,
  addTrip,
  updateTrip,
  deleteTrip,
  shareTrip,
  getSharedTrip,
  getItineraryItems,
  createItineraryItem,
  updateItineraryItem,
  deleteItineraryItem,
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  itemTypeToExpenseCategory,
} from "./services/api";

import {
  getStoredActiveTripId,
  storeActiveTripId,
  getStoredSavedTripsFilter,
  storeSavedTripsFilter,
} from "./services/preferences";

const AUTH_USER_KEY = "trippin_auth_user";

function readStoredUser() {
  try {
    const raw = window.localStorage.getItem(AUTH_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStoredUser(user) {
  try {
    if (user) {
      window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(AUTH_USER_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

// shown only while there are no saved trips
const placeholderTrip = {
  id: null,
  title: "No trip yet",
  startLocation: "Start",
  destination: "Destination",
  startDate: "",
  endDate: "",
  budget: null,
};

const emptyTrip = {
  title: "",
  startLocation: "",
  destination: "",
  startDate: "",
  endDate: "",
  budget: "",
};

// "/shared/<token>" opens a read-only view of a shared trip instead of the planner
function readSharedToken() {
  const match = window.location.pathname.match(/^\/shared\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function getUserInitials(user) {
  const source = (user?.name || user?.email || "?").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function App() {
  const [sharedToken] = useState(readSharedToken);
  const isSharedView = Boolean(sharedToken);

  const [authToken, setAuthTokenState] = useState(getAuthToken);
  const [currentUser, setCurrentUser] = useState(readStoredUser);
  const [authError, setAuthError] = useState("");
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef(null);

  const [trips, setTrips] = useState([]);
  const [activeTripId, setActiveTripId] = useState(getStoredActiveTripId);
  const [items, setItems] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [isLoading, setIsLoading] = useState(!isSharedView && Boolean(getAuthToken()));
  const [errorMessage, setErrorMessage] = useState("");
  const [savedFilter, setSavedFilter] = useState(getStoredSavedTripsFilter);

  useEffect(() => {
    storeActiveTripId(activeTripId);
  }, [activeTripId]);

  useEffect(() => {
    storeSavedTripsFilter(savedFilter);
  }, [savedFilter]);

  useEffect(() => {
    if (!profileMenuOpen) return;

    function handleOutsideClick(event) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setProfileMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileMenuOpen]);

  const handleSignOut = useCallback(() => {
    googleLogout();
    clearAuthToken();
    writeStoredUser(null);
    setProfileMenuOpen(false);
    setAuthTokenState(null);
    setCurrentUser(null);
    setTrips([]);
    setItems([]);
    setExpenses([]);
    setActiveTripId(null);
    setErrorMessage("");
    setIsLoading(false);
  }, []);

  const handlePrivateApiError = useCallback(
    (err, fallbackAlertPrefix = null) => {
      const msg = err?.message || "Request failed";

      if (/401|invalid or expired token|authentication required/i.test(msg)) {
        handleSignOut();
        setAuthError("Your session expired. Please sign in again.");
        return;
      }
      if (fallbackAlertPrefix) {
        alert(`${fallbackAlertPrefix}: ${msg}`);
      } else {
        setErrorMessage(msg);
      }
    },
    [handleSignOut]
  );

  function completeSignIn(data) {
    setAuthToken(data.token);
    writeStoredUser(data.user || null);
    setAuthTokenState(data.token);
    setCurrentUser(data.user || null);
    setProfileMenuOpen(false);
    setIsLoading(true);
  }

  async function handleGoogleSuccess(credentialResponse) {
    const credential = credentialResponse?.credential;

    if (!credential) {
      setAuthError("Google did not return a sign-in credential.");
      return;
    }

    setIsSigningIn(true);
    setAuthError("");

    try {
      const data = await signInWithGoogle(credential);
      completeSignIn(data);
    } catch (err) {
      setAuthError(err.message || "Google sign-in failed.");
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleEmailSignIn(event) {
    event.preventDefault();
    const trimmed = emailInput.trim();
    if (!trimmed) {
      setAuthError("Please enter an email or Gmail address.");
      return;
    }

    setIsSigningIn(true);
    setAuthError("");

    try {
      const data = await signInWithEmail(trimmed);
      completeSignIn(data);
      setEmailInput("");
    } catch (err) {
      setAuthError(err.message || "Email sign-in failed.");
    } finally {
      setIsSigningIn(false);
    }
  }

  const hasSavedTrip = trips.length > 0;
  // default to the last trip when nothing is selected (or the selected one was deleted)
  const activeTrip =
    trips.find((trip) => trip.id === activeTripId) || trips[trips.length - 1] || placeholderTrip;

  // load every saved trip from the API once on startup when authenticated
  // (not on a shared link: that page only shows the one shared trip)
  useEffect(() => {
    if (isSharedView) return;
    if (!authToken) {
      setTrips([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setErrorMessage("");

    getTrips()
      .then((loaded) => {
        if (!cancelled) setTrips(loaded);
      })
      .catch((err) => {
        if (!cancelled) handlePrivateApiError(err);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isSharedView, authToken, handlePrivateApiError]);

  // load the itinerary and expenses whenever the selected trip changes
  useEffect(() => {
    if (isSharedView || !authToken || !activeTrip.id) {
      setItems([]);
      setExpenses([]);
      return;
    }

    let cancelled = false;

    Promise.all([
      getItineraryItems(activeTrip.id),
      getExpenses(activeTrip.id),
    ])
      .then(([loadedItems, loadedExpenses]) => {
        if (!cancelled) {
          setItems(loadedItems);
          setExpenses(loadedExpenses);
        }
      })
      .catch((err) => {
        if (!cancelled) handlePrivateApiError(err);
      });

    return () => {
      cancelled = true;
    };
  }, [isSharedView, authToken, activeTrip.id, handlePrivateApiError]);

  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);

  const [isTripModalOpen, setIsTripModalOpen] = useState(false);
  const [isEditingTrip, setIsEditingTrip] = useState(false);
  const [tripDraft, setTripDraft] = useState({ ...emptyTrip });

  const [activeTab, setActiveTab] = useState("trips"); // "trips" | "saved" | "budget"
  const [prefilledExpense, setPrefilledExpense] = useState(null);
  const [shareCopied, setShareCopied] = useState(false);

  const [sharedTrip, setSharedTrip] = useState(null);
  const [sharedItems, setSharedItems] = useState([]);
  const [sharedLoading, setSharedLoading] = useState(Boolean(sharedToken));
  const [sharedError, setSharedError] = useState("");

  useEffect(() => {
    if (!sharedToken) return;
    let cancelled = false;

    getSharedTrip(sharedToken)
      .then(({ trip, items: loadedItems }) => {
        if (!cancelled) {
          setSharedTrip(trip);
          setSharedItems(loadedItems);
        }
      })
      .catch((err) => {
        if (!cancelled) setSharedError(err.message);
      })
      .finally(() => {
        if (!cancelled) setSharedLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sharedToken]);

  async function handleShareTrip() {
    if (!hasSavedTrip) {
      alert("Please create a trip first.");
      return;
    }

    try {
      const { shareToken } = await shareTrip(activeTrip.id);
      setTrips((prev) =>
        prev.map((trip) =>
          trip.id === activeTrip.id ? { ...trip, shareToken } : trip
        )
      );
      const shareUrl = `${window.location.origin}/shared/${shareToken}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 3000);
      } else {
        window.prompt("Copy this view-only share link:", shareUrl);
      }
    } catch (err) {
      handlePrivateApiError(err, "Unable to share this trip");
    }
  }

  // stable so ExpenseTracker's effect doesn't re-run on every render
  const clearPrefilledExpense = useCallback(() => setPrefilledExpense(null), []);

  // expenses grouped by the itinerary item they are linked to
  const expensesByItemId = useMemo(() => {
    const groups = {};
    for (const exp of expenses) {
      if (!exp.itineraryItemId) continue;
      if (!groups[exp.itineraryItemId]) groups[exp.itineraryItemId] = [];
      groups[exp.itineraryItemId].push(exp);
    }
    return groups;
  }, [expenses]);

  // "+ Expense" / "Edit Expense" on an itinerary card
  function handleLogItemExpense(item) {
    const linked = expensesByItemId[item.id] || [];
    if (linked.length === 1) {
      setPrefilledExpense({ existingExpense: linked[0] });
    } else {
      setPrefilledExpense({
        itineraryItemId: item.id,
        description: item.title,
        category: itemTypeToExpenseCategory[item.type] || "OTHER",
        rawDate: item.rawDate || activeTrip.startDate || "",
      });
    }
    setActiveTab("budget");
  }

  const displayedItems = isSharedView ? sharedItems : items;

  const sortedItems = useMemo(() => [...displayedItems].sort((a, b) => {
    const dateA = a.rawDate ? new Date(`${a.rawDate}T${a.rawTime || "00:00"}`) : new Date(a.date);
    const dateB = b.rawDate ? new Date(`${b.rawDate}T${b.rawTime || "00:00"}`) : new Date(b.date);

    return dateA - dateB;
  }), [displayedItems]);

  const travelTimes = useTravelTimes(sortedItems);

  const groupedItems = sortedItems.reduce((groups, item) => {
    if (!groups[item.date]) {
      groups[item.date] = [];
    }

    groups[item.date].push(item);
    return groups;
  }, {});

  async function handleSaveItem(itemData) {
    if (!activeTrip.id) {
      alert("Please create a trip first.");
      return false;
    }

    try {
      if (editingItem?.id) {
        const saved = await updateItineraryItem(activeTrip.id, editingItem.id, itemData);
        setItems((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
      } else {
        const saved = await createItineraryItem(activeTrip.id, itemData);
        setItems((prev) => [...prev, saved]);
      }
      setErrorMessage("");
    } catch (err) {
      handlePrivateApiError(err, "Unable to save this item");
      return false;
    }

    return true;
  }

  async function handleDeleteItem(itemId) {
    if (!window.confirm("Are you sure you want to delete this item?")) return;

    try {
      await deleteItineraryItem(activeTrip.id, itemId);
      setItems((prev) => prev.filter((item) => item.id !== itemId));
      setExpenses((prev) =>
        prev.map((exp) => (exp.itineraryItemId === itemId ? { ...exp, itineraryItemId: null } : exp))
      );
    } catch (err) {
      handlePrivateApiError(err, "Unable to delete this item");
    }
  }

  async function handleSaveExpense(expenseData, expenseId = null, { addToItinerary = false } = {}) {
    if (!activeTrip.id) {
      alert("Please create a trip first.");
      return false;
    }

    try {
      if (expenseId) {
        const saved = await updateExpense(activeTrip.id, expenseId, expenseData);
        setExpenses((prev) => prev.map((exp) => (exp.id === saved.id ? saved : exp)));
      } else {
        const { expense, item } = await createExpense(activeTrip.id, expenseData, { addToItinerary });
        setExpenses((prev) => [expense, ...prev]);
        if (item) setItems((prev) => [...prev, item]);
      }
      setErrorMessage("");
      return true;
    } catch (err) {
      handlePrivateApiError(err, "Unable to save this expense");
      return false;
    }
  }

  async function handleDeleteExpense(expenseId) {
    if (!window.confirm("Are you sure you want to delete this expense?")) return;

    try {
      await deleteExpense(activeTrip.id, expenseId);
      setExpenses((prev) => prev.filter((exp) => exp.id !== expenseId));
    } catch (err) {
      handlePrivateApiError(err, "Unable to delete this expense");
    }
  }

  function handleEditItem(item) {
    setEditingItem(item);
    setShowItemModal(true);
  }

  async function handleSaveTrip(newTripData) {
    try {
      if (isEditingTrip && hasSavedTrip) {
        const saved = await updateTrip(activeTrip.id, newTripData);
        setTrips((prev) => prev.map((trip) => (trip.id === saved.id ? saved : trip)));
      } else {
        const saved = await addTrip(newTripData);
        setTrips((prev) => [...prev, saved]);
        setActiveTripId(saved.id);
        setActiveTab("trips");
      }
    } catch (err) {
      handlePrivateApiError(err, "Unable to save this trip");
      return false;
    }

    return true;
  }

  function handleOpenTripModal() {
    setShowItemModal(false);
    setIsEditingTrip(false);
    setTripDraft({ ...emptyTrip });
    setIsTripModalOpen(true);
  }

  function handleCloseTripModal() {
    setIsTripModalOpen(false);
    setIsEditingTrip(false);
    setTripDraft({ ...emptyTrip });
  }

  function handleEditTrip() {
    if (!hasSavedTrip) return;

    setShowItemModal(false);
    setIsEditingTrip(true);
    setTripDraft({
      title: activeTrip.title || "",
      startLocation: activeTrip.startLocation || "",
      destination: activeTrip.destination || "",
      startDate: activeTrip.startDate || "",
      endDate: activeTrip.endDate || "",
      startLat: activeTrip.startLat ?? null,
      startLng: activeTrip.startLng ?? null,
      destLat: activeTrip.destLat ?? null,
      destLng: activeTrip.destLng ?? null,
      budget: activeTrip.budget ?? "",
    });
    setIsTripModalOpen(true);
  }

  async function handleDeleteTrip() {
    if (!hasSavedTrip) return;

    const confirmed = window.confirm("Are you sure you want to delete this trip?");
    if (!confirmed) return;

    try {
      await deleteTrip(activeTrip.id);
    } catch (err) {
      handlePrivateApiError(err, "Unable to delete the trip");
      return;
    }

    setTrips((prev) => prev.filter((trip) => trip.id !== activeTrip.id));
    setActiveTripId(null);
    setTripDraft({ ...emptyTrip });
    setIsEditingTrip(false);
    setIsTripModalOpen(false);
  }

  async function handleToggleBookmark(trip) {
    if (!trip?.id) {
      alert("Please create a trip first.");
      return;
    }

    try {
      const saved = await updateTrip(trip.id, { isBookmarked: !trip.isBookmarked });
      setTrips((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
    } catch (err) {
      handlePrivateApiError(err, "Unable to update the bookmark");
    }
  }

  function handleOpenTrip(tripId) {
    setActiveTripId(tripId);
    setActiveTab("trips");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleAddBookmark(bookmarkData) {
    setEditingItem({
      id: null,
      title: bookmarkData.title || "",
      type: "Saved Spot",
      location: bookmarkData.location || "",
      lat: bookmarkData.lat || null,
      lng: bookmarkData.lng || null,
      rawDate: "",
      rawTime: "",
      notes: "",
    });

    setIsTripModalOpen(false);
    setShowItemModal(true);
  }

  if (isSharedView) {
    return (
      <div className="app">
        <header className="navbar">
          <div className="logo">Trippin</div>
          <nav>
            <span style={{ color: "#4f46e5", fontWeight: 600 }}>
              View-Only Shared Itinerary
            </span>
          </nav>
        </header>

        <main className="container">
          {sharedLoading && (
            <p style={{ color: "#64748b" }}>Loading shared itinerary...</p>
          )}
          {sharedError && <p style={{ color: "#ef4444" }}>{sharedError}</p>}

          {sharedTrip && (
            <>
              <section className="trip-header">
                <div>
                  <p className="eyebrow">SHARED TRIP · VIEW ONLY</p>
                  <h1>{sharedTrip.title}</h1>
                  <p className="route">
                    {`${sharedTrip.startLocation} → ${sharedTrip.destination}`}
                  </p>
                  <p className="dates">
                    {sharedTrip.startDate
                      ? `${sharedTrip.startDate} – ${sharedTrip.endDate}`
                      : ""}
                  </p>
                </div>
              </section>

              <section className="itinerary-section">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">TRIP SCHEDULE</p>
                    <h2>Itinerary</h2>
                  </div>
                </div>

                <MapContainer
                  activeTrip={sharedTrip}
                  itineraryItems={sortedItems}
                />

                <div className="timeline">
                  {Object.keys(groupedItems).length === 0 ? (
                    <p style={{ color: "#64748b" }}>
                      No itinerary items added yet for this trip.
                    </p>
                  ) : (
                    Object.entries(groupedItems).map(([date, dayItems]) => (
                      <div className="day" key={date}>
                        <h3>{date}</h3>
                        <div className="day-items">
                          {dayItems.map((item) => (
                            <ItineraryItem
                              key={item.id}
                              item={item}
                              travel={travelTimes[item.id]}
                            />
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    );
  }

  const tabs = [
    { id: "trips", label: "My Trips" },
    { id: "saved", label: "Saved Trips" },
    { id: "budget", label: "Budget" },
  ];

  return (
    <div className="app">
      <header className="navbar">
        <div className="logo">Trippin</div>
        <nav style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {authToken &&
            tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={activeTab === tab.id ? "active" : ""}
                aria-current={activeTab === tab.id ? "page" : undefined}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}

          {authToken && (
            <div ref={profileMenuRef} style={{ position: "relative" }}>
              <button
                type="button"
                title={
                  currentUser?.name && currentUser?.email
                    ? `${currentUser.name} (${currentUser.email})`
                    : currentUser?.name || currentUser?.email || "Account menu"
                }
                aria-label="Account menu"
                aria-expanded={profileMenuOpen}
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                style={{
                  width: "34px",
                  height: "34px",
                  borderRadius: "9999px",
                  background: "#4f46e5",
                  color: "#ffffff",
                  fontSize: "13px",
                  fontWeight: 700,
                  border: "none",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  userSelect: "none",
                }}
              >
                {getUserInitials(currentUser)}
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  style={{
                    position: "absolute",
                    right: 0,
                    top: "calc(100% + 8px)",
                    minWidth: "210px",
                    padding: "12px",
                    borderRadius: "12px",
                    background: "#ffffff",
                    boxShadow: "0 10px 25px rgba(15, 23, 42, 0.14)",
                    border: "1px solid #e2e8f0",
                    zIndex: 50,
                    textAlign: "left",
                  }}
                >
                  {(currentUser?.name || currentUser?.email) && (
                    <div
                      style={{
                        paddingBottom: "10px",
                        marginBottom: "10px",
                        borderBottom: "1px solid #e2e8f0",
                      }}
                    >
                      {currentUser.name && (
                        <div style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a" }}>
                          {currentUser.name}
                        </div>
                      )}
                      {currentUser.email && (
                        <div style={{ fontSize: "12px", color: "#64748b", wordBreak: "break-word" }}>
                          {currentUser.email}
                        </div>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="save-button"
                    onClick={handleSignOut}
                    style={{ width: "100%" }}
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          )}
        </nav>
      </header>

      <main className="container">
        {!authToken ? (
          <section
            style={{
              maxWidth: "440px",
              margin: "48px auto",
              padding: "32px",
              borderRadius: "16px",
              background: "#ffffff",
              boxShadow: "0 4px 20px rgba(15, 23, 42, 0.08)",
              textAlign: "center",
            }}
          >
            <p className="eyebrow">WELCOME TO TRIPPIN</p>
            <h1 style={{ marginBottom: "8px" }}>Sign in to your trips</h1>
            <p style={{ color: "#64748b", marginBottom: "24px" }}>
              Sign in with Google or enter an email / Gmail address to manage your trips, itineraries, and budget.
            </p>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <GoogleLogin
                onSuccess={handleGoogleSuccess}
                onError={() => setAuthError("Google sign-in was cancelled or failed.")}
              />
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                margin: "20px 0",
                color: "#94a3b8",
                fontSize: "12px",
              }}
            >
              <span style={{ flex: 1, height: "1px", background: "#e2e8f0" }} />
              <span>OR</span>
              <span style={{ flex: 1, height: "1px", background: "#e2e8f0" }} />
            </div>

            <form
              onSubmit={handleEmailSignIn}
              style={{ display: "flex", flexDirection: "column", gap: "10px" }}
            >
              <input
                type="email"
                value={emailInput}
                onChange={(event) => setEmailInput(event.target.value)}
                placeholder="Enter email or Gmail (e.g. name@gmail.com)"
                aria-label="Email or Gmail address"
                disabled={isSigningIn}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  fontSize: "14px",
                }}
              />
              <button
                type="submit"
                className="add-button"
                disabled={isSigningIn}
              >
                Continue with Email
              </button>
            </form>

            {isSigningIn && (
              <p style={{ color: "#64748b", marginTop: "16px" }}>Signing in...</p>
            )}
            {authError && (
              <p style={{ color: "#ef4444", marginTop: "16px" }}>{authError}</p>
            )}
          </section>
        ) : (
          <>
            {isLoading && <p style={{ color: "#64748b" }}>Loading your trips...</p>}
            {errorMessage && <p style={{ color: "#ef4444" }}>{errorMessage}</p>}

            {activeTab === "saved" ? (
              <SavedTrips
                trips={trips}
                activeTripId={activeTrip.id}
                filter={savedFilter}
                onFilterChange={setSavedFilter}
                onOpenTrip={handleOpenTrip}
                onToggleBookmark={handleToggleBookmark}
                onCreateTrip={handleOpenTripModal}
                isLoading={isLoading}
              />
            ) : (
              <>
                <section className="trip-header">
                  <div>
                    <p className="eyebrow">MY TRIP</p>
                    {trips.length > 1 && (
                      <select
                        value={activeTrip.id}
                        onChange={(event) => setActiveTripId(event.target.value)}
                        aria-label="Choose a trip"
                      >
                        {trips.map((trip) => (
                          <option key={trip.id} value={trip.id}>
                            {trip.title}
                          </option>
                        ))}
                      </select>
                    )}
                    <h1>{activeTrip.title}</h1>

                    <p className="route">
                      {`${activeTrip.startLocation} → ${activeTrip.destination}`}
                    </p>

                    <p className="dates">
                      {activeTrip.startDate ? `${activeTrip.startDate} – ${activeTrip.endDate}` : ""}
                    </p>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "flex-end",
                      gap: "12px",
                    }}
                  >
                    <div style={{ display: "flex", gap: "10px" }}>
                      <button
                        className="add-button"
                        onClick={handleOpenTripModal}
                      >
                        + Create Trip
                      </button>

                      {hasSavedTrip && (
                        <>
                          <button
                            className="save-button"
                            onClick={handleEditTrip}
                          >
                            ✏️ Edit Trip
                          </button>

                          <button
                            className="save-button"
                            onClick={handleDeleteTrip}
                          >
                            🗑️ Delete Trip
                          </button>
                        </>
                      )}

                      <button
                        className="save-button"
                        onClick={() => handleToggleBookmark(hasSavedTrip ? activeTrip : null)}
                      >
                        {activeTrip.isBookmarked ? "♥ Saved" : "♡ Save Trip"}
                      </button>

                      {hasSavedTrip && (
                        <button
                          className="save-button"
                          onClick={handleShareTrip}
                        >
                          {shareCopied ? "✓ Link Copied!" : "🔗 Share Trip"}
                        </button>
                      )}
                    </div>

                    {hasSavedTrip && (
                      <div
                        onClick={() => setActiveTab("budget")}
                        title="View Budget & Expenses"
                        style={{
                          cursor: "pointer",
                          fontSize: "15px",
                          fontWeight: "600",
                          background: "rgba(255, 255, 255, 0.16)",
                          padding: "6px 14px",
                          borderRadius: "10px",
                        }}
                      >
                        💰 Spent:{" "}
                        {new Intl.NumberFormat("en-US", {
                          style: "currency",
                          currency: "USD",
                        }).format(
                          expenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0)
                        )}
                        {activeTrip.budget !== null && activeTrip.budget !== undefined
                          ? ` / ${new Intl.NumberFormat("en-US", {
                              style: "currency",
                              currency: "USD",
                            }).format(Number(activeTrip.budget))}`
                          : ""}
                      </div>
                    )}
                  </div>
                </section>

                {activeTab === "trips" ? (
                  <section className="itinerary-section">
                    <div className="section-heading">
                      <div>
                        <p className="eyebrow">TRIP SCHEDULE</p>
                        <h2>My Itinerary</h2>
                      </div>

                      <button
                        className="add-button"
                        onClick={() => {
                          setEditingItem(null);
                          setIsTripModalOpen(false);
                          setShowItemModal(true);
                        }}
                      >
                        + Add Item
                      </button>
                    </div>

                    {/*render map, spot search and bookmark, spot pins, route lines*/}
                    <MapContainer
                      onAddBookmark={handleAddBookmark}
                      activeTrip={activeTrip}
                      itineraryItems={sortedItems}
                    />

                    <div className="timeline">
                      {Object.keys(groupedItems).length === 0 ? (
                        <p style={{ color: "#64748b" }}>No itinerary items added yet for this trip.</p>
                      ) : (
                        Object.entries(groupedItems).map(([date, dayItems]) => (
                          <div className="day" key={date}>
                            <h3>{date}</h3>

                            <div className="day-items">
                              {dayItems.map((item) => (
                                <ItineraryItem
                                  key={item.id}
                                  item={item}
                                  travel={travelTimes[item.id]}
                                  itemExpenses={expensesByItemId[item.id] || []}
                                  onEdit={handleEditItem}
                                  onDelete={handleDeleteItem}
                                  onLogExpense={handleLogItemExpense}
                                />
                              ))}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                ) : (
                  <ExpenseTracker
                    activeTrip={activeTrip}
                    expenses={expenses}
                    itineraryItems={sortedItems}
                    prefilledExpense={prefilledExpense}
                    onClearPrefilledExpense={clearPrefilledExpense}
                    onSaveExpense={handleSaveExpense}
                    onDeleteExpense={handleDeleteExpense}
                    onEditTripBudget={handleEditTrip}
                  />
                )}
              </>
            )}
          </>
        )}
      </main>

      <ItineraryForm
        isOpen={showItemModal}
        onClose={() => {
          setShowItemModal(false);
          setEditingItem(null);
        }}
        onSave={handleSaveItem}
        editingItem={editingItem}
        activeTrip={activeTrip}
      />

      <TripForm
        isOpen={isTripModalOpen}
        onClose={handleCloseTripModal}
        onSaveTrip={handleSaveTrip}
        tripDraft={tripDraft}
        setTripDraft={setTripDraft}
        isEditing={isEditingTrip}
      />
    </div>
  );
}

export default App;