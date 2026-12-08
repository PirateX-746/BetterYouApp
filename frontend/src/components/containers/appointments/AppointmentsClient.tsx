"use client";

import { Page, PageHeader } from "@/components/common/PageLayout";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid/index.js";
import dayGridPlugin from "@fullcalendar/daygrid/index.js";
import interactionPlugin from "@fullcalendar/interaction/index.js";
import type {
  DateSpanApi,
  EventClickArg,
  EventContentArg,
  EventDropArg,
} from "@fullcalendar/core";
import type { DateClickArg, EventResizeDoneArg } from "@fullcalendar/interaction";
import { CheckCircle2, Loader2 } from "lucide-react";
import { acquireSocket, releaseSocket } from "@/lib/useAppSocket";
import { toast } from "sonner";
import { api, appointmentTypesApi, type AppointmentType } from "@/lib/api";
import { CalendarEvent } from "@/types/appointment";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import AddAppointmentDialog from "./AddAppointmentDialog";
import { OPEN_APPOINTMENT_EVENT, clearPendingAppointment, pendingAppointment } from "@/lib/deepLinks";
import ManageAvailabilityDialog from "./ManageAvailabilityDialog";

/* ─── Types ─── */

export interface DaySchedule {
  isOpen: boolean;
  openTime: string;  // "HH:mm"
  closeTime: string; // "HH:mm"
}
export type PracticeHours = Record<string, DaySchedule>;

const DAY_KEYS = [
  "sunday", "monday", "tuesday", "wednesday",
  "thursday", "friday", "saturday",
] as const;

const DEFAULT_HOURS: PracticeHours = {
  monday:    { isOpen: true,  openTime: "09:00", closeTime: "17:00" },
  tuesday:   { isOpen: true,  openTime: "09:00", closeTime: "17:00" },
  wednesday: { isOpen: true,  openTime: "09:00", closeTime: "17:00" },
  thursday:  { isOpen: true,  openTime: "09:00", closeTime: "17:00" },
  friday:    { isOpen: true,  openTime: "09:00", closeTime: "17:00" },
  saturday:  { isOpen: false, openTime: "09:00", closeTime: "17:00" },
  sunday:    { isOpen: false, openTime: "09:00", closeTime: "17:00" },
};

/* ─── Helpers ─── */

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Returns the schedule for a given JS Date, or null if closed */
function scheduleForDate(date: Date, hours: PracticeHours): DaySchedule | null {
  const key = DAY_KEYS[date.getDay()];
  const s = hours[key] ?? DEFAULT_HOURS[key];
  return s.isOpen ? s : null;
}

/** True if the [start, end) span fits inside the day's open window */
function withinPracticeHours(start: Date, end: Date, hours: PracticeHours): boolean {
  const schedule = scheduleForDate(start, hours);
  if (!schedule) return false;
  const openMin  = toMinutes(schedule.openTime);
  const closeMin = toMinutes(schedule.closeTime);
  const startMin = start.getHours() * 60 + start.getMinutes();
  const endMin   = end.getHours()   * 60 + end.getMinutes();
  return startMin >= openMin && endMin <= closeMin;
}

/** "17:00" → "5:00 PM" */
function fmt12(hhmm: string): string {
  const [hStr, mStr = "00"] = hhmm.split(":");
  const h = parseInt(hStr, 10);
  return `${h % 12 || 12}:${mStr} ${h >= 12 ? "PM" : "AM"}`;
}

/** Why a start time can't be booked under the practice hours, or null if it can. */
function closedReason(start: Date, end: Date, hours: PracticeHours): string | null {
  if (withinPracticeHours(start, end, hours)) return null;
  const key = DAY_KEYS[start.getDay()];
  const s = hours[key] ?? DEFAULT_HOURS[key];
  const day = key.charAt(0).toUpperCase() + key.slice(1);
  if (!s.isOpen) return `The practice is closed on ${day}`;
  return `Outside practice hours — ${day} ${fmt12(s.openTime)} to ${fmt12(s.closeTime)}`;
}

/* ─── FullCalendar derived props ─── */

/** Build the businessHours array FullCalendar understands */
function toBusinessHours(hours: PracticeHours) {
  return DAY_KEYS.map((key, idx) => {
    const s = hours[key] ?? DEFAULT_HOURS[key];
    if (!s.isOpen) return null;
    return { daysOfWeek: [idx], startTime: s.openTime, endTime: s.closeTime };
  }).filter(Boolean);
}

/** Earliest open time across all open days, used for slotMinTime */
function earliestOpen(hours: PracticeHours): string {
  const times = DAY_KEYS.map((k) => hours[k] ?? DEFAULT_HOURS[k])
    .filter((s) => s.isOpen)
    .map((s) => s.openTime);
  if (!times.length) return "08:00:00";
  const min = times.reduce((a, b) => (a < b ? a : b));
  return `${min}:00`;
}

/** Latest close time across all open days, used for slotMaxTime */
function latestClose(hours: PracticeHours): string {
  const times = DAY_KEYS.map((k) => hours[k] ?? DEFAULT_HOURS[k])
    .filter((s) => s.isOpen)
    .map((s) => s.closeTime);
  if (!times.length) return "18:00:00";
  const max = times.reduce((a, b) => (a > b ? a : b));
  return `${max}:00`;
}

/** "HH:MM:SS" for a number of minutes since midnight (clamped to 0–24h). */
function minutesToTime(mins: number): string {
  const m = Math.max(0, Math.min(24 * 60, mins));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;
}

/**
 * The calendar's visible hours: the practice's open hours, widened to the
 * whole hour around any appointment that falls outside them. Without this,
 * an appointment booked early/late (or before the hours were changed) is
 * still on the books but drawn off-screen, so it looks like it vanished.
 */
function visibleRange(
  events: { start: string; end: string }[],
  openMin: string,
  closeMax: string,
): { min: string; max: string } {
  const toMins = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  let lo = toMins(openMin);
  let hi = toMins(closeMax);
  for (const e of events) {
    const s = new Date(e.start);
    const en = new Date(e.end || e.start);
    if (Number.isNaN(s.getTime())) continue;
    const startMins = s.getHours() * 60 + s.getMinutes();
    // Ends on a later day (or at midnight) → run to the end of the day.
    const endMins =
      Number.isNaN(en.getTime()) || en.toDateString() !== s.toDateString()
        ? 24 * 60
        : en.getHours() * 60 + en.getMinutes();
    lo = Math.min(lo, Math.floor(startMins / 60) * 60);
    hi = Math.max(hi, Math.ceil(endMins / 60) * 60);
  }
  return { min: minutesToTime(lo), max: minutesToTime(hi) };
}

/* ─── Other constants ─── */

const STATUS_COLORS: Record<string, string> = {
  confirmed:   "#22c55e",
  completed:   "#3b82f6",
  cancelled:   "#ef4444",
  checked_in:  "#14b8a6",
  in_progress: "#f59e0b",
  no_show:     "#6b7280",
  pending:     "#f59e0b",
};

function getStatusColor(status?: string): string {
  return STATUS_COLORS[status ?? ""] ?? STATUS_COLORS.pending;
}

const SHOW_CLOSED_KEY = "calShowCancelled";

/** Cancelled / no-show: the slot is free again. (Completed still happened, so it stays.) */
function isFreedStatus(status?: string) {
  return status === "cancelled" || status === "no_show";
}

/** Completed/cancelled/no-show appointments are closed out and can no longer be rescheduled. */
function isClosedOutStatus(status?: string): boolean {
  return status === "completed" || status === "cancelled" || status === "no_show";
}

/** Shallow value equality, treating dates/ISO strings for the same instant as equal. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === "string" && typeof b === "string") {
    const ta = Date.parse(a), tb = Date.parse(b);
    return !Number.isNaN(ta) && ta === tb && /\d{4}-\d{2}-\d{2}T/.test(a);
  }
  return (a ?? null) === (b ?? null);
}

/** Shown on the event card; "scheduled" is the default and needs no label. */
const STATUS_LABEL: Record<string, string> = {
  confirmed:   "Confirmed",
  checked_in:  "Checked in",
  in_progress: "In session",
  completed:   "Completed",
  cancelled:   "Cancelled",
  no_show:     "No-show",
};

/**
 * Calendar card. The appointment type is the primary signal (tint + left
 * bar + name first); status is spelled out in words rather than encoded in
 * color, so the two never compete and color is never the only cue.
 */
function AppointmentEventContent({ arg }: { arg: EventContentArg }) {
  const { typeColor, patientName, status } = arg.event.extendedProps as {
    typeColor?: string;
    patientName?: string;
    status?: string;
  };
  const start = arg.event.start;
  const end = arg.event.end;
  const minutes = start && end ? (end.getTime() - start.getTime()) / 60_000 : 30;
  // Short slots and month cells get one line, so the type is never cut off.
  const monthCell = arg.view.type.startsWith("dayGrid");
  const compact = monthCell || minutes <= 30;
  const closed = status === "cancelled" || status === "no_show";
  const statusLabel = STATUS_LABEL[status ?? ""];
  const tooltip = [arg.event.title, arg.timeText, patientName, statusLabel]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={`appt-card${compact ? " appt-card--compact" : ""}${closed ? " appt-card--closed" : ""}`}
      style={{ "--appt": typeColor ?? "var(--primary)" } as React.CSSProperties}
      title={tooltip}
    >
      {compact ? (
        <p className="appt-line">
          {status === "completed" && <CheckCircle2 size={11} className="appt-icon" aria-hidden />}
          <span className="appt-title">{arg.event.title}</span>
          {/* Month cells are too narrow for both; the tooltip has the patient. */}
          {patientName && !monthCell && <span className="appt-meta">· {patientName}</span>}
        </p>
      ) : (
        <>
          <p className="appt-title">{arg.event.title}</p>
          <p className="appt-meta">
            {arg.timeText}
            {patientName && ` · ${patientName}`}
          </p>
          {statusLabel && (
            <p className="appt-status">
              {status === "completed" && <CheckCircle2 size={11} aria-hidden />}
              {statusLabel}
            </p>
          )}
        </>
      )}
    </div>
  );
}

const STATUS_TOAST: Record<string, string> = {
  scheduled:   "Appointment rescheduled",
  confirmed:   "Appointment confirmed",
  checked_in:  "Patient checked in",
  in_progress: "Session started",
  completed:   "Marked as completed",
  no_show:     "Marked as no-show",
  cancelled:   "Appointment cancelled",
};

type BlockedSlot = {
  _id: string;
  blockType: "day" | "slot";
  date: string;
  startTime?: string;
  endTime?: string;
};

/* ─── Component ─── */

/* ── Loaders ── */
// Plain fetches that resolve to data (never reject); the component decides
// where it goes.

async function loadAppointments(practitionerId: string): Promise<CalendarEvent[]> {
  try {
    const res = await api.get(
      `/appointments/practitioner/${practitionerId}`,
      { params: { _t: Date.now() } },
    );
    if (!Array.isArray(res.data)) return [];
    return res.data.map((a: Record<string, unknown>) => ({
      id: (a._id ?? a.id) as string,
      title: a.title as string,
      appointmentTypeId: (a.appointmentTypeId as string | null) ?? null,
      start: a.start as string,
      end: a.end as string,
      patientId: a.patientId as string,
      notes: a.notes as string,
      status: a.status as string,
    }));
  } catch {
    toast.error("Failed to load appointments");
    return [];
  }
}

async function loadBlockedSlots(practitionerId: string): Promise<BlockedSlot[]> {
  try {
    const res = await api.get(`/availability/${practitionerId}`);
    return Array.isArray(res.data) ? res.data : [];
  } catch {
    return [];
  }
}

/** Null means "keep the defaults". */
async function loadPracticeHours(practitionerId: string): Promise<PracticeHours | null> {
  try {
    const res = await api.get(`/practitioners/${practitionerId}`);
    const ph = res.data?.practiceHours;
    return ph && typeof ph === "object" ? { ...DEFAULT_HOURS, ...ph } : null;
  } catch {
    return null;
  }
}

export default function AppointmentsClient() {
  const practitionerId = useLocalStorage("userId");
  const calendarRef = useRef<FullCalendar | null>(null);
  const calendarBoxRef = useRef<HTMLDivElement | null>(null);
  // Narrow calendar (iPad with the sidebar open): shorter toolbar labels so
  // the toolbar stays on one row.
  const [compactToolbar, setCompactToolbar] = useState(false);

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);
  const [practiceHours, setPracticeHours] = useState<PracticeHours>(DEFAULT_HOURS);
  // Which practitioner the calendar data belongs to; loading until it matches.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const loading = !!practitionerId && loadedFor !== practitionerId;

  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  // Cancelled / no-show appointments are hidden by default: they no longer
  // hold their slot (the API ignores them for clashes), and drawn on the
  // calendar they sit on top of it so the slot can't be clicked to rebook.
  // Remembered per device.
  // Read on first render: the calendar only renders after data loads (the
  // server pass shows the spinner), so this can't cause a hydration mismatch.
  const [showClosed, setShowClosed] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(SHOW_CLOSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleShowClosed = useCallback(() => {
    setShowClosed((v) => {
      try {
        localStorage.setItem(SHOW_CLOSED_KEY, v ? "0" : "1");
      } catch {
        /* storage unavailable */
      }
      return !v;
    });
  }, []);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  // Deep link from a notification: ?appointment=<id> on arrival, or an
  // in-page event when the calendar is already open.
  const [openRequest, setOpenRequest] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : (pendingAppointment() ?? new URLSearchParams(window.location.search).get("appointment")),
  );

  /* ── Fetch ── */
  // The practitioner's types: the dialog's picker, and each event's color
  // stripe. Reloaded whenever the dialog opens so edits made in Settings
  // show up without a page refresh.
  const [appointmentTypes, setAppointmentTypes] = useState<AppointmentType[]>([]);
  const [typesLoading, setTypesLoading] = useState(true);
  const loadTypes = useCallback(() => {
    appointmentTypesApi
      .list()
      .then(({ data }) => setAppointmentTypes(data))
      .catch(() => {})
      .finally(() => setTypesLoading(false));
  }, []);
  useEffect(() => { loadTypes(); }, [loadTypes]);
  useEffect(() => { if (dialogOpen) loadTypes(); }, [dialogOpen, loadTypes]);

  // Patient names for the event cards ("Ananya I.").
  const [patientNames, setPatientNames] = useState<Record<string, string>>({});
  useEffect(() => {
    api
      .get("/patients")
      .then(({ data }) => {
        if (!Array.isArray(data)) return;
        const names: Record<string, string> = {};
        for (const p of data as { _id: string; firstName: string; lastName?: string }[]) {
          names[p._id] = `${p.firstName}${p.lastName ? ` ${p.lastName[0]}.` : ""}`;
        }
        setPatientNames(names);
      })
      .catch(() => {});
  }, []);

  /** Color for an event's type — by id, or by name for appointments booked before types existed. */
  const typeColor = useCallback(
    (e: CalendarEvent) =>
      appointmentTypes.find((t) => t._id === e.appointmentTypeId)?.color ??
      appointmentTypes.find((t) => t.name === e.title)?.color,
    [appointmentTypes],
  );

  const fetchAppointments = useCallback(async () => {
    if (!practitionerId) return;
    await loadAppointments(practitionerId).then(setEvents);
  }, [practitionerId]);

  const fetchBlockedSlots = useCallback(async () => {
    if (!practitionerId) return;
    await loadBlockedSlots(practitionerId).then(setBlockedSlots);
  }, [practitionerId]);

  useEffect(() => {
    if (!practitionerId) return;
    Promise.all([
      loadAppointments(practitionerId).then(setEvents),
      loadBlockedSlots(practitionerId).then(setBlockedSlots),
      loadPracticeHours(practitionerId).then((ph) => ph && setPracticeHours(ph)),
    ]).finally(() => setLoadedFor(practitionerId));
  }, [practitionerId]);

  /* Real-time updates */
  useEffect(() => {
    if (!practitionerId) return;
    const socket = acquireSocket({ practitionerId });
    const handleAppointmentUpdated = (incoming: CalendarEvent & { deleted?: boolean }) => {
      if (incoming.deleted) {
        setEvents((prev) => prev.filter((e) => e.id !== incoming.id));
      } else {
        setEvents((prev) => {
          const exists = prev.find((e) => e.id === incoming.id);
          if (!exists) return [...prev, incoming];
          // The echo of our own drag/save carries what we already have.
          // Returning the same array skips a re-render, and with it a full
          // re-parse of the calendar's events (a visible flash).
          const merged = { ...exists, ...incoming };
          const same = (Object.keys(merged) as (keyof CalendarEvent)[]).every(
            (k) => sameValue(merged[k], exists[k]),
          );
          if (same) return prev;
          return prev.map((e) => (e.id === incoming.id ? merged : e));
        });
      }
    };
    socket.on("appointmentUpdated", handleAppointmentUpdated);
    return () => {
      socket.off("appointmentUpdated", handleAppointmentUpdated);
      releaseSocket({ practitionerId });
    };
  }, [practitionerId]);

  useEffect(() => {
    const onOpen = (e: Event) => setOpenRequest((e as CustomEvent<string>).detail);
    window.addEventListener(OPEN_APPOINTMENT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_APPOINTMENT_EVENT, onOpen);
  }, []);

  const linkedEvent = openRequest && !loading ? (events.find((e) => e.id === openRequest) ?? null) : null;
  const linkedId = linkedEvent?.id;
  const linkedStart = linkedEvent?.start;
  const linkedDate = useMemo(() => (linkedStart ? new Date(linkedStart) : null), [linkedStart]);

  // Bring the linked appointment's day into view and drop the param, so a
  // reload doesn't reopen it.
  // Once loaded, the hand-off has been read: found or not, don't reuse it.
  useEffect(() => {
    if (!loading) clearPendingAppointment();
  }, [loading]);

  useEffect(() => {
    if (!linkedId || !linkedStart) return;
    calendarRef.current?.getApi().gotoDate(linkedStart);
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, [linkedId, linkedStart]);

  // FullCalendar only re-measures on a *window* resize. Collapsing the
  // sidebar (or rotating an iPad, or opening split view) changes the
  // calendar's own width without one, leaving the day columns at their old
  // size with an empty band beside them. Re-measure whenever the box resizes.
  useEffect(() => {
    const box = calendarBoxRef.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const ro = new ResizeObserver(([entry]) => {
      setCompactToolbar(entry.contentRect.width < 1000);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => calendarRef.current?.getApi().updateSize());
    });
    ro.observe(box);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [loading]);

  /* ── Derived FullCalendar values ── */
  const businessHours = useMemo(() => toBusinessHours(practiceHours), [practiceHours]);
  // The dates the calendar is showing (set by FullCalendar's datesSet).
  const [viewRange, setViewRange] = useState<{ start: number; end: number } | null>(null);
  // Practice hours, widened only for live (not cancelled / no-show)
  // appointments in the week on screen that fall outside them — one late
  // booking elsewhere mustn't stretch every week out to midnight.
  const { min: slotMinTime, max: slotMaxTime } = useMemo(
    () =>
      visibleRange(
        viewRange
          ? events.filter((e) => {
              if (isFreedStatus(e.status)) return false;
              const s = new Date(e.start).getTime();
              const en = new Date(e.end || e.start).getTime();
              return s < viewRange.end && en > viewRange.start;
            })
          : [],
        earliestOpen(practiceHours),
        latestClose(practiceHours),
      ),
    [events, viewRange, practiceHours],
  );

  /* ── selectAllow ── */
  const selectAllow = useCallback(
    (span: DateSpanApi): boolean => {
      const { start, end } = span;

      if (start < new Date()) return false;

      // Practice hours check
      if (!withinPracticeHours(start, end, practiceHours)) return false;

      // Blocked slots check
      for (const block of blockedSlots) {
        if (block.blockType === "day") {
          if (start.toISOString().split("T")[0] === block.date) {
            toast.error("This day is blocked");
            return false;
          }
        } else if (block.blockType === "slot" && block.startTime && block.endTime) {
          const bs = new Date(`${block.date}T${block.startTime}`);
          const be = new Date(`${block.date}T${block.endTime}`);
          if (start < be && end > bs) {
            toast.error("This slot is blocked");
            return false;
          }
        }
      }
      return true;
    },
    [blockedSlots, practiceHours],
  );

  /* ── Event click ── */
  const handleEventClick = (info: EventClickArg) => {
    if (info.event.id.startsWith("block-")) return;
    setOpenRequest(null);
    const start = info.event.start ?? new Date();
    const end   = info.event.end   ?? new Date(start.getTime() + 30 * 60_000);
    setSelectedEvent({
      id: info.event.id,
      title: info.event.title,
      appointmentTypeId: info.event.extendedProps.appointmentTypeId as string | null,
      start: start.toISOString(),
      end: end.toISOString(),
      patientId: info.event.extendedProps.patientId as string,
      notes: info.event.extendedProps.notes as string,
      status: info.event.extendedProps.status as string,
    });
    setSelectedDate(start);
    setDialogOpen(true);
  };

  // A tap on a closed (grey) or past slot can't start a booking — say why
  // instead of silently doing nothing.
  const handleDateClick = (info: DateClickArg) => {
    if (info.allDay) return;
    const start = info.date;
    const end = new Date(start.getTime() + 30 * 60_000);
    if (start < new Date()) {
      toast.error("That time has already passed", { id: "slot-unavailable" });
      return;
    }
    const closed = closedReason(start, end, practiceHours);
    if (closed) toast.error(closed, { id: "slot-unavailable" });
  };

  const handleSlotSelect = (info: { start: Date }) => {
    setOpenRequest(null);
    setSelectedDate(info.start);
    setSelectedEvent(null);
    setDialogOpen(true);
  };

  const handleDialogClose = () => {
    setDialogOpen(false);
    setOpenRequest(null);
    setSelectedEvent(null);
    // The select interaction leaves the slot highlighted until this is
    // cleared explicitly — closing via Escape (or anything other than a
    // click elsewhere on the calendar grid) doesn't trigger FullCalendar's
    // own auto-unselect.
    calendarRef.current?.getApi().unselect();
  };

  /* ── Save / delete ── */
  const handleSave = async (payload: Record<string, unknown>, id?: string) => {
    if (!practitionerId) return;
    try {
      if (id) {
        const { data: saved } = await api.put(`/appointments/${id}`, { ...payload, practitionerId });
        // Take title/type from the server: picking a type sets the title there.
        setEvents((prev) =>
          prev.map((e) =>
            e.id === id
              ? { ...e, title: saved.title, appointmentTypeId: saved.appointmentTypeId ?? null, start: payload.start as string, end: payload.end as string, notes: payload.notes as string }
              : e,
          ),
        );
      } else {
        await api.post("/appointments", { ...payload, practitionerId });
        await fetchAppointments();
      }
      toast.success("Saved successfully");
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message ?? "Failed to save");
      fetchAppointments();
    }
  };

  const handleDelete = async (id: string) => {
    setEvents((prev) => prev.filter((e) => e.id !== id));
    try {
      await api.delete(`/appointments/${id}`);
      toast.success("Deleted successfully");
    } catch (err: unknown) {
      await fetchAppointments();
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message ?? "Delete failed");
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    try {
      await api.patch(`/appointments/${id}/status`, { status });
      setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, status } : e)));
      // The dialog's `event` prop is a snapshot taken when it opened, so the
      // "Session Assessment" button needs this nudge to appear without a
      // close/reopen round trip.
      setSelectedEvent((prev) => (prev && prev.id === id ? { ...prev, status } : prev));
      toast.success(STATUS_TOAST[status] ?? "Status updated");
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message ?? "Failed to update status");
    }
  };

  /* ── Drag & resize ── */
  const updateEventByDrag = useCallback(
    async (info: EventDropArg | EventResizeDoneArg) => {
      if (!practitionerId) return;
      const { event, revert } = info;
      const start = event.start ?? new Date();
      const end   = event.end   ?? new Date(start.getTime() + 30 * 60_000);

      if (isClosedOutStatus(event.extendedProps.status as string | undefined)) {
        revert();
        toast.error("This appointment is closed out and can no longer be rescheduled");
        return;
      }

      if (start < new Date()) {
        revert();
        toast.error("Cannot reschedule to a past time");
        return;
      }

      // Practice hours check
      const closed = closedReason(start, end, practiceHours);
      if (closed) {
        revert();
        toast.error(closed);
        return;
      }

      // Blocked slots check
      for (const block of blockedSlots) {
        if (block.blockType === "day" && start.toISOString().split("T")[0] === block.date) {
          revert();
          toast.error("Cannot move to a blocked day");
          return;
        }
        if (block.blockType === "slot" && block.startTime && block.endTime) {
          const bs = new Date(`${block.date}T${block.startTime}`);
          const be = new Date(`${block.date}T${block.endTime}`);
          if (start < be && end > bs) {
            revert();
            toast.error("Cannot move to a blocked slot");
            return;
          }
        }
      }

      try {
        await api.put(`/appointments/${event.id}`, {
          title: event.title,
          start: start.toISOString(),
          end: end.toISOString(),
          notes: event.extendedProps.notes,
          practitionerId,
        });
        // FullCalendar already shows the new time; mirror it in state so the
        // next re-parse (any later update) doesn't snap the event back.
        setEvents((prev) =>
          prev.map((e) =>
            e.id === event.id ? { ...e, start: start.toISOString(), end: end.toISOString() } : e,
          ),
        );
        toast.success("Rescheduled");
      } catch (err: unknown) {
        revert();
        const e = err as { response?: { data?: { message?: string } } };
        toast.error(e?.response?.data?.message ?? "Reschedule failed");
        fetchAppointments();
      }
    },
    [practitionerId, blockedSlots, practiceHours, fetchAppointments],
  );

  // Built once per data change, not per render: a new array (or new source
  // objects) makes FullCalendar drop and re-add every event, which flashes.
  const eventSources = useMemo(
    () => [
      {
        events: events.filter((e) => showClosed || !isFreedStatus(e.status)).map((e) => ({
          id: e.id,
          title: e.title,
          start: e.start,
          end: e.end,
          backgroundColor: getStatusColor(e.status),
          borderColor: getStatusColor(e.status),
          startEditable: !isClosedOutStatus(e.status),
          durationEditable: !isClosedOutStatus(e.status),
          extendedProps: {
            appointmentTypeId: e.appointmentTypeId ?? null,
            typeColor: typeColor(e),
            patientName: patientNames[e.patientId],
            patientId: e.patientId,
            notes: e.notes,
            status: e.status,
          },
        })),
      },
      {
        events: blockedSlots.map((b) => ({
          id: `block-${b._id}`,
          start: b.blockType === "day" ? `${b.date}T00:00:00` : `${b.date}T${b.startTime}`,
          end:   b.blockType === "day" ? `${b.date}T23:59:59` : `${b.date}T${b.endTime}`,
          display: "background",
          backgroundColor: "#fee2e2",
        })),
      },
    ],
    [events, blockedSlots, typeColor, patientNames, showClosed],
  );
  const closedCount = useMemo(() => events.filter((e) => isFreedStatus(e.status)).length, [events]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="animate-spin text-primary" size={28} />
      </div>
    );
  }

  return (
    // Fits one viewport: header and toolbar stay put; only the time grid scrolls.
    // No type-color legend: every event card already names its type.
    <Page fill>
      {/* Title is in the topbar; "Manage availability" lives in the calendar
          toolbar beside the view switcher, since it shapes what the calendar shows. */}
      <PageHeader title="Appointments" />

      <div className="flex-1 min-h-0 flex flex-col bg-bg-card border border-border rounded-2xl p-3 md:p-4 overflow-hidden">
        <div ref={calendarBoxRef} className="flex-1 min-h-0" data-help="appointments-calendar">
        <FullCalendar
          ref={calendarRef}
          plugins={[timeGridPlugin, dayGridPlugin, interactionPlugin]}
          initialView="timeGridWeek"
          // Arriving from a deep link: start on that appointment's week. The
          // calendar mounts in the same render the link resolves, so this is
          // what makes it land there (the effect above handles later links).
          initialDate={linkedDate ?? undefined}
          slotMinTime={slotMinTime}
          slotMaxTime={slotMaxTime}
          slotDuration="00:30:00"
          height="100%"
          expandRows
          stickyHeaderDates
          nowIndicator
          selectable
          selectMirror
          longPressDelay={0}
          selectLongPressDelay={0}
          eventLongPressDelay={0}
          selectAllow={selectAllow}
          selectConstraint="businessHours"
          businessHours={businessHours}
          editable
          allDaySlot={false}
          select={handleSlotSelect}
          dateClick={handleDateClick}
          datesSet={(arg) => {
            const start = arg.start.getTime();
            const end = arg.end.getTime();
            setViewRange((prev) => (prev && prev.start === start && prev.end === end ? prev : { start, end }));
          }}
          eventClick={handleEventClick}
          eventContent={(arg) => <AppointmentEventContent arg={arg} />}
          eventDrop={updateEventByDrag}
          eventResize={updateEventByDrag}
          headerToolbar={{
            left: "prev,next today",
            center: "title",
            right: "dayGridMonth,timeGridWeek,timeGridDay toggleClosed availability",
          }}
          customButtons={{
            toggleClosed: {
              text: compactToolbar
                ? `${showClosed ? "Hide" : "Show"} cancelled`
                : showClosed
                  ? "Hide cancelled"
                  : `Show cancelled${closedCount ? ` (${closedCount})` : ""}`,
              hint: showClosed
                ? "Hide cancelled and no-show appointments so their slots can be booked"
                : "Show cancelled and no-show appointments",
              click: toggleShowClosed,
            },
            availability: {
              text: compactToolbar ? "Availability" : "Manage availability",
              hint: "Set your working hours and blocked times",
              click: () => setAvailabilityOpen(true),
            },
          }}
          eventSources={eventSources}
        />
        </div>
      </div>

      <AddAppointmentDialog
        open={dialogOpen || !!linkedEvent}
        initialDate={linkedEvent ? linkedDate : selectedDate}
        event={linkedEvent ?? selectedEvent}
        practiceHours={practiceHours}
        appointmentTypes={appointmentTypes}
        typesLoading={typesLoading}
        onClose={handleDialogClose}
        onSave={handleSave}
        onDelete={handleDelete}
        onStatusChange={handleStatusChange}
      />

      <ManageAvailabilityDialog
        open={availabilityOpen}
        practitionerId={practitionerId!}
        onClose={() => setAvailabilityOpen(false)}
        onRefresh={() => { fetchAppointments(); fetchBlockedSlots(); }}
      />
    </Page>
  );
}
