import type { AuditEntry } from "./api";

/** Plain-English names for audit actions. Unlisted ones are derived below. */
const LABELS: Record<string, string> = {
  "patient.created": "Added a patient",
  "patient.updated": "Edited patient details",
  "patient.temporary_password": "Issued a patient temporary password",
  "patient.change_password": "Changed a patient password",
  "practitioner.updated": "Edited own profile",
  "practitioner.invited": "Invited a practitioner",
  "practitioner.invite_revoked": "Revoked an invitation",
  "practitioner.invite_accepted": "Accepted an invitation",
  "appointment.created": "Booked an appointment",
  "appointment.updated": "Rescheduled or edited an appointment",
  "appointment.status": "Changed appointment status",
  "appointment.check_in": "Checked a patient in",
  "appointment.confirm": "Confirmed an appointment",
  "appointment.cancel": "Cancelled an appointment",
  "appointment.deleted": "Deleted an appointment",
  "appointment_type.created": "Added an appointment type",
  "appointment_type.updated": "Edited an appointment type",
  "appointment_type.deleted": "Deleted an appointment type",
  "availability.created": "Blocked out time",
  "availability.deleted": "Removed blocked time",
  "document.created": "Created a document",
  "document.updated": "Edited a document",
  "document.deleted": "Deleted a document",
  "document.upload": "Uploaded a document",
  "document.patient.upload": "Uploaded a document",
  "document.view_file": "Opened a document file",
  "session_assessment.open": "Opened a session assessment",
  "session_assessment.create": "Started a session assessment",
  "session_assessment.view": "Viewed a session assessment",
  "session_assessment.updated": "Saved a session assessment draft",
  "session_assessment.draft_saved": "Edited a session assessment draft",
  "session_assessment.summary": "Generated a session summary",
  "session_assessment.submit": "Submitted a session assessment",
  "session_assessment.amend": "Amended a session assessment",
  "patient_medication.created": "Prescribed a medication",
  "patient_medication.updated": "Edited a prescription",
  "patient_medication.deleted": "Deleted a prescription",
  "payment.created": "Recorded a payment",
  "payment.void": "Voided a payment",
  "support.tickets": "Opened a support ticket",
  "support.tickets.messages": "Replied to a support ticket",
  "support.tickets.close": "Closed a support ticket",
  "practice.settings": "Changed practice settings",
  "auth.login": "Signed in",
  "auth.platform_login": "Signed in to the console",
  "auth.logout": "Signed out",
  "auth.password_changed": "Changed password",
  "auth.change_password": "Changed password",
  "auth.password_reset_requested": "Requested a password reset",
  "admin.me": "Edited own console profile",
  "admin.maintenance": "Changed the maintenance notice",
};

const VERBS: Record<string, string> = { created: "Added", updated: "Edited", deleted: "Deleted" };

/** "progress_note.created" → "Added progress note". */
export function auditLabel(action: string): string {
  const known = LABELS[action];
  if (known) return known;
  const words = (s: string) => s.replace(/[._]/g, " ");
  const dot = action.lastIndexOf(".");
  const verb = VERBS[action.slice(dot + 1)];
  if (verb && dot > 0) return `${verb} ${words(action.slice(0, dot))}`;
  const text = words(action);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "patientEmailsEnabled" → "patient emails enabled". */
const humanField = (f: string) =>
  f.replace(/_/g, " ").replace(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase();

/** Second line: what status it moved to and which fields changed. */
export function auditDetail(entry: Pick<AuditEntry, "metadata">): string {
  const { status, fields } = entry.metadata ?? {};
  const parts: string[] = [];
  if (typeof status === "string") parts.push(`Status: ${humanField(status)}`);
  if (Array.isArray(fields) && fields.length) {
    parts.push(`Changed: ${fields.map((f) => humanField(String(f))).join(", ")}`);
  }
  return parts.join(" · ");
}
