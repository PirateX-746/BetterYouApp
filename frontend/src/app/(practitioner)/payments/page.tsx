"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IndianRupee, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Page, PageHeader } from "@/components/common/PageLayout";
import { Badge } from "@/components/common/Badge";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { Field, inputClass } from "@/components/common/Field";
import { Modal } from "@/components/common/Modal";
import { Segmented } from "@/components/common/Tabs";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import RecordPaymentDialog from "@/components/containers/payments/RecordPaymentDialog";
import {
  fetchPayments,
  formatRupees,
  METHOD_LABEL,
  periodRange,
  voidPayment,
  type Payment,
  type PaymentList,
  type Period,
} from "@/lib/payments";

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function paymentColumns(onVoid: (p: Payment) => void): DataTableColumn<Payment>[] {
  return [
    {
      key: "date",
      header: "Date",
      width: "14%",
      sortValue: (p) => new Date(p.paidAt),
      firstSortDirection: "desc",
      render: (p) => <span className="tabular-nums">{formatWhen(p.paidAt)}</span>,
    },
    {
      key: "patient",
      header: "Patient",
      width: "24%",
      sortValue: (p) => p.patientName,
      render: (p) => (
        <div className="min-w-0">
          <p className="font-medium text-text-primary truncate">{p.patientName ?? "Removed patient"}</p>
          {p.appointment?.title && (
            <p className="text-caption text-text-secondary truncate">{p.appointment.title}</p>
          )}
        </div>
      ),
    },
    {
      key: "method",
      header: "Paid by",
      width: "20%",
      sortValue: (p) => METHOD_LABEL[p.method],
      render: (p) => (
        <div className="min-w-0">
          <p>{METHOD_LABEL[p.method]}</p>
          {p.reference && <p className="text-caption text-text-secondary truncate">{p.reference}</p>}
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      width: "14%",
      align: "right",
      sortValue: (p) => p.amount,
      render: (p) => (
        <span
          className={`tabular-nums font-medium ${
            p.status === "void" ? "line-through text-text-secondary" : "text-text-primary"
          }`}
        >
          {formatRupees(p.amount)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "18%",
      sortValue: (p) => p.status,
      render: (p) => (
        <div className="min-w-0">
          <Badge tone={p.status === "void" ? "neutral" : "success"} dot>
            {p.status === "void" ? "Voided" : "Received"}
          </Badge>
          {p.voidReason && (
            <p className="text-caption text-text-secondary truncate mt-0.5" title={p.voidReason}>
              {p.voidReason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      width: "10%",
      align: "right",
      render: (p) =>
        p.status === "received" ? (
          <Button
            variant="danger-ghost"
            size="sm"
            onClick={() => onVoid(p)}
            aria-label={`Void ${formatRupees(p.amount)} from ${p.patientName ?? "removed patient"}`}
          >
            Void
          </Button>
        ) : null,
    },
  ];
}

export default function PaymentsPage() {
  const [period, setPeriod] = useState<Period>("today");
  const [data, setData] = useState<PaymentList | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [recording, setRecording] = useState(false);
  const [voiding, setVoiding] = useState<Payment | null>(null);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let stale = false;
    fetchPayments(periodRange(period))
      .then((res) => {
        if (stale) return;
        setData(res);
        setFailed(false);
      })
      .catch(() => !stale && setFailed(true));
    return () => {
      stale = true;
    };
  }, [period, nonce]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.items ?? []).filter(
      (p) => !q || p.patientName?.toLowerCase().includes(q) || p.reference?.toLowerCase().includes(q),
    );
  }, [data, search]);

  const totals = data?.totals;

  return (
    <Page fill>
      <PageHeader
        title="Payments"
        toolbar={
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-72">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-light pointer-events-none" aria-hidden />
              <input
                type="search"
                aria-label="Search payments"
                placeholder="Search patient or transaction…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`${inputClass} pl-9`}
              />
            </div>
            <Segmented
              label="Period"
              value={period}
              onChange={setPeriod}
              options={[
                { value: "today", label: "Today" },
                { value: "month", label: "This month" },
                { value: "all", label: "All" },
              ]}
            />
          </div>
        }
        actions={
          <Button onClick={() => setRecording(true)}>
            <Plus aria-hidden />
            Record payment
          </Button>
        }
      />

      {totals && (
        <dl className="grid grid-cols-2 sm:grid-cols-4 bg-bg-card border border-border/70 rounded-2xl shadow-xs shrink-0">
          {(
            [
              ["Collected", totals.all],
              ["UPI", totals.upi],
              ["Card", totals.card],
              ["Cash", totals.cash],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="px-5 py-3.5">
              <dt className="text-footnote text-text-secondary">{label}</dt>
              <dd className="text-title-3 font-semibold text-text-primary tabular-nums">{formatRupees(value)}</dd>
            </div>
          ))}
        </dl>
      )}

      {failed ? (
        <div className="bg-bg-card border border-border/70 rounded-2xl shadow-xs">
          <EmptyState
            icon={IndianRupee}
            title="Couldn't load payments"
            description="Check your connection and try again."
            action={{ label: "Try again", onClick: reload }}
          />
        </div>
      ) : !data ? (
        <LoadingState />
      ) : (
        <DataTable
          fill
          columns={paymentColumns(setVoiding)}
          data={rows}
          getRowId={(p) => p._id}
          defaultSort={{ key: "date", direction: "desc" }}
          emptyState={
            search
              ? `No payments match "${search}".`
              : period === "today"
                ? "No payments recorded today."
                : "No payments recorded."
          }
          footer={
            <p className="text-footnote text-text-secondary">
              {rows.length} payment{rows.length !== 1 ? "s" : ""}
            </p>
          }
        />
      )}

      <RecordPaymentDialog open={recording} onClose={() => setRecording(false)} onRecorded={reload} />
      {voiding && <VoidDialog payment={voiding} onClose={() => setVoiding(null)} onVoided={reload} />}
    </Page>
  );
}

function VoidDialog({
  payment,
  onClose,
  onVoided,
}: {
  payment: Payment;
  onClose: () => void;
  onVoided: () => void;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || reason.trim().length < 3) return;
    setSaving(true);
    try {
      await voidPayment(payment._id, reason.trim());
      toast.success("Payment voided");
      onVoided();
      onClose();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message ?? "Couldn't void the payment. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title={`Void ${formatRupees(payment.amount)} from ${payment.patientName ?? "removed patient"}?`}
      maxWidth="sm:max-w-md"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Keep it
          </Button>
          <Button type="submit" form="void-form" variant="destructive" loading={saving} disabled={reason.trim().length < 3}>
            Void payment
          </Button>
        </div>
      }
    >
      <form id="void-form" onSubmit={submit} className="space-y-4">
        <p className="text-body text-text-secondary">
          It stays in the list marked as voided and no longer counts towards totals. This doesn&apos;t refund the patient.
        </p>
        <Field label="Reason" htmlFor="void-reason" required>
          <input
            id="void-reason"
            className={inputClass}
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Wrong amount"
            autoFocus
          />
        </Field>
      </form>
    </Modal>
  );
}
