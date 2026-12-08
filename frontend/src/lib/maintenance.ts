/**
 * Fired by the API client when the server can't be reached (no response,
 * or a 502/503/504 from the proxy) — typically while a new version is being
 * deployed. ServerUpdatingOverlay listens for it.
 */
export const API_UNREACHABLE_EVENT = "betteryou:api-unreachable";

export function signalApiUnreachable() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(API_UNREACHABLE_EVENT));
  }
}

/** True when the API answers its health check. */
export async function apiIsHealthy(): Promise<boolean> {
  try {
    const base = process.env.NEXT_PUBLIC_API_URL ?? "/api";
    const res = await fetch(`${base}/health?_t=${Date.now()}`, { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

export interface MaintenanceStatus {
  active: boolean;
  message: string;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string | null;
}

/** "10:00 PM" today, or "Tue 9 Dec, 10:00 PM" on another day. */
export function formatMaintenanceTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return time;
  const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  return `${day}, ${time}`;
}

/** "Tonight 10:00 PM – 10:15 PM"-style window, or null. */
export function maintenanceWindow(s: Pick<MaintenanceStatus, "startsAt" | "endsAt">): string | null {
  const from = formatMaintenanceTime(s.startsAt);
  const to = formatMaintenanceTime(s.endsAt);
  if (from && to) return `${from} – ${to}`;
  if (from) return `from ${from}`;
  if (to) return `until ${to}`;
  return null;
}
