"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Modal } from "@/components/common/Modal";
import { Field, inputClass } from "@/components/common/Field";
import { Segmented } from "@/components/common/Tabs";
import { Button } from "@/components/ui/button";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { formatRupees, parseAmount, recordPayment, type Payment, type PaymentMethod } from "@/lib/payments";

type PatientOption = { _id: string; firstName: string; lastName?: string };

interface Props {
  open: boolean;
  onClose: () => void;
  onRecorded: (payment: Payment) => void;
  /** Collecting for a visit: the patient is fixed and the payment is linked to it. */
  appointment?: { id: string; patientId: string; title: string };
}

/** Mounted per opening, so every form starts blank with its own request id. */
export default function RecordPaymentDialog(props: Props) {
  return props.open ? <PaymentForm {...props} /> : null;
}

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function PaymentForm({ open, onClose, onRecorded, appointment }: Props) {
  // Same id for every retry of this form, so a payment is only recorded once.
  const [requestId] = useState(() => crypto.randomUUID());
  const [today] = useState(() => localDate(new Date()));
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(true);
  const [patientId, setPatientId] = useState(appointment?.patientId ?? "");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(today);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get<PatientOption[]>("/patients")
      .then((r) => setPatients(Array.isArray(r.data) ? r.data : []))
      .catch(() => toast.error("Couldn't load patients"))
      .finally(() => setLoadingPatients(false));
  }, []);

  const parsed = parseAmount(amount);
  const errors = {
    patient: !patientId ? "Choose a patient" : undefined,
    amount: parsed === null ? "Enter an amount from ₹1 to ₹10,00,000" : undefined,
    date: !date || date > today ? "Choose today or an earlier date" : undefined,
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    if (saving || parsed === null || errors.patient || errors.date) return;
    setSaving(true);
    try {
      const saved = await recordPayment({
        patientId,
        appointmentId: appointment?.id,
        amount: parsed,
        method,
        reference: method === "cash" ? undefined : reference.trim() || undefined,
        note: note.trim() || undefined,
        // Today keeps the real time; an earlier day is stamped at noon.
        paidAt: (date === today ? new Date() : new Date(`${date}T12:00`)).toISOString(),
        requestId,
      });
      toast.success(`${formatRupees(saved.amount)} recorded`);
      onRecorded(saved);
      onClose();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message ?? "Couldn't record the payment. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title="Record payment"
      subtitle={appointment ? `For ${appointment.title}` : "Money you have already collected"}
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="payment-form" loading={saving}>
            {saving ? "Saving…" : "Record payment"}
          </Button>
        </div>
      }
    >
      <form id="payment-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Patient" htmlFor="pay-patient" required error={showErrors && errors.patient}>
          <SearchableSelect
            id="pay-patient"
            options={patients.map((p) => ({
              value: p._id,
              label: `${p.firstName} ${p.lastName ?? ""}`.trim(),
            }))}
            value={patientId}
            onChange={setPatientId}
            placeholder="Select patient"
            disabled={!!appointment}
            loading={loadingPatients}
            loadingText="Loading patients…"
          />
        </Field>

        <div className="space-y-1.5">
          <p className="text-footnote font-medium text-text-primary">Paid by</p>
          <Segmented
            label="Payment method"
            value={method}
            onChange={setMethod}
            options={[
              { value: "upi", label: "UPI" },
              { value: "card", label: "Card" },
              { value: "cash", label: "Cash" },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Amount (₹)" htmlFor="pay-amount" required error={showErrors && errors.amount}>
            <input
              id="pay-amount"
              inputMode="decimal"
              autoComplete="off"
              className={`${inputClass} tabular-nums`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="1500"
              aria-invalid={showErrors && !!errors.amount}
            />
          </Field>
          <Field label="Date" htmlFor="pay-date" required error={showErrors && errors.date}>
            <input
              id="pay-date"
              type="date"
              max={today}
              className={inputClass}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-invalid={showErrors && !!errors.date}
            />
          </Field>
        </div>

        {method !== "cash" && (
          <Field
            label="Transaction number (optional)"
            htmlFor="pay-ref"
            hint={method === "upi" ? "The UTR shown in the UPI app" : "From the card machine slip. Never the card number."}
          >
            <input
              id="pay-ref"
              className={inputClass}
              maxLength={60}
              autoComplete="off"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </Field>
        )}

        <Field label="Note (optional)" htmlFor="pay-note">
          <input
            id="pay-note"
            className={inputClass}
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
