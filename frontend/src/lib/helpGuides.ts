/**
 * Step-by-step guides for the Help Assistant (see HELP_ASSISTANT_PLAN.md).
 *
 * Each guide is shown as a numbered list in the assistant. `route` and
 * `target` are for the "Show me" tour: `target` names a `data-help="…"`
 * attribute on the element to highlight. Step text may use **bold** for the
 * name of a button, tab or menu item, spelled exactly as it appears on screen.
 *
 * Keep the wording in step with the UI: when a label changes, change it here.
 */

export type HelpTarget = string | { desktop: string; mobile: string };

export interface HelpStep {
  text: string;
  /** Page the step happens on; the tour goes there first. */
  route?: string;
  /** `data-help` id of the element to highlight, or a CSS selector (anything that isn't a plain lowercase id). */
  target?: HelpTarget;
  /** "click": the step completes when the highlighted element is clicked. */
  advanceOn?: "click" | "next";
}

export interface HelpGuide {
  id: string;
  title: string;
  /** Words and phrases practitioners might type. Matched with synonyms. */
  keywords: string[];
  steps: HelpStep[];
  /** Optional one-line tip shown under the steps. */
  tip?: string;
}

/** Steps that open a patient's record, shared by the record guides. */
const OPEN_PATIENT: HelpStep[] = [
  { text: "Open **Patients** in the main menu", route: "/patients", target: { desktop: "nav-patients", mobile: "bottomnav-patients" }, advanceOn: "click" },
  { text: "Click the patient's row to open their record", target: "patients-table", advanceOn: "click" },
];

export const HELP_GUIDES: HelpGuide[] = [
  {
    id: "add-patient",
    title: "Adding a patient",
    keywords: ["add patient", "new patient", "create patient", "register patient", "add client", "new client", "patient record"],
    steps: [
      { text: "Open **Patients** in the main menu", route: "/patients", target: { desktop: "nav-patients", mobile: "bottomnav-patients" }, advanceOn: "click" },
      { text: "Click **Add patient** at the top right", target: "add-patient-btn", advanceOn: "click" },
      { text: "Fill in their name, date of birth, gender and contact details", route: "/patients/new", target: "patient-form" },
      { text: "Click **Add patient** to save", target: "patient-save-btn" },
    ],
    tip: "Booking an appointment for someone new? You can add them straight from the booking form instead.",
  },
  {
    id: "quick-add-patient",
    title: "Quick-adding a patient while booking",
    keywords: ["quick add", "quick add patient", "add patient while booking", "new patient appointment", "patient not in list", "walk in"],
    steps: [
      { text: "Open **Appointments** in the main menu", route: "/appointments", target: { desktop: "nav-appointments", mobile: "bottomnav-appointments" }, advanceOn: "click" },
      { text: "Click an empty time slot on the calendar", target: "appointments-calendar" },
      { text: "In the **Patient** field, type the patient's name", target: "#appt-patient" },
      { text: "Choose **Add new patient** from the list", target: "searchable-select-create", advanceOn: "click" },
      { text: "Fill in the required fields and click **Add patient**. You're taken back to the booking with them selected", target: "quick-add-form" },
    ],
    tip: "You can fill in the rest of their details later from their record.",
  },
  {
    id: "book-appointment",
    title: "Booking an appointment",
    keywords: ["book appointment", "schedule appointment", "new appointment", "add appointment", "make appointment", "create appointment", "book session", "schedule session"],
    steps: [
      { text: "Open **Appointments** in the main menu", route: "/appointments", target: { desktop: "nav-appointments", mobile: "bottomnav-appointments" }, advanceOn: "click" },
      { text: "Click an empty time slot on the calendar", target: "appointments-calendar" },
      { text: "Choose the **Patient** and the **Appointment type**", target: "fieldset:has(#appt-patient)" },
      { text: "Check the **Date**, **Time** and **Duration**", target: "appointment-when" },
      { text: "Click **Schedule**", target: "appointment-save-btn" },
    ],
    tip: "Slots outside your practice hours, or blocked in Manage availability, can't be booked.",
  },
  {
    id: "reschedule-appointment",
    title: "Rescheduling or cancelling an appointment",
    keywords: ["reschedule", "move appointment", "change appointment", "cancel appointment", "edit appointment", "change time", "postpone"],
    steps: [
      { text: "Open **Appointments** in the main menu", route: "/appointments", target: { desktop: "nav-appointments", mobile: "bottomnav-appointments" }, advanceOn: "click" },
      { text: "Click the appointment on the calendar", target: "appointments-calendar" },
      { text: "To reschedule, change the **Date** or **Time** and click **Save changes**", target: "appointment-when" },
      { text: "To cancel, click **Cancel appointment** at the bottom left and confirm", target: "appointment-cancel-btn" },
    ],
    tip: "Completed, cancelled and no-show appointments can't be rescheduled. Book a new one instead.",
  },
  {
    id: "appointment-types",
    title: "Setting up appointment types",
    keywords: ["appointment type", "session type", "duration", "appointment length", "calendar color", "appointment colour"],
    steps: [
      { text: "Open **Settings** in the main menu", route: "/settings", target: { desktop: "nav-settings", mobile: "bottomnav-settings" }, advanceOn: "click" },
      { text: "Choose **Appointment Types**", target: "settings-appointment-types", advanceOn: "click" },
      { text: "Click **Add type**", target: "add-appointment-type-btn", advanceOn: "click" },
      { text: "Give it a name, a default duration and a calendar color, then save", target: "appointment-type-form" },
    ],
    tip: "Turn a type off to stop new bookings without affecting past appointments.",
  },
  {
    id: "practice-hours",
    title: "Setting your practice hours",
    keywords: ["practice hours", "opening hours", "working hours", "business hours", "clinic hours", "availability", "work days"],
    steps: [
      { text: "Open **Settings** in the main menu", route: "/settings", target: { desktop: "nav-settings", mobile: "bottomnav-settings" }, advanceOn: "click" },
      { text: "Choose **Practice Hours**", target: "settings-practice-hours", advanceOn: "click" },
      { text: "Turn each day on or off and set its start and end times", target: "practice-hours-days" },
      { text: "Click **Save Hours**", target: "practice-hours-save-btn" },
    ],
  },
  {
    id: "block-time",
    title: "Blocking time off",
    keywords: ["block time", "time off", "leave", "holiday", "vacation", "unavailable", "day off", "manage availability", "block day"],
    steps: [
      { text: "Open **Appointments** in the main menu", route: "/appointments", target: { desktop: "nav-appointments", mobile: "bottomnav-appointments" }, advanceOn: "click" },
      { text: "Click **Manage availability** in the calendar toolbar", target: ".fc-availability-button", advanceOn: "click" },
      { text: "Choose a time slot or the entire day, then pick the date (and times, for a slot)", target: "availability-form" },
      { text: "Click **Block Time**", target: "availability-add-btn" },
    ],
    tip: "To change your regular weekly hours, use Settings → Practice Hours instead.",
  },
  {
    id: "add-document",
    title: "Scanning or uploading a document",
    keywords: ["scan document", "upload document", "add document", "attach file", "upload file", "scan paper", "pdf", "letter", "referral", "custom document"],
    steps: [
      ...OPEN_PATIENT,
      { text: "Open the **EMR Notes** tab", target: "patient-tab-emr", advanceOn: "click" },
      { text: "Choose **Documents**", target: "emr-view-documents", advanceOn: "click" },
      { text: "Click **Add document**", target: "add-document-btn", advanceOn: "click" },
      { text: "Choose **Custom Document**, then scan pages with your camera or upload from your device", target: "document-type-picker" },
    ],
    tip: "The other document types (evaluations, risk assessments and so on) open a form to fill in instead.",
  },
  {
    id: "session-note",
    title: "Writing a session note",
    keywords: ["session note", "progress note", "clinical note", "add note", "write note", "emr note", "notes"],
    steps: [
      ...OPEN_PATIENT,
      { text: "Open the **EMR Notes** tab", target: "patient-tab-emr", advanceOn: "click" },
      { text: "Choose **Session notes**", target: "emr-view-notes", advanceOn: "click" },
      { text: "Click **Add note**", target: "add-session-note-btn", advanceOn: "click" },
      { text: "Fill in the title, session date and your notes, then click **Save note**", target: "session-note-form" },
    ],
  },
  {
    id: "treatment-plan",
    title: "Creating a treatment plan",
    keywords: ["treatment plan", "care plan", "goals", "new plan", "create plan"],
    steps: [
      ...OPEN_PATIENT,
      { text: "Open the **Care Plan** tab", target: "patient-tab-care", advanceOn: "click" },
      { text: "Choose **Treatment plans**", target: "care-view-plans", advanceOn: "click" },
      { text: "Click **New Plan**", target: "new-plan-btn", advanceOn: "click" },
      { text: "Add the goals and details, then click **Create Plan**", target: "treatment-plan-form" },
    ],
  },
  {
    id: "add-medication",
    title: "Recording a medication",
    keywords: ["medication", "medicine", "prescription", "prescribe", "drug", "add medication", "dosage"],
    steps: [
      ...OPEN_PATIENT,
      { text: "Open the **Care Plan** tab", target: "patient-tab-care", advanceOn: "click" },
      { text: "Choose **Medications**", target: "care-view-medications", advanceOn: "click" },
      { text: "Click **Add Medication**, fill in the details and click **Save**", target: "add-medication-btn" },
    ],
  },
  {
    id: "edit-patient",
    title: "Editing a patient's details",
    keywords: ["edit patient", "update patient", "change patient details", "patient email", "patient phone", "patient address", "allergies"],
    steps: [
      ...OPEN_PATIENT,
      { text: "Click **Edit patient** at the top of their record", target: "edit-patient-btn", advanceOn: "click" },
      { text: "Change the details and save", target: "edit-patient-form" },
    ],
  },
  {
    id: "change-password",
    title: "Changing your password",
    keywords: ["change password", "update password", "new password", "my password", "reset password"],
    steps: [
      { text: "Open **Settings** in the main menu", route: "/settings", target: { desktop: "nav-settings", mobile: "bottomnav-settings" }, advanceOn: "click" },
      { text: "Choose **Security**", target: "settings-security", advanceOn: "click" },
      { text: "Enter your current password and the new one twice", target: "change-password-form" },
      { text: "Click **Update Password**", target: "change-password-btn" },
    ],
    tip: "Forgot your password? Use “Forgot password” on the sign-in page.",
  },
  {
    id: "reset-pin",
    title: "Changing your portal PIN",
    keywords: ["pin", "change pin", "reset pin", "lock screen", "portal lock"],
    steps: [
      { text: "Open **Settings** in the main menu", route: "/settings", target: { desktop: "nav-settings", mobile: "bottomnav-settings" }, advanceOn: "click" },
      { text: "Choose **Security**", target: "settings-security", advanceOn: "click" },
      { text: "Click **Reset PIN** and confirm. You'll set a new 4-digit PIN the next time you lock the portal", target: "reset-pin-btn" },
    ],
  },
];

/** Shown as chips when the assistant opens. */
export const QUICK_PICK_IDS = ["add-patient", "book-appointment", "add-document", "practice-hours"] as const;

export const guideById = (id: string) => HELP_GUIDES.find((g) => g.id === id);
