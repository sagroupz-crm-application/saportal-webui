export function customerDirectionsUrl(lat: unknown, lng: unknown): string {
  const latitude = typeof lat === "number" ? lat : Number(lat);
  const longitude = typeof lng === "number" ? lng : Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 || (latitude === 0 && longitude === 0)) return "";
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
}

export function formatLocationType(type: string): string {
  return ({ office: "Office", branch: "Branch", site: "Site", other: "Other" } as Record<string, string>)[type] ?? type;
}
