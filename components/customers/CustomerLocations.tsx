"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Building2, MapPin, Navigation, Pencil, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { customerDirectionsUrl, formatLocationType } from "@/lib/customer-locations";
import Drawer from "@/components/Drawer";
import LocationPicker, { emptyLocation, type LocationValue } from "@/components/LocationPicker";

export type CustomerLocation = {
  id: string;
  customer_org_id: string;
  name: string;
  location_type: "office" | "branch" | "site" | "other";
  address: string;
  lat: number;
  lng: number;
  geofence_radius_m: number;
  contact_person: string | null;
  contact_phone: string | null;
  is_primary: boolean;
  is_active: boolean;
};

type LocationForm = {
  name: string;
  location_type: CustomerLocation["location_type"];
  contact_person: string;
  contact_phone: string;
  is_primary: boolean;
  is_active: boolean;
  point: LocationValue;
};

function blankForm(first: boolean): LocationForm {
  return {
    name: "", location_type: "office", contact_person: "", contact_phone: "",
    is_primary: first, is_active: true, point: { ...emptyLocation },
  };
}

function editForm(location: CustomerLocation): LocationForm {
  return {
    name: location.name, location_type: location.location_type,
    contact_person: location.contact_person ?? "", contact_phone: location.contact_phone ?? "",
    is_primary: location.is_primary, is_active: location.is_active,
    point: {
      address: location.address, lat: String(location.lat), lng: String(location.lng),
      radius: String(location.geofence_radius_m),
    },
  };
}

export default function CustomerLocations({ open, customer, canEdit, onClose }: {
  open: boolean;
  customer: { id: string; name: string } | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const [locations, setLocations] = useState<CustomerLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<CustomerLocation | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<LocationForm>(blankForm(true));

  const load = useCallback(async () => {
    if (!customer) return;
    setLoading(true);
    setError(null);
    try {
      const response = await api<{ data: CustomerLocation[] }>(`/api/v1/organizations/${customer.id}/locations`);
      setLocations(response.data ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load customer locations");
    } finally {
      setLoading(false);
    }
  }, [customer]);

  useEffect(() => {
    if (!open || !customer) return;
    setFormOpen(false);
    setEditing(null);
    setNotice(null);
    void load();
  }, [open, customer, load]);

  function openCreate() {
    setEditing(null);
    setForm(blankForm(locations.length === 0));
    setError(null);
    setNotice(null);
    setFormOpen(true);
  }

  function openEdit(location: CustomerLocation) {
    setEditing(location);
    setForm(editForm(location));
    setError(null);
    setNotice(null);
    setFormOpen(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!customer) return;
    const lat = Number(form.point.lat);
    const lng = Number(form.point.lng);
    const radius = Number(form.point.radius);
    if (!form.name.trim()) { setError("Enter a location name."); return; }
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) {
      setError("Set a valid destination using address lookup, the map or latitude/longitude."); return;
    }
    if (!Number.isFinite(radius) || radius < 10 || radius > 100000) {
      setError("Arrival radius must be between 10 and 100,000 metres."); return;
    }
    setBusy(true); setError(null);
    const payload = {
      name: form.name.trim(), location_type: form.location_type, address: form.point.address.trim(),
      lat, lng, geofence_radius_m: radius, contact_person: form.contact_person.trim(),
      contact_phone: form.contact_phone.trim(), is_primary: form.is_primary, is_active: form.is_active,
    };
    try {
      await api(editing ? `/api/v1/customer-locations/${editing.id}` : `/api/v1/organizations/${customer.id}/locations`, {
        method: editing ? "PATCH" : "POST", body: JSON.stringify(payload),
      });
      setFormOpen(false);
      setEditing(null);
      setNotice(editing ? "Location updated. Existing visit history is unchanged." : "Customer location added.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save customer location");
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(location: CustomerLocation) {
    setBusy(true); setError(null); setNotice(null);
    try {
      await api(`/api/v1/customer-locations/${location.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          is_active: !location.is_active,
          ...(location.is_active && location.is_primary ? { is_primary: false } : {}),
        }),
      });
      setNotice(location.is_active ? "Location deactivated. Visit history remains available." : "Location reactivated for new visits.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change location status");
    } finally {
      setBusy(false);
    }
  }

  const title = formOpen
    ? `${editing ? "Edit" : "Add"} location — ${customer?.name ?? "Customer"}`
    : `Locations — ${customer?.name ?? "Customer"}`;

  return (
    <Drawer open={open} title={title} onClose={onClose} className="customer-locations-drawer">
      {error ? <p className="error" role="alert">{error}</p> : null}
      {notice ? <p className="alert" role="status">{notice}</p> : null}
      {formOpen ? (
        <form onSubmit={save}>
          <div className="customer-location-form-head">
            <button type="button" className="ghost small" onClick={() => { setFormOpen(false); setError(null); }}><ArrowLeft size={14} /> All locations</button>
            <p>Set the exact map point once. Assigned users can select it and navigate from the mobile app.</p>
          </div>
          <div className="field-row">
            <div className="field">
              <label>Location name</label>
              <input autoFocus required maxLength={200} placeholder="e.g. Chennai plant" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </div>
            <div className="field">
              <label>Location type</label>
              <select value={form.location_type} onChange={(event) => setForm({ ...form, location_type: event.target.value as LocationForm["location_type"] })}>
                <option value="office">Office</option><option value="branch">Branch</option>
                <option value="site">Site</option><option value="other">Other</option>
              </select>
            </div>
          </div>
          <LocationPicker value={form.point} onChange={(point) => setForm({ ...form, point })} />
          <div className="field-row">
            <div className="field"><label>Contact person</label><input maxLength={200} value={form.contact_person} onChange={(event) => setForm({ ...form, contact_person: event.target.value })} /></div>
            <div className="field"><label>Contact phone</label><input maxLength={50} value={form.contact_phone} onChange={(event) => setForm({ ...form, contact_phone: event.target.value })} /></div>
          </div>
          <div className="customer-location-check">
            <input id="customer-location-primary" type="checkbox" checked={form.is_primary} disabled={!form.is_active} onChange={(event) => setForm({ ...form, is_primary: event.target.checked })} />
            <div><label htmlFor="customer-location-primary">Primary destination</label><p>Show this location first when users select a customer. Only one location can be primary.</p></div>
          </div>
          <div className="customer-location-check">
            <input id="customer-location-active" type="checkbox" checked={form.is_active} onChange={(event) => setForm({ ...form, is_active: event.target.checked, is_primary: event.target.checked ? form.is_primary : false })} />
            <div><label htmlFor="customer-location-active">Active for new visits</label><p>Deactivation is a soft delete. Existing visits retain this destination and its original coordinates.</p></div>
          </div>
          <div className="drawer-actions">
            <button type="button" className="ghost" onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save location" : "Add location"}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="customer-location-intro">
            <div><strong>{locations.filter((location) => location.is_active).length} active</strong><p>Add every office, branch and site. Select the destination when starting a field visit.</p></div>
            {canEdit ? <button onClick={openCreate}><Plus size={16} /> Add location</button> : null}
          </div>
          {loading ? <p className="muted">Loading customer locations…</p> : !locations.length ? (
            <div className="customer-location-empty">
              <MapPin size={30} color="var(--brand)" />
              <h3>No mapped destinations yet</h3>
              <p>Add an office, branch or site with an exact map coordinate to enable mobile navigation and live distance tracking.</p>
              {canEdit ? <button onClick={openCreate}><Plus size={16} /> Add first location</button> : null}
            </div>
          ) : (
            <div className="customer-location-list">
              {locations.map((location) => {
                const directions = customerDirectionsUrl(location.lat, location.lng);
                return (
                  <article className={`customer-location-card${location.is_active ? "" : " is-inactive"}`} key={location.id}>
                    <div className="customer-location-card-head">
                      <div className="customer-location-title">
                        <span className="customer-location-icon"><Building2 size={18} /></span>
                        <div><h3>{location.name}</h3><p>{formatLocationType(location.location_type)}</p></div>
                      </div>
                      <div className="customer-location-badges">
                        {location.is_primary ? <span className="badge blue">Primary</span> : null}
                        <span className={`badge ${location.is_active ? "green" : "gray"}`}>{location.is_active ? "Active" : "Inactive"}</span>
                      </div>
                    </div>
                    <div className="customer-location-address">{location.address || "Address not provided"}</div>
                    <div className="customer-location-meta">
                      <span>{location.lat.toFixed(6)}, {location.lng.toFixed(6)}</span>
                      <span>Arrival radius {location.geofence_radius_m} m</span>
                      {location.contact_person ? <span>{location.contact_person}{location.contact_phone ? ` · ${location.contact_phone}` : ""}</span> : null}
                    </div>
                    <div className="customer-location-actions">
                      <a className="button ghost" href={directions} target="_blank" rel="noreferrer"><Navigation size={14} /> Directions</a>
                      {canEdit ? <button type="button" className="ghost" onClick={() => openEdit(location)}><Pencil size={14} /> Edit</button> : null}
                      {canEdit ? <button type="button" className="ghost" disabled={busy} onClick={() => toggleActive(location)}>{location.is_active ? "Deactivate" : "Reactivate"}</button> : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </Drawer>
  );
}
