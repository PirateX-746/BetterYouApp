import { api } from "@/lib/api";

export type PaymentMethod = "upi" | "card" | "cash";

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  upi: "UPI",
  card: "Card",
  cash: "Cash",
};

export interface Payment {
  _id: string;
  patientId: string | null;
  patientName: string | null;
  appointment: { _id: string; title?: string; start?: string } | null;
  /** Rupees. */
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  paidAt: string;
  status: "received" | "void";
  recordedBy: string | null;
  voidedAt: string | null;
  voidReason: string | null;
}

export interface PaymentList {
  items: Payment[];
  /** Received payments only; voided ones never count. */
  totals: Record<PaymentMethod | "all", number>;
}

export interface NewPayment {
  patientId: string;
  appointmentId?: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  note?: string;
  paidAt: string;
  requestId: string;
}

export async function fetchPayments(params: {
  appointmentId?: string;
  from?: string;
  to?: string;
}): Promise<PaymentList> {
  const { data } = await api.get<PaymentList>("/payments", { params });
  return data;
}

export async function recordPayment(input: NewPayment): Promise<Payment> {
  const { data } = await api.post<Payment>("/payments", input);
  return data;
}

export async function voidPayment(id: string, reason: string): Promise<Payment> {
  const { data } = await api.post<Payment>(`/payments/${id}/void`, { reason });
  return data;
}

/** "₹1,500" or "₹1,500.50" — paise only when there are any. */
export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/** The typed amount in rupees, or null when it isn't a valid one. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[,\s₹]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean);
  return n >= 1 && n <= 1_000_000 ? n : null;
}

export type Period = "today" | "month" | "all";

/** Local-time bounds for a period: inclusive start, exclusive end. */
export function periodRange(period: Period, now = new Date()): { from?: string; to?: string } {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  if (period === "today")
    return { from: new Date(y, m, d).toISOString(), to: new Date(y, m, d + 1).toISOString() };
  if (period === "month")
    return { from: new Date(y, m, 1).toISOString(), to: new Date(y, m + 1, 1).toISOString() };
  return {};
}
