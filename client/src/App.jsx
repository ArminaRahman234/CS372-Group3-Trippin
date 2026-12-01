import { useState, useEffect, useMemo, useCallback } from "react";
import "./App.css";
import TripForm from "./components/TripForm";
import { ItineraryItem, ItineraryForm } from "./components/ItineraryForm";
import MapContainer from "./components/MapContainer";
import { useTravelTimes } from "./hooks/useTravelTimes";
import ExpenseTracker from "./components/ExpenseTracker";
import SavedTrips from "./components/SavedTrips";

import {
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

function App() {
  const [sharedToken] = useState(readSharedToken);
  const isSharedView = Boolean(sharedToken);

  const [trips, setTrips] = useState([]);
  const [activeTripId, setActiveTripId] = useState(getStoredActiveTripId);
  const [items, setItems] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [savedFilter, setSavedFilter] = useState(getStoredSavedTripsFilter);

  useEffect(() => {
    storeActiveTripId(activeTripId);
  }, [activeTripId]);

  useEffect(() => {
    storeSavedTripsFilter(savedFilter);
  }, [savedFilter]);

  const hasSavedTrip = trips.length > 0;
  // default to the last trip when nothing is selected (or the selected one was deleted)
  const activeTrip =
    trips.find((trip) => trip.id === activeTripId) || trips[trips.length - 1] || placeholderTrip;

  // load every saved trip from the API once on startup
  // (not on a shared link: that page only shows the one shared trip)
  useEffect(() => {
    if (isSharedView) return;
    let cancelled = false;

    getTrips()
      .then((loaded) => {
        if (!cancelled) setTrips(loaded);
      })
      .catch((err) => {
        if (!cancelled) setErrorMessage(err.message);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isSharedView]);

  // load the itinerary and expenses whenever the selected trip changes
  useEffect(() => {
    if (!activeTrip.id) {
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
        if (!cancelled) setErrorMessage(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTrip.id]);

  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  
  const [isTripModalOpen, setIsTripModalOpen] = useState(false);
  const [isEditingTrip, setIsEditingTrip] = useState(false);
  const [tripDraft, setTripDraft] = useState({...emptyTrip});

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
      alert(`Unable to share this trip: ${err.message}`);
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

  const sortedItems = useMemo(() => [...displayedItems].sort((a, b) => { // sort itenary items list by date, then time
    const dateA = a.rawDate ? new Date(`${a.rawDate}T${a.rawTime || "00:00"}`) : new Date(a.date);
    const dateB = b.rawDate ? new Date(`${b.rawDate}T${b.rawTime || "00:00"}`) : new Date(b.date);

    return dateA - dateB;
  }), [displayedItems]);

  const travelTimes = useTravelTimes(sortedItems);

  const groupedItems = sortedItems.reduce((groups, item) => { // group itenary items by date
    if (!groups[item.date]) {
      groups[item.date] = [];
    }

    groups[item.date].push(item);
    return groups;
  }, {});


  // returns false when nothing was saved, so the form stays open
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
      alert(`Unable to save this item: ${err.message}`);
      return false;
    }

    return true;
  }

  async function handleDeleteItem(itemId) {
    if (!window.confirm("Are you sure you want to delete this item?")) return;

    try {
      await deleteItineraryItem(activeTrip.id, itemId);
      setItems((prev) => prev.filter((item) => item.id !== itemId));
      // the server keeps linked expenses and clears their link, so mirror that here
      setExpenses((prev) =>
        prev.map((exp) => (exp.itineraryItemId === itemId ? { ...exp, itineraryItemId: null } : exp))
      );
    } catch (err) {
      alert(`Unable to delete this item: ${err.message}`);
    }
  }

  // returns true when the expense was saved, so the form knows whether it can close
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
        // the server creates the expense and (optionally) its itinerary item in one transaction
        const { expense, item } = await createExpense(activeTrip.id, expenseData, { addToItinerary });
        setExpenses((prev) => [expense, ...prev]);
        if (item) setItems((prev) => [...prev, item]);
      }
      setErrorMessage("");
      return true;
    } catch (err) {
      alert(`Unable to save this expense: ${err.message}`);
      return false;
    }
  }

  async function handleDeleteExpense(expenseId) {
    if (!window.confirm("Are you sure you want to delete this expense?")) return;

    try {
      await deleteExpense(activeTrip.id, expenseId);
      setExpenses((prev) => prev.filter((exp) => exp.id !== expenseId));
    } catch (err) {
      alert(`Unable to delete this expense: ${err.message}`);
    }
  }

  function handleEditItem(item) {
    setEditingItem(item);
    setShowItemModal(true);
  }

  // Save a newly created trip or update an existing trip.
  // Returns false when the save fails, so the form stays open.
  async function handleSaveTrip(newTripData) {
    try {
      if (isEditingTrip && hasSavedTrip) {
        const saved = await updateTrip(activeTrip.id, newTripData);
        setTrips((prev) => prev.map((trip) => (trip.id === saved.id ? saved : trip)));
      } else {
        const saved = await addTrip(newTripData);
        setTrips((prev) => [...prev, saved]);
        setActiveTripId(saved.id); // jump to the trip that was just created
        setActiveTab("trips");
      }
    } catch (err) {
      alert(`Unable to save this trip: ${err.message}`);
      return false;
    }

    return true;
  }

  // Open a blank form to create a new trip.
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

  // Open the form with the current trip's details.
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

  // Delete the current trip after confirmation.
  async function handleDeleteTrip() {
    if (!hasSavedTrip) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this trip?"
    );

    if (!confirmed) return;

    try {
      await deleteTrip(activeTrip.id);
    } catch (err) {
      alert(`Unable to delete the trip: ${err.message}`);
      return;
    }

    setTrips((prev) => prev.filter((trip) => trip.id !== activeTrip.id));
    setActiveTripId(null);
    setTripDraft({ ...emptyTrip });
    setIsEditingTrip(false);
    setIsTripModalOpen(false);
  }

  // Bookmark or un-bookmark any trip (header button and Saved Trips cards)
  async function handleToggleBookmark(trip) {
    if (!trip?.id) {
      alert("Please create a trip first.");
      return;
    }

    try {
      const saved = await updateTrip(trip.id, { isBookmarked: !trip.isBookmarked });
      setTrips((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
    } catch (err) {
      alert(`Unable to update the bookmark: ${err.message}`);
    }
  }

  // Open a trip from Saved Trips and go back to My Trips
  function handleOpenTrip(tripId) {
    setActiveTripId(tripId);
    setActiveTab("trips");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleAddBookmark(bookmarkData) { // open form with bookmarked spot pre-filled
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

  // navbar tabs: My Trips (itinerary), Saved Trips (#11) and Budget (expenses)
  const tabs = [
    { id: "trips", label: "My Trips" },
    { id: "saved", label: "Saved Trips" },
    { id: "budget", label: "Budget" },
  ];

  return (
    <div className="app">
      <header className="navbar">
        <div className="logo">Trippin</div>
        <nav>
          {tabs.map((tab) => (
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
        </nav>
      </header>

      <main className="container">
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
      </main>

      <ItineraryForm // add itinerary form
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
