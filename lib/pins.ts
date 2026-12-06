"use client";

// Favorites (starred screens) and recent pages — local to the browser,
// synced across tabs via a custom event.

const FAVORITES_KEY = "sap_favorites";
const RECENTS_KEY = "sap_recent";
export const PINS_EVENT = "sap-pins-changed";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(PINS_EVENT));
}

export function getFavorites(): string[] {
  if (typeof window === "undefined") return [];
  return read<string[]>(FAVORITES_KEY, []);
}

export function isFavorite(menuKey: string): boolean {
  return getFavorites().includes(menuKey);
}

export function toggleFavorite(menuKey: string): string[] {
  const current = getFavorites();
  const next = current.includes(menuKey) ? current.filter((k) => k !== menuKey) : [...current, menuKey];
  write(FAVORITES_KEY, next);
  return next;
}

export type RecentPage = { href: string; label: string; at: number };

export function getRecents(): RecentPage[] {
  if (typeof window === "undefined") return [];
  return read<RecentPage[]>(RECENTS_KEY, []);
}

const MAX_RECENTS = 8;

export function pushRecent(href: string, label: string) {
  const rest = getRecents().filter((r) => r.href !== href);
  write(RECENTS_KEY, [{ href, label, at: Date.now() }, ...rest].slice(0, MAX_RECENTS));
}
