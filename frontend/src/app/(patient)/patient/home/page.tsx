"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { acquireSocket, releaseSocket } from "@/lib/useAppSocket";
import { api } from "@/lib/api";
import { toast } from "sonner";
import {
  Calendar,
  Plus,
  CheckCircle,
  Clock,
  TrendingUp,
  Loader2,
  MessageCircle,
  FileText,
  User,
} from "lucide-react";
import Link from "next/link";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { ConfirmationDialog } from "@/components/common/ConfirmationDialog";

type Appointment = {
  id: string;
  title: string;
  start: string;
  end: string;
  practitionerId: string;
  patientId: string;
  status: string;
  createdAt?: string;
};

const HOURS_24 = 24 * 60 * 60 * 1000;
/** Mirrors PATIENT_CANCEL_CUTOFF_HOURS on the backend, which enforces it. */
const CANCEL_CUTOFF_HOURS = 4;
const CANCEL_CUTOFF = CANCEL_CUTOFF_HOURS * 60 * 60 * 1000;

const QUOTES = [
  "Your health is your wealth. Every step forward counts.",
  "Progress, not perfection. You're doing great!",
  "Take care of your body — it's the only place you have to live.",
  "Small consistent actions lead to big changes.",
  "Invest in your wellness today for a better tomorrow.",
  "Your health journey is unique. Celebrate every win.",
];

export default function HomePage() {
  const userId = useLocalStorage("userId");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  // Stable random quote — computed once, not on every render
  const [quote] = useState(
    () => QUOTES[Math.floor(Math.random() * QUOTES.length)],
  );

  /* ── Fetch ── */
  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    setLoading(true);

    const fetchAppointments = async () => {
      try {
        const res = await api.get(`/appointments/patient/${userId}`);
        setAppointments(res.data || []);
      } catch (err) {
        console.error(err);
        toast.error("Failed to load appointments");
      } finally {
        setLoading(false);
      }
    };

    fetchAppointments();

    const s = acquireSocket({ patientId: userId });
    const handleAppointmentUpdated = (incoming: Appointment) => {
      setAppointments((prev) => {
        const existing = prev.find((a) => a.id === incoming.id);
        const prevStatus = existing?.status?.toLowerCase();
        const newStatus  = incoming.status?.toLowerCase();

        if (prevStatus && newStatus && prevStatus !== newStatus) {
          if (newStatus === "cancelled") {
            toast.error("Your appointment has been cancelled.");
          } else if (newStatus === "confirmed") {
            toast.success("Your appointment has been confirmed!");
          } else if (newStatus === "in_progress") {
            toast("Your session is now in progress.", { icon: "🩺" });
          } else if (existing && incoming.start !== existing.start) {
            toast("Your appointment has been rescheduled.", { icon: "📅" });
          }
        }

        return existing
          ? prev.map((a) => (a.id === incoming.id ? incoming : a))
          : [incoming, ...prev];
      });
    };
    s.on("appointmentUpdated", handleAppointmentUpdated);

    return () => {
      s.off("appointmentUpdated", handleAppointmentUpdated);
      releaseSocket({ patientId: userId });
    };
  }, [userId]);

  /* ── Derived ── */
  // Read once per visit (not on every render) so derived lists stay stable.
  const [now] = useState(() => Date.now());

  const normalized = useMemo(
    () =>
      appointments.map((a) => ({
        ...a,
        normalizedStatus: a.status.toLowerCase(),
        startTime: new Date(a.start).getTime(),
      })),
    [appointments],
  );

  const upcoming = normalized
    .filter(
      (a) =>
        a.startTime > now &&
        a.normalizedStatus !== "cancelled" &&
        a.normalizedStatus !== "no_show",
    )
    .sort((a, b) => a.startTime - b.startTime);
  const next = upcoming[0];
  const completedCount = normalized.filter(
    (a) => a.startTime <= now && a.normalizedStatus === "confirmed",
  ).length;
  const timeUntilNext = next ? next.startTime - now : 0;
  const within24h = timeUntilNext > 0 && timeUntilNext <= HOURS_24;
  const canConfirm = next && within24h && next.normalizedStatus === "scheduled";
  const canCancel = next && timeUntilNext >= CANCEL_CUTOFF;

  /* ── Update ── */
  const updateStatus = useCallback(
    async (id: string, action: "confirm" | "cancel") => {
      setUpdatingId(id);
      try {
        const res = await api.patch<Appointment>(`/appointments/${id}/${action}`);
        setAppointments((prev) =>
          prev.map((a) => (a.id === id ? { ...a, status: res.data.status } : a)),
        );
        toast.success(
          action === "confirm"
            ? "Appointment confirmed"
            : "Appointment cancelled",
        );
      } catch (err: unknown) {
        const e = err as { response?: { data?: { message?: string } } };
        toast.error(e.response?.data?.message ?? "Failed to update appointment");
      } finally {
        setUpdatingId(null);
        setConfirmCancel(false);
      }
    },
    [],
  );

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center min-h-[60vh]">
        <Loader2 className="animate-spin text-primary" size={28} />
      </div>
    );
  }

  const stats = [
    {
      label: "Total",
      value: appointments.length,
      icon: TrendingUp,
      color: "text-primary",
    },
    {
      label: "Upcoming",
      value: upcoming.length,
      icon: Clock,
      color: "text-warning-strong",
    },
    {
      label: "Completed",
      value: completedCount,
      icon: CheckCircle,
      color: "text-success-strong",
    },
  ];

  const quickActions = [
    { label: "Book Appointment", href: "/patient/appointments", icon: Calendar, color: "text-primary bg-primary/10" },
    { label: "Messages", href: "/patient/messages", icon: MessageCircle, color: "text-teal-600 bg-teal-50" },
    { label: "My Records", href: "/patient/profile", icon: FileText, color: "text-indigo-600 bg-indigo-50" },
    { label: "Profile", href: "/patient/profile", icon: User, color: "text-purple-600 bg-purple-50" },
  ];

  return (
    <div className="w-full space-y-4 pb-6">
      {/* Welcome + quote */}
      <div className="bg-gradient-to-r from-primary/8 to-primary/3 border border-primary/15 rounded-2xl px-4 py-4">
        <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-1">Daily Insight</p>
        <p className="text-sm font-medium text-text-primary leading-relaxed italic">
          &ldquo;{quote}&rdquo;
        </p>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-4 gap-2">
        {quickActions.map(({ label, href, icon: Icon, color }) => (
          <Link
            key={label}
            href={href}
            className="flex flex-col items-center gap-1.5 p-3 bg-bg-card border border-border rounded-2xl hover:shadow-sm transition text-center"
          >
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${color}`}>
              <Icon size={16} />
            </div>
            <span className="text-[11px] font-medium text-text-secondary leading-tight">{label}</span>
          </Link>
        ))}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        {stats.map(({ label, value, icon: Icon, color }) => (
          <div
            key={label}
            className="bg-bg-card border border-border rounded-2xl p-3 sm:p-4"
          >
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-text-secondary">{label}</p>
              <Icon size={14} className={color} />
            </div>
            <p className="text-2xl font-bold text-text-primary">{value}</p>
          </div>
        ))}
      </div>

      {/* Next appointment */}
      <div className="bg-bg-card border border-border rounded-2xl p-4">
        <h2 className="text-sm font-semibold text-text-primary flex items-center gap-2 mb-4">
          <Calendar size={16} className="text-primary" />
          Next Appointment
        </h2>

        {!next ? (
          <div className="text-center py-6">
            <Calendar
              size={32}
              className="mx-auto text-text-secondary opacity-30 mb-3"
            />
            <p className="text-sm font-medium text-text-primary mb-1">
              No upcoming appointments
            </p>
            <p className="text-xs text-text-secondary mb-4">
              Book one to get started
            </p>
            <Link
              href="/patient/appointments"
              className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-medium rounded-xl hover:bg-primary-hover transition"
            >
              <Plus size={16} />
              Book Appointment
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="bg-primary/5 border border-primary/15 rounded-xl p-4">
              <p className="font-semibold text-primary text-sm mb-2">
                {next.title}
              </p>
              <p className="text-xs text-text-secondary flex items-center gap-1.5">
                <Calendar size={12} className="opacity-60" />
                {new Date(next.startTime).toLocaleString()}
              </p>
              <div className="flex items-center gap-2 mt-3">
                <span className="text-xs text-text-secondary">Status:</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-success/10 text-success-strong capitalize">
                  {next.normalizedStatus}
                </span>
              </div>
            </div>

            {(canConfirm || canCancel) && (
              <div className={`grid gap-2 ${canConfirm && canCancel ? "grid-cols-2" : "grid-cols-1"}`}>
                {canConfirm && (
                  <button
                    disabled={updatingId === next.id}
                    onClick={() => updateStatus(next.id, "confirm")}
                    className="py-2.5 bg-primary text-white text-sm font-medium rounded-xl hover:bg-primary-hover transition disabled:opacity-50"
                  >
                    {updatingId === next.id ? "Confirming…" : "Confirm"}
                  </button>
                )}
                {canCancel && (
                  <button
                    disabled={updatingId === next.id}
                    onClick={() => setConfirmCancel(true)}
                    className="py-2.5 border border-danger text-danger-strong text-sm font-medium rounded-xl hover:bg-danger/5 transition disabled:opacity-50"
                  >
                    Cancel appointment
                  </button>
                )}
              </div>
            )}
            {!canCancel && (
              <p className="text-xs text-text-secondary">
                It&apos;s less than {CANCEL_CUTOFF_HOURS} hours to your appointment, so it can no
                longer be cancelled online. Please contact the practice.
              </p>
            )}
            <ConfirmationDialog
              open={confirmCancel}
              onClose={() => setConfirmCancel(false)}
              onConfirm={() => void updateStatus(next.id, "cancel")}
              title="Cancel this appointment?"
              description={`${next.title} on ${new Date(next.startTime).toLocaleString()} will be cancelled and you'll get an email confirming it.`}
              confirmLabel="Cancel appointment"
              cancelLabel="Keep it"
              danger
              loading={updatingId === next.id}
            />
          </div>
        )}
      </div>

      {/* Upcoming list */}
      {upcoming.length > 1 && (
        <div className="bg-bg-card border border-border rounded-2xl divide-y divide-border overflow-hidden">
          <div className="px-4 py-3">
            <h2 className="text-sm font-semibold text-text-primary">
              Upcoming
            </h2>
          </div>
          {upcoming.slice(1, 4).map((appt) => (
            <div key={appt.id} className="flex items-center gap-3 px-4 py-3">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Calendar size={14} className="text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-text-primary truncate">
                  {appt.title}
                </p>
                <p className="text-xs text-text-secondary">
                  {new Date(appt.startTime).toLocaleDateString([], {
                    month: "short",
                    day: "numeric",
                    hour: "numeric", hour12: true,
                    minute: "2-digit",
                  })}
                </p>
              </div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-bg-hover text-text-secondary capitalize shrink-0">
                {appt.normalizedStatus}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
