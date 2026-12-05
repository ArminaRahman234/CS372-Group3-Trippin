import { useEffect, useState } from "react";

// Routes API allows an origin, a destination and up to 25 stops in between
const MAX_POINTS_PER_REQUEST = 27;

// the routes library gives back LatLngAltitude objects; <Polyline> wants plain { lat, lng }
function toLatLng(p) {
  return {
    lat: typeof p.lat === "function" ? p.lat() : Number(p.lat),
    lng: typeof p.lng === "function" ? p.lng() : Number(p.lng),
  };
}

// asks Google for the road path through pts (in order); throws if there's no route
async function fetchRoadPath(Route, pts, travelMode) {
  const { routes } = await Route.computeRoutes({
    origin: pts[0],
    destination: pts[pts.length - 1],
    intermediates: pts.slice(1, -1).map((location) => ({ location })),
    travelMode,
    fields: ["path", "legs"],
  });

  const path = routes?.[0]?.path;
  if (!path?.length) throw new Error("No route found");
  return path.map(toLatLng);
}

// split into overlapping chunks that each fit in one request
// e.g. 30 points -> [0..26], [26..29] so the pieces join up
function chunkPoints(pts) {
  const chunks = [];
  for (let start = 0; start < pts.length - 1; start += MAX_POINTS_PER_REQUEST - 1) {
    chunks.push(pts.slice(start, start + MAX_POINTS_PER_REQUEST));
  }
  return chunks;
}

// Turns a list of map points into the actual road route between them.
// Returns null while loading, otherwise an array of segments:
//   [{ path: [{ lat, lng }, ...], onRoad: true }, ...]
// onRoad is false for a leg Google couldn't route (e.g. across an ocean);
// that leg is a straight line so the map still connects every stop.
export function useRoutePath(points, isLoaded, travelMode = "DRIVING") {
  const [segments, setSegments] = useState(null);

  // only re-fetch when the coordinates or their order actually change
  const pointsKey = points.map((p) => `${p.lat},${p.lng}`).join("|");

  useEffect(() => {
    const pts = points.map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) }));

    if (!isLoaded || pts.length < 2) {
      setSegments(null);
      return;
    }

    let cancelled = false; // ignore results if the points changed while we were waiting
    setSegments(null);

    async function loadRoute() {
      let Route;
      try {
        ({ Route } = await window.google.maps.importLibrary("routes"));
      } catch (error) {
        console.error("Could not load the routes library:", error);
        if (!cancelled) setSegments([{ path: pts, onRoad: false }]);
        return;
      }

      const chunkResults = await Promise.all(
        chunkPoints(pts).map(async (chunk) => {
          try {
            return [{ path: await fetchRoadPath(Route, chunk, travelMode), onRoad: true }];
          } catch {
            // the whole chunk failed, so try each leg on its own
            // and only draw a straight line for the legs that really have no road
            return Promise.all(
              chunk.slice(1).map(async (to, i) => {
                const from = chunk[i];
                try {
                  return { path: await fetchRoadPath(Route, [from, to], travelMode), onRoad: true };
                } catch (error) {
                  console.error("Could not get a road route for one leg:", error);
                  return { path: [from, to], onRoad: false };
                }
              })
            );
          }
        })
      );

      if (!cancelled) setSegments(chunkResults.flat());
    }

    loadRoute();

    return () => {
      cancelled = true;
    };
  }, [isLoaded, pointsKey, travelMode]); // eslint-disable-line react-hooks/exhaustive-deps

  return segments;
}

export default useRoutePath;
