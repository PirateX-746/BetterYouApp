"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, StatusPill } from "@/components/containers/superadmin/console-ui";
import { fetchMaintenance, saveMaintenance } from "@/lib/superadmin/api";

const PLACEHOLDER =
  "We're putting a new version live. The app may be unavailable for a few minutes — please save your work before then.";

/** ISO → value for <input type="datetime-local"> (local time). */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

/**
 * Turn the practice portal's maintenance notice on or off. While on, every
 * signed-in practitioner gets a one-time pop-up, then a banner.
 */
export function MaintenancePanel() {
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetchMaintenance()
      .then((m) => {
        if (cancelled) return;
        setActive(m.active);
        setMessage(m.message);
        setStartsAt(toLocalInput(m.startsAt));
        setEndsAt(toLocalInput(m.endsAt));
      })
      .catch(() => !cancelled && setError("Couldn't load the maintenance notice."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(nextActive: boolean) {
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      setError("The end time must be after the start time.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const m = await saveMaintenance({
        active: nextActive,
        message: message.trim(),
        startsAt: fromLocalInput(startsAt),
        endsAt: fromLocalInput(endsAt),
      });
      setActive(m.active);
      toast.success(m.active ? "Maintenance notice is live" : "Maintenance notice turned off");
    } catch (err: unknown) {
      const e2 = err as { response?: { data?: { message?: string | string[] } } };
      const msg = e2?.response?.data?.message;
      setError(Array.isArray(msg) ? msg[0] : (msg ?? "Couldn't save the notice."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel
      title="Maintenance notice"
      subtitle="Warn practitioners before a deploy or maintenance break"
      action={<StatusPill label={active ? "Live" : "Off"} tone={active ? "success" : "neutral"} />}
      padded
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="maint-message">Message</Label>
          <textarea
            id="maint-message"
            rows={3}
            maxLength={500}
            value={message}
            disabled={loading}
            placeholder={PLACEHOLDER}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-md border border-border bg-bg-card text-text-primary placeholder:text-text-disabled focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition resize-y"
          />
          <p className="text-xs text-text-secondary">Leave blank to use the standard message shown above.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="maint-start">Starts (optional)</Label>
            <Input id="maint-start" type="datetime-local" value={startsAt} disabled={loading} onChange={(e) => setStartsAt(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="maint-end">Back by (optional)</Label>
            <Input id="maint-end" type="datetime-local" value={endsAt} disabled={loading} onChange={(e) => setEndsAt(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-text-secondary">
          Practitioners see a pop-up once, then a banner until you turn it off. While the
          server itself restarts, they automatically see an &ldquo;updating&rdquo; screen that
          reloads when it&apos;s back.
        </p>
        {error && <p className="text-xs text-danger-strong">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {active ? (
            <>
              <Button onClick={() => save(true)} disabled={loading || saving} variant="secondary">
                {saving ? "Saving…" : "Update notice"}
              </Button>
              <Button onClick={() => save(false)} disabled={loading || saving}>
                Turn off
              </Button>
            </>
          ) : (
            <Button onClick={() => save(true)} disabled={loading || saving} className="w-full">
              {saving ? "Saving…" : "Show notice to practitioners"}
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}
