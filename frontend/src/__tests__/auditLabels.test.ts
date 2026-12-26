import { describe, expect, it } from "vitest";
import { auditDetail, auditLabel } from "@/lib/superadmin/auditLabels";

describe("audit labels", () => {
  it("names known actions and derives the rest", () => {
    expect(auditLabel("patient.created")).toBe("Added a patient");
    expect(auditLabel("progress_note.created")).toBe("Added progress note");
    expect(auditLabel("subscription.plan_changed")).toBe("Subscription plan changed");
  });

  it("describes a status change and the changed fields", () => {
    expect(auditDetail({ metadata: { status: "checked_in", fields: ["phoneNo"] } })).toBe(
      "Status: checked in · Changed: phone no",
    );
    expect(auditDetail({ metadata: {} })).toBe("");
  });
});
