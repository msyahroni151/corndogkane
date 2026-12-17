import "server-only";

// One application instance; user-triggered lookups only, <=1 request/second.
// Override endpoint for a private or commercial Nominatim-compatible provider.
const cache = new Map<string, { address: string; expires: number }>();
let lastRequest = 0;
export async function attendanceAddress(latitude: number, longitude: number): Promise<string> {
  const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.address;
  // Never delay a clock-in behind a queue or exceed the provider rate limit.
  if (Date.now() - lastRequest < 1100) return "Alamat belum tersedia";
  lastRequest = Date.now();
  try {
    const url = new URL(process.env.ATTENDANCE_GEOCODING_URL || "https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("zoom", "18");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("accept-language", "id");
    const response = await fetch(url, { headers: { "User-Agent": "CorndogKaneAttendance/1.0 (https://corndogkane.onrender.com)", "Accept": "application/json" }, signal: AbortSignal.timeout(3500), cache: "no-store" });
    if (!response.ok) return "Alamat belum tersedia";
    const result = await response.json();
    const a = result.address || {};
    const road = a.road || a.pedestrian || a.residential || a.footway;
    const parts = [road ? [road, a.house_number].filter(Boolean).join(" ") : a.building || a.amenity, a.neighbourhood, a.suburb || a.village, a.city_district || a.district, a.city || a.town || a.county, a.state, a.postcode];
    const address = [...new Set(parts.filter((part): part is string => typeof part === "string" && !!part.trim()))].join(", ").slice(0, 600) || (typeof result.display_name === "string" ? result.display_name.slice(0, 600) : "Alamat belum tersedia");
    if (cache.size >= 500) cache.delete(cache.keys().next().value!);
    cache.set(key, { address, expires: Date.now() + 86400000 });
    return address;
  } catch { return "Alamat belum tersedia"; }
}
