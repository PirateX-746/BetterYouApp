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
  /** If the question contains any of these words, this guide isn't the answer
   *  (e.g. "reset a *patient's* password" is not "Changing your password"). */
  excludes?: string[];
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
    excludes: ["delete", "remove"],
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
    excludes: ["delete", "remove"],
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
    excludes: ["patient", "client"],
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
    keywords: ["pin", "change pin", "reset pin", "forgot pin", "new pin"],
    excludes: ["patient", "client"],
    steps: [
      { text: "Open **Settings** in the main menu", route: "/settings", target: { desktop: "nav-settings", mobile: "bottomnav-settings" }, advanceOn: "click" },
      { text: "Choose **Security**", target: "settings-security", advanceOn: "click" },
      { text: "Click **Reset PIN** and confirm. You'll set a new 4-digit PIN the next time you lock the portal", target: "reset-pin-btn" },
    ],
  },
  {
    id: "find-patient",
    title: "Finding a patient",
    keywords: ["find patient", "search patient", "look up patient", "where is patient", "locate patient", "patient list", "all patients"],
    steps: [
      { text: "Open **Patients** in the main menu", route: "/patients", target: { desktop: "nav-patients", mobile: "bottomnav-patients" }, advanceOn: "click" },
      { text: "Type their name in the search box at the top", target: '[placeholder="Search patients…"]' },
      { text: "Click their name to open their record", target: "patients-table" },
    ],
  },
  {
    id: "view-appointments",
    title: "Viewing past or upcoming appointments",
    keywords: ["see appointments", "view appointments", "past appointments", "previous appointments", "upcoming appointments", "last week", "next week", "next month", "calendar", "month view", "day view", "week view", "today appointments"],
    steps: [
      { text: "Open **Appointments** in the main menu", route: "/appointments", target: { desktop: "nav-appointments", mobile: "bottomnav-appointments" }, advanceOn: "click" },
      { text: "Use the **‹ ›** arrows to go back or forward. **Today** brings you back to now", target: ".fc-prev-button" },
      { text: "Switch between **Month**, **Week** and **Day** to see more or less at once", target: ".fc-dayGridMonth-button" },
    ],
    tip: "One patient's appointments are also on their record, in the Appointments tab.",
  },
  {
    id: "mark-completed",
    title: "Marking an appointment completed or no-show",
    keywords: ["mark completed", "complete appointment", "finish session", "session done", "no show", "didnt show", "did not come", "missed appointment", "attended", "appointment status"],
    steps: [
      { text: "Open **Appointments** in the main menu", route: "/appointments", target: { desktop: "nav-appointments", mobile: "bottomnav-appointments" }, advanceOn: "click" },
      { text: "Click the appointment on the calendar", target: "appointments-calendar" },
      { text: "Under **Status**, click **Mark completed**, or **No-show** if they didn't come", target: 'section[aria-label="Session status"]' },
    ],
    tip: "These buttons appear once the session's start time has passed.",
  },
  {
    id: "session-assessment",
    title: "Starting a session assessment",
    keywords: ["assessment", "session assessment", "start assessment", "fill assessment", "questionnaire", "evaluate session", "assess patient"],
    steps: [
      { text: "Open **Appointments** in the main menu", route: "/appointments", target: { desktop: "nav-appointments", mobile: "bottomnav-appointments" }, advanceOn: "click" },
      { text: "Click the session's appointment on the calendar", target: "appointments-calendar" },
      { text: "Under **Status**, click **Session assessment**", target: "session-assessment-btn", advanceOn: "click" },
      { text: "Answer the questions, then submit the assessment when you're done" },
    ],
    tip: "The button appears once the session has started. All assessments are also under Assessments in the main menu.",
  },
  {
    id: "print-summary",
    title: "Printing a patient summary",
    keywords: ["print", "print summary", "print patient", "patient summary", "summary pdf", "save pdf", "printout"],
    steps: [
      ...OPEN_PATIENT,
      { text: "Click the printer icon at the top right of their record", target: '[aria-label="Print summary"]' },
    ],
    tip: "To keep a copy as a file, choose “Save as PDF” in the print window.",
  },
  {
    id: "dark-mode",
    title: "Switching between light and dark mode",
    keywords: ["dark mode", "light mode", "theme", "night mode", "appearance", "too bright", "black background", "colors"],
    steps: [
      { text: "Click the sun or moon icon at the top of the screen", target: '[aria-label="Toggle theme"]' },
    ],
    tip: "For more choices, such as following your device's setting, go to Settings → Appearance.",
  },
  {
    id: "contact-support",
    title: "Contacting support",
    keywords: ["support", "contact support", "help desk", "raise ticket", "support ticket", "report problem", "report bug", "not working", "broken", "error", "bug", "crash", "talk to support", "customer service", "complaint", "contact you"],
    steps: [
      { text: "Open **Help & Support** in the main menu", route: "/support", target: { desktop: "nav-support", mobile: "bottomnav-support" }, advanceOn: "click" },
      { text: "Click **Raise a ticket**", target: "raise-ticket-btn", advanceOn: "click" },
      { text: "Describe the problem, then click **Send ticket**", target: "#new-ticket-form" },
    ],
    tip: "Replies appear in Help & Support, and the bell at the top lights up when support answers.",
  },
  {
    id: "notifications",
    title: "Checking your notifications",
    keywords: ["notification", "alerts", "bell", "updates", "whats new", "recent activity", "missed messages"],
    steps: [
      { text: "Click the bell at the top of the screen to see recent updates", target: '[aria-label="Notifications"]' },
    ],
  },
  {
    id: "patient-emails",
    title: "Turning appointment emails to patients on or off",
    keywords: ["emails to patients", "patient emails", "appointment emails", "reminder emails", "email reminders", "stop emails", "send emails", "confirmation email"],
    steps: [
      { text: "Open **Settings** in the main menu", route: "/settings", target: { desktop: "nav-settings", mobile: "bottomnav-settings" }, advanceOn: "click" },
      { text: "Choose **Notifications**", target: "settings-notifications", advanceOn: "click" },
      { text: "Use the **Emails to patients** switch", target: '[aria-label="Emails to patients"]' },
    ],
    tip: "Patients only get emails if their record has an email address.",
  },
  {
    id: "profile",
    title: "Updating your profile and photo",
    keywords: ["profile", "my profile", "profile photo", "picture", "avatar", "my name", "my details", "change photo", "my email", "my phone"],
    excludes: ["patient", "client"],
    steps: [
      { text: "Open **Settings** in the main menu", route: "/settings", target: { desktop: "nav-settings", mobile: "bottomnav-settings" }, advanceOn: "click" },
      { text: "Choose **Profile**", target: "settings-profile", advanceOn: "click" },
      { text: "Click **Change photo** to pick a new picture, or edit your details below", target: "change-photo-btn" },
      { text: "Click **Save Changes**", target: "profile-save-btn" },
    ],
  },
  {
    id: "medication-library",
    title: "Adding medications to your library",
    keywords: ["medication library", "medications list", "medication list", "medications page", "drug list", "common medications", "save medication"],
    steps: [
      { text: "Open **Medications** in the main menu", route: "/medications", target: { desktop: "nav-medications", mobile: "bottomnav-medications" }, advanceOn: "click" },
      { text: "Click **Add medication**", target: "add-library-medication-btn", advanceOn: "click" },
      { text: "Fill in the details and click **Add medication** to save" },
    ],
    tip: "Medications in your library can then be recorded quickly on a patient's Care Plan.",
  },
  {
    id: "lock-portal",
    title: "Locking the portal",
    keywords: ["lock", "lock portal", "lock screen", "step away", "privacy", "hide screen", "leave desk"],
    steps: [
      { text: "Click the lock icon (**Lock**) at the top right. Unlock it again with your 4-digit PIN", target: '[aria-label="Lock portal"]' },
    ],
  },
];

/** Shown as chips when the assistant opens. */
export const QUICK_PICK_IDS = ["add-patient", "book-appointment", "add-document", "practice-hours"] as const;

export const guideById = (id: string) => HELP_GUIDES.find((g) => g.id === id);
