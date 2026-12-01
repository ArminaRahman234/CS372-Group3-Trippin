# Demo script

About 7 minutes: 2 for slides, 4 for the live app, 1 for questions to start. Rehearse once with a timer, and decide who speaks for each part.

## Before presenting

- [ ] Open the deployed app once a few minutes early (a free server can take a minute to wake). If it is not deployed, start the server and client as described in the [README](../README.md#️-local-setup).
- [ ] Check the map loads and a location field suggests places.
- [ ] Remove leftover test trips. Keep one filled-in trip ("Chicago Weekend") as a backup.
- [ ] Open [the slides](slides.html), the app, and a private browser window for the share link.
- [ ] Set the browser zoom so the back row can read it.
- [ ] Have the screenshots in `docs/screenshots/` ready in case the network fails.

## Slides (2 min)

Cover the problem, what Trippin does, and how it is built (slides 1–4). Then switch to the app.

## Live demo (4 min)

Use dates in the future so no "date is in the past" warning appears. The table assumes 12–14 March 2027.

| Step | Do | Say |
| --- | --- | --- |
| 1. Create a trip | **+ Create Trip**: "Chicago Spring", Milwaukee to Chicago, 12–14 March 2027, budget 500. Pick both places from the suggestions | Suggestions give us coordinates, so the map can use them |
| 2. Add an item | **+ Add Item**: "Millennium Park", type Park, location picked from the suggestions, 13 March, 10:00 | Items are checked against the trip dates |
| 3. Bookmark a place | Search "Navy Pier", **+ Bookmark Place**, set 13 March, 13:00, save | A search result becomes an itinerary item |
| 4. Map | Point to the pins, route line and travel time; switch to **Itinerary Spots Only** and pick a day | Travel time is between back-to-back stops |
| 5. Edit | Change the Navy Pier time to 09:00 | The list re-sorts by time |
| 6. Budget | **Budget** tab → **+ Log Expense**: "Boat tour", 78, Activities, 13 March, tick **Also add this to my itinerary** | Totals, remaining budget and categories update together |
| 7. Saved trips | **Saved Trips** tab, bookmark the trip, filter **Bookmarked** | Quick access to favourite trips |
| 8. Share | **My Trips** → **Share Trip**, paste the link in the private window | View-only: no editing controls and no budget |
| 9. Persistence | Reload the page | Everything is stored in PostgreSQL |

## Wrap up (1 min)

Show slides 5–7: testing and teamwork, limitations and next steps, questions.

## Likely questions

| Question | Short answer |
| --- | --- |
| Can two people have separate accounts? | Not yet. The database has a user table, but there is no login |
| Why can a shared link not edit? | The shared endpoint never sends the trip id, which editing needs |
| How do you test the map? | Component tests replace the Google components with stand-ins |
| What happens if saving fails? | The form stays open with what was typed, and an error appears |
| Where are the API keys? | In environment variables. The Maps key is visible in the browser, so it is restricted by website address |

## If something breaks

- **Map shows an error:** carry on; trips, itinerary and budget still work.
- **Trips do not load:** check the API's `/api/health/db`, then fall back to the screenshots.
