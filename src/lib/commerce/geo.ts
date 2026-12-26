export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;

/** City centres used when a user profile has no exact coordinates. */
export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
};

export function normalizeCity(input?: string | null): string {
  const key = (input ?? '').trim().toLowerCase();
  if (CITY_CENTERS[key]) return key.charAt(0).toUpperCase() + key.slice(1);
  if (key === 'bangalore') return 'Bengaluru';
  if (key === 'new delhi') return 'Delhi';
  return 'Bengaluru';
}

export function cityCoords(city?: string | null): { lat: number; lng: number } {
  const c = normalizeCity(city).toLowerCase();
  return CITY_CENTERS[c] ?? CITY_CENTERS.bengaluru;
}

/** Great-circle distance in km. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Average two-wheeler speed in Indian city traffic, km/h. */
const RIDER_SPEED_KMH = 20;
/** Fixed handoff minutes added to every delivery. */
const HANDOFF_MINUTES = 4;

/** Travel time from a restaurant to the user's address, in minutes. */
export function travelMinutes(
  restaurant: { lat: number; lng: number },
  user: { lat: number; lng: number },
): number {
  const km = haversineKm(restaurant.lat, restaurant.lng, user.lat, user.lng);
  return Math.max(5, Math.round((km / RIDER_SPEED_KMH) * 60 + HANDOFF_MINUTES));
}

/** Delivery ETA = prep time + travel time. */
export function etaMinutes(
  prepMinutes: number,
  restaurant: { lat: number; lng: number },
  user: { lat: number; lng: number },
): number {
  return prepMinutes + travelMinutes(restaurant, user);
}

/** Flat delivery fee in rupees. */
export const DELIVERY_FEE = 25;

/** Carts at or above this total need a second, explicit confirmation. */
export const HIGH_VALUE_THRESHOLD = 2000;

/** Confirmation ids expire after this many minutes. */
export const CONFIRMATION_TTL_MINUTES = 10;
