"use client";

// MapInner — react-leaflet map (loaded client-only via dynamic import).
// Click anywhere on the map to set the office location; the red circle
// shows the geofence radius employees must be inside to check in.

import { MapContainer, TileLayer, CircleMarker, Circle, useMapEvents, useMap } from "react-leaflet";
import { useEffect } from "react";

export type LatLng = { lat: number; lng: number };

function ClickHandler({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({
    click(e) {
      onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

// Recenter the map whenever the picked location changes externally
// (e.g. via address lookup or manual lat/lng entry).
function Recenter({ center }: { center: LatLng }) {
  const map = useMap();
  useEffect(() => {
    map.setView([center.lat, center.lng], Math.max(map.getZoom(), 14));
  }, [center.lat, center.lng, map]);
  return null;
}

export default function MapInner({
  lat,
  lng,
  radius,
  onPick,
}: {
  lat: number;
  lng: number;
  radius: number;
  onPick: (p: LatLng) => void;
}) {
  const hasPoint = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
  const center: [number, number] = hasPoint ? [lat, lng] : [20.5937, 78.9629]; // India overview

  return (
    <MapContainer
      center={center}
      zoom={hasPoint ? 15 : 5}
      style={{ height: 300, width: "100%", borderRadius: 10 }}
      scrollWheelZoom
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ClickHandler onPick={onPick} />
      {hasPoint && <Recenter center={{ lat, lng }} />}
      {hasPoint && (
        <>
          <CircleMarker
            center={[lat, lng]}
            radius={8}
            pathOptions={{ color: "#fff", weight: 2, fillColor: "#dc1e2e", fillOpacity: 1 }}
          />
          {radius > 0 && (
            <Circle
              center={[lat, lng]}
              radius={radius}
              pathOptions={{ color: "#dc1e2e", weight: 1.5, fillColor: "#dc1e2e", fillOpacity: 0.08, dashArray: "4 4" }}
            />
          )}
        </>
      )}
    </MapContainer>
  );
}
