"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Search, ScrollText, ShieldCheck } from "lucide-react";
import {
  PageHeader,
  StatusPill,
  Panel,
  TableShell,
  LoadingState,
  ErrorState,
  EmptyState,
} from "@/components/containers/superadmin/console-ui";
import { fetchAuditLogs, formatDateTime, useAsync } from "@/lib/superadmin/api";
import { auditDetail, auditLabel } from "@/lib/superadmin/auditLabels";
import { Segmented } from "@/components/common/Tabs";
import { Button } from "@/components/ui/button";

const ACTOR_ROLES = ["ALL", "super_admin", "practice_admin", "practitioner"] as const;
type ActorFilter = (typeof ACTOR_ROLES)[number];
type OutcomeFilter = "all" | "failed";

const PAGE_SIZE = 50;

function toneForActor(role: string) {
  if (role === "super_admin") return "purple" as const;
  if (role === "practice_admin") return "success" as const;
  return "neutral" as const;
}

export default function AuditLogsPage() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [actorRole, setActorRole] = useState<ActorFilter>("ALL");
  const [outcome, setOutcome] = useState<OutcomeFilter>("all");
  const [page, setPage] = useState(1);

  // Search runs on the server (over the whole log), so wait for a pause.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(id);
  }, [query]);

  const { data, loading, error, reload, refresh, refreshing, updatedAt: lastUpdated } = useAsync(
    () =>
      fetchAuditLogs({
        page,
        limit: PAGE_SIZE,
        q: search || undefined,
        role: actorRole === "ALL" ? undefined : actorRole,
        outcome: outcome === "failed" ? "failed" : undefined,
      }),
    [page, search, actorRole, outcome],
  );
  // Keep the log live: poll while the tab is visible, and catch up straight
  // away when the user comes back to it.
  useEffect(() => {
    const POLL_MS = 30_000;
    const tick = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const id = window.setInterval(tick, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [refresh]);

  const rows = data?.items ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const isFiltered = !!search || actorRole !== "ALL" || outcome !== "all";

  return (
    <>
      <PageHeader
        title="Audit logs"
        subtitle={
          loading
            ? "Loading…"
            : `${total.toLocaleString("en-IN")} ${total === 1 ? "action" : "actions"}${
                lastUpdated
                  ? ` · updated ${lastUpdated.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" })}`
                  : ""
              }`
        }
        actions={
          <button
            type="button"
            onClick={refresh}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-border bg-bg-card text-sm font-medium text-text-secondary hover:bg-bg-hover hover:text-text-primary transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw size={14} aria-hidden className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        }
      />

      <div className="mb-6 px-4 py-3 rounded-xl border border-border bg-bg-card flex items-start gap-3">
        <ShieldCheck size={16} className="text-primary shrink-0 mt-0.5" />
        <p className="text-xs text-text-secondary leading-relaxed">
          <span className="font-semibold text-text-primary">
            Entries name what changed, never its contents.
          </span>{" "}
          An action records its type, id and which fields changed — never note
          text, diagnoses or medication names. Failed actions show why they
          were refused. An audit trail that copies the record
          it audits would double the blast radius of any leak.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-text-disabled pointer-events-none"
          />
          <input
            id="audit-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search person, action or id…"
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-border bg-bg-card text-sm text-text-primary placeholder:text-text-disabled focus:outline-none focus:border-primary transition"
          />
        </div>

        <Segmented
          label="Outcome"
          value={outcome}
          onChange={(v) => {
            setOutcome(v);
            setPage(1);
          }}
          options={[
            { value: "all", label: "All" },
            { value: "failed", label: "Failed" },
          ]}
        />

        <div className="flex flex-wrap items-center gap-1.5">
          {ACTOR_ROLES.map((r) => (
            <button
              key={r}
              onClick={() => {
                setActorRole(r);
                setPage(1);
              }}
              className={`text-xs font-medium px-3 py-1.5 rounded-lg transition ${
                actorRole === r
                  ? "bg-purple text-white"
                  : "bg-bg-card border border-border text-text-secondary hover:bg-bg-hover"
              }`}
            >
              {r === "ALL" ? "All actors" : r.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      <Panel title="Activity">
        {loading ? (
          <LoadingState label="Loading audit log…" />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : rows.length === 0 && !isFiltered ? (
          <EmptyState
            icon={ScrollText}
            title="No recorded actions yet"
            hint="Onboarding, suspending or editing a practice writes an entry here."
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title={outcome === "failed" && !search ? "No failed actions" : "No entries match"}
            hint={outcome === "failed" && !search ? "Nothing has gone wrong for the selected actors." : "Try a different search or filter."}
          />
        ) : (
          <TableShell headers={["When", "Action", "Who", "Record", "Result", "IP"]}>
            {rows.map((a) => {
              const detail = auditDetail(a);
              const failed = a.outcome === "failed";
              return (
                <tr key={a._id} className="hover:bg-bg-hover transition-colors align-top">
                  <td className="px-5 py-3.5 text-sm text-text-secondary whitespace-nowrap tabular-nums">
                    {formatDateTime(a.createdAt)}
                  </td>
                  <td className="px-5 py-3.5">
                    <p className="text-sm font-medium text-text-primary">{auditLabel(a.action)}</p>
                    {detail && <p className="text-xs text-text-secondary mt-0.5">{detail}</p>}
                    <p className="text-xs font-mono text-text-secondary mt-0.5">{a.action}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    {a.actorName && <p className="text-sm text-text-primary">{a.actorName}</p>}
                    {a.practiceName && (
                      <p className="text-xs text-text-secondary mb-1">{a.practiceName}</p>
                    )}
                    <StatusPill label={a.actorRole.replace("_", " ")} tone={toneForActor(a.actorRole)} />
                  </td>
                  <td className="px-5 py-3.5">
                    <p className="text-sm text-text-primary">{a.entityType}</p>
                    <p className="text-xs font-mono text-text-secondary">{a.entityId}</p>
                  </td>
                  <td className="px-5 py-3.5 max-w-[280px]">
                    <StatusPill
                      label={failed ? `Failed${a.statusCode ? ` ${a.statusCode}` : ""}` : "Success"}
                      tone={failed ? "danger" : "success"}
                    />
                    {failed && a.reason && (
                      <p className="text-xs text-text-secondary mt-1">{a.reason}</p>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-xs font-mono text-text-secondary whitespace-nowrap">
                    {a.ipAddress ?? "—"}
                  </td>
                </tr>
              );
            })}
          </TableShell>
        )}
        {!loading && !error && total > PAGE_SIZE && (
          <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-border">
            <p className="text-xs text-text-secondary tabular-nums">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of{" "}
              {total.toLocaleString("en-IN")}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                <ChevronLeft size={14} aria-hidden /> Newer
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Older <ChevronRight size={14} aria-hidden />
              </Button>
            </div>
          </div>
        )}
      </Panel>
    </>
  );
}
