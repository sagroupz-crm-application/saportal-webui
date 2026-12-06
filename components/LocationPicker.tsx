"use client";

// LocationPicker — address → geocode (OpenStreetMap Nominatim), manual
// lat/lng entry, and an interactive map (click to pin the office).
// Value flows up through onChange so the parent can persist it into
// organization settings (address, office_lat, office_lng, geofence_radius_m).

import dynamic from "next/dynamic";
import { useState } from "react";
import "leaflet/dist/leaflet.css";

const MapInner = dynamic(() => import("./MapInner"), {
  ssr: false,
  loading: () => (
    <div style={{ height: 300, borderRadius: 10, background: "#e2e8f0", display: "grid", placeItems: "center" }}>
      <span className="muted">Loading map…</span>
    </div>
  ),
});

export type LocationValue = {
  address: string;
  lat: string;
  lng: string;
  radius: string;
};

export const emptyLocation: LocationValue = { address: "", lat: "", lng: "", radius: "200" };

export default function LocationPicker({
  value,
  onChange,
}: {
  value: LocationValue;
  onChange: (v: LocationValue) => void;
}) {
  const [searching, setSearching] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const lat = parseFloat(value.lat);
  const lng = parseFloat(value.lng);
  const radius = parseFloat(value.radius);

  async function geocode(q: string) {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
    );
    const hits = (await res.json()) as { lat: string; lon: string; display_name: string }[];
    return hits.length > 0 ? hits[0] : null;
  }

  // Nominatim rarely matches door/plot numbers ("P.B 979, …"), so retry with
  // progressively shorter forms of the address — drop the leading segment
  // (house number, building name) until something matches.
  async function locate() {
    const raw = value.address.trim();
    if (!raw) return;
    setSearching(true);
    setGeoError(null);
    try {
      const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
      let hit: { lat: string; lon: string; display_name: string } | null = null;
      for (let i = 0; i < parts.length && !hit; i++) {
        hit = await geocode(parts.slice(i).join(", "));
      }
      if (!hit) {
        setGeoError("Address not found — refine it or click the map to set the location manually.");
        return;
      }
      onChange({ ...value, lat: Number(hit.lat).toFixed(6), lng: Number(hit.lon).toFixed(6) });
    } catch {
      setGeoError("Address lookup failed — check internet, or click the map to set the location manually.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <>
      <div className="field">
        <label>Address</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            style={{ flex: 1 }}
            placeholder="Street, city, state — e.g. Guindy, Chennai"
            value={value.address}
            onChange={(e) => onChange({ ...value, address: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), locate())}
          />
          <button type="button" className="ghost" disabled={searching || !value.address.trim()} onClick={locate}>
            {searching ? "Locating…" : "Locate"}
          </button>
        </div>
        {geoError && <span className="error">{geoError}</span>}
      </div>

      <div className="field-row">
        <div className="field">
          <label>Latitude</label>
          <input type="number" step="any" placeholder="13.0827" value={value.lat}
            onChange={(e) => onChange({ ...value, lat: e.target.value })} />
        </div>
        <div className="field">
          <label>Longitude</label>
          <input type="number" step="any" placeholder="80.2707" value={value.lng}
            onChange={(e) => onChange({ ...value, lng: e.target.value })} />
        </div>
        <div className="field">
          <label>Geofence radius (m)</label>
          <input type="number" min="10" placeholder="200" value={value.radius}
            onChange={(e) => onChange({ ...value, radius: e.target.value })} />
        </div>
      </div>

      <div className="field">
        <label>Map — click to pin the exact location</label>
        <MapInner
          lat={lat}
          lng={lng}
          radius={Number.isFinite(radius) ? radius : 0}
          onPick={(p) => onChange({ ...value, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) })}
        />
        <span className="muted">
          The dashed circle is the arrival/check-in boundary. Use “Locate” to jump to the address,
          then fine-tune by clicking the map or typing coordinates.
        </span>
      </div>
    </>
  );
}

// toSettings packs the picker value into organization settings.
export function toSettings(v: LocationValue, base: Record<string, unknown> = {}): Record<string, unknown> {
  const s: Record<string, unknown> = { ...base };
  if (v.address.trim()) s.address = v.address.trim();
  const lat = parseFloat(v.lat);
  const lng = parseFloat(v.lng);
  const radius = parseFloat(v.radius);
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    s.office_lat = lat;
    s.office_lng = lng;
    if (Number.isFinite(radius) && radius > 0) s.geofence_radius_m = radius;
  }
  return s;
}

// fromSettings reads organization settings back into picker value.
export function fromSettings(s: Record<string, unknown> | undefined): LocationValue {
  return {
    address: typeof s?.address === "string" ? s.address : "",
    lat: s?.office_lat != null ? String(s.office_lat) : "",
    lng: s?.office_lng != null ? String(s.office_lng) : "",
    radius: s?.geofence_radius_m != null ? String(s.geofence_radius_m) : "200",
  };
}
