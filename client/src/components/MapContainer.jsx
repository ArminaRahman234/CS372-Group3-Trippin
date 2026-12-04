import { useCallback, useEffect, useState, useMemo } from "react";
import { GoogleMap, useJsApiLoader, Marker, PolylineF } from "@react-google-maps/api";
import { MAPS_LOADER_OPTIONS } from "../services/mapsConfig";
import { useRoutePath } from "../hooks/useRoutePath";
import PlaceSearch from "./PlaceSearch";

const ROUTE_COLOR = "#6366f1";

// solid line that follows the roads
const roadLineOptions = {
  strokeColor: ROUTE_COLOR,
  strokeOpacity: 0.8,
  strokeWeight: 4,
};

// dashed straight line for a leg Google couldn't route (e.g. across an ocean)
const straightLineOptions = {
  strokeOpacity: 0,
  icons: [
    {
      icon: { path: "M 0,-1 0,1", strokeColor: ROUTE_COLOR, strokeOpacity: 0.8, scale: 3 },
      offset: "0",
      repeat: "15px",
    },
  ],
};

const containerStyle = {
  width: "100%",
  height: "400px",
  borderRadius: "15px",
};

const defaultCenter = { // default map view Chicago
  lat: 41.8781,
  lng: -87.6298,
};

export function MapContainer({onAddBookmark, activeTrip, itineraryItems = []}) {
  const [map, setMap] = useState(null);

  const { isLoaded, loadError } = useJsApiLoader(MAPS_LOADER_OPTIONS); // load map

  const onLoad = useCallback((mapInstance) => {
    setMap(mapInstance);
  }, []);

  const onUnmount = useCallback(() => {
    setMap(null);
  }, []);

  const [routeMode, setRouteMode] = useState("all");
  const [selectedDay, setSelectedDay] = useState("all");

    const availableDays = useMemo( // available days to filter map
    () => Array.from(new Set(itineraryItems.map((item) => item.rawDate).filter(Boolean))).sort(),
    [itineraryItems]
  );

  
  const points = useMemo(() => {
    const pts = [];

    if (routeMode === "all" && activeTrip?.startLat && activeTrip?.startLng) { 
      pts.push({
        lat: Number(activeTrip.startLat),
        lng: Number(activeTrip.startLng),
        title: `Start: ${activeTrip.startLocation || "Start Point"}`,
      });
    }

    itineraryItems.forEach((item) => { 
      if (item.lat && item.lng && (selectedDay === "all" || item.rawDate === selectedDay)) {
        pts.push({
          lat: Number(item.lat),
          lng: Number(item.lng),
          title: item.title || item.location,
        });
      }
    });

    if (routeMode === "all" && activeTrip?.destLat && activeTrip?.destLng) { 
      pts.push({
        lat: Number(activeTrip.destLat),
        lng: Number(activeTrip.destLng),
        title: `Destination: ${activeTrip.destination || "End Point"}`,
      });
    }

    return pts;
  }, [activeTrip, itineraryItems, routeMode, selectedDay]);

    useEffect(() => {
    if (!map || points.length === 0 || !window.google) return;

    if (points.length === 1) {
      map.setCenter(points[0]);
      map.setZoom(12);
      return;
    }

    const bounds = new window.google.maps.LatLngBounds();
    points.forEach((pt) => bounds.extend({ lat: pt.lat, lng: pt.lng }));
    map.fitBounds(bounds);
  }, [map, points]);

  // real driving route between the points, in the same order as the pins
  const routeSegments = useRoutePath(points, isLoaded);

  if (loadError) {
    return <div style={{ padding: "20px", color: "#ef4444" }}>Error loading Google Maps.</div>;
  }

  if (!isLoaded) {
    return <div style={{ padding: "20px", color: "#64748b" }}>Loading Map...</div>;
  }

  return (
    <div className="map-wrapper" style={{ marginBottom: "30px" }}>
        {/* render spot search and bookmark (not on a read-only shared link, which has nowhere to save it) */}
        {onAddBookmark && <PlaceSearch onAddBookmark={onAddBookmark} />}
      
        {/*route filters*/}
        <div style={{ display: "flex", gap: "10px", marginBottom: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <button
            type="button"
            onClick={() => setRouteMode("all")}
            
            style={{
                padding: "6px 12px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: routeMode === "all" ? "#6366f1" : "#e2e8f0",
                color: routeMode === "all" ? "#fff" : "#334155",
                fontWeight: "bold",
                cursor: "pointer",
            }}
            >
            Full Trip Route
            </button>

            <button
            type="button"
            onClick={() => setRouteMode("itinerary")}
            
            style={{
                padding: "6px 12px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: routeMode === "itinerary" ? "#6366f1" : "#e2e8f0",
                color: routeMode === "itinerary" ? "#fff" : "#334155",
                fontWeight: "bold",
                cursor: "pointer",
            }}
            >
            Itinerary Spots Only
            </button>
            
            <select
            value={selectedDay}
            onChange={(e) => setSelectedDay(e.target.value)}
            
            style={{
                padding: "6px 12px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                backgroundColor: "#fff",
                color: "#334155",
                fontWeight: "bold",
                cursor: "pointer",
            }}
            >

            <option value="all">All Days</option>
            
            {availableDays.map((day) => (
                <option key={day} value={day}>
                    {day}
                </option>
            ))}
            </select>
        </div>

        {/*render map*/}
        <GoogleMap
            mapContainerStyle={containerStyle}
            center={defaultCenter}
            zoom={12}
            onLoad={onLoad}
            onUnmount={onUnmount}
        >
        
        {/*render pins*/}
        {points.map((pt, idx) => (
          <Marker key={idx} position={{ lat: pt.lat, lng: pt.lng }} title={pt.title} />
        ))}

        {/*draw route lines (appear once Google returns the route)*/}
        {routeSegments?.map((segment, idx) => (
          <PolylineF
            key={idx}
            path={segment.path}
            options={segment.onRoad ? roadLineOptions : straightLineOptions}
          />
        ))}
      </GoogleMap>
    </div>
  );
}

export default MapContainer;