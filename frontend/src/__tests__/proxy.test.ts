import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const ORIGIN = "https://app.example.com";
const ROLES = ["practice_admin", "practitioner", "staff", "patient"] as const;
const PAGES = [
  "/practitionerLogin",
  "/patientLogin",
  "/adminLogin",
  "/dashboard",
  "/patients/123",
  "/patient/home",
  "/admin/dashboard",
];

/**
 * Where the guard sends this visitor: the path it redirects to, or null to
 * show the page. `role` is the practice/patient session; "super_admin" means
 * the console's own session, and "both:<role>" means signed in to both.
 */
function cookieFor(role?: string): string | null {
  if (!role) return null;
  if (role === "super_admin") return "admin_token=a";
  if (role.startsWith("both:")) return `admin_token=a; token=t; role=${role.slice(5)}`;
  if (role === "legacy_admin") return "token=t; role=super_admin";
  return `token=t; role=${role}`;
}

function visit(path: string, role?: string): string | null {
  const headers = new Headers();
  const cookie = cookieFor(role);
  if (cookie) headers.set("cookie", cookie);
  const res = proxy(new NextRequest(new URL(path, ORIGIN), { headers }));
  const location = res.headers.get("location");
  return location ? new URL(location).pathname : null;
}

/** Follows redirects to the page finally shown; throws on a loop. */
function land(path: string, role?: string): string {
  const seen = new Set<string>();
  let current = path;
  for (;;) {
    if (seen.has(current)) throw new Error(`redirect loop: ${[...seen, current].join(" -> ")}`);
    seen.add(current);
    const next = visit(current, role);
    if (next === null) return current;
    current = next;
  }
}

describe("proxy route guard", () => {
  it.each(
    [...ROLES, "super_admin", "legacy_admin", ...ROLES.map((r) => `both:${r}`)].flatMap((role) =>
      PAGES.map((page) => [role, page]),
    ),
  )(
    "%s visiting %s never loops",
    (role, page) => {
      expect(() => land(page, role)).not.toThrow();
    },
  );

  it("shows a signed-in super admin the practitioner and patient sign-in forms", () => {
    expect(visit("/practitionerLogin", "super_admin")).toBeNull();
    expect(visit("/patientLogin", "super_admin")).toBeNull();
  });

  it("skips the form for someone already signed in to that portal", () => {
    expect(visit("/adminLogin", "super_admin")).toBe("/admin/dashboard");
    expect(visit("/practitionerLogin", "practitioner")).toBe("/dashboard");
    expect(visit("/practitionerLogin", "practice_admin")).toBe("/dashboard");
    expect(visit("/patientLogin", "patient")).toBe("/patient/home");
  });

  it.each(["practice_admin", "practitioner", "staff"])("lets %s into the practitioner portal", (role) => {
    expect(land("/dashboard", role)).toBe("/dashboard");
  });

  it("keeps both portals signed in side by side", () => {
    expect(land("/admin/dashboard", "both:practitioner")).toBe("/admin/dashboard");
    expect(land("/dashboard", "both:practitioner")).toBe("/dashboard");
    expect(land("/dashboard", "both:practice_admin")).toBe("/dashboard");
    expect(visit("/adminLogin", "both:practitioner")).toBe("/admin/dashboard");
    expect(visit("/practitionerLogin", "both:practitioner")).toBe("/dashboard");
  });

  it("treats a pre-split super-admin session as signed out of both", () => {
    expect(land("/dashboard", "legacy_admin")).toBe("/practitionerLogin");
    expect(land("/admin/dashboard", "legacy_admin")).toBe("/adminLogin");
  });

  it("keeps each portal to its own roles", () => {
    expect(land("/admin/dashboard", "practitioner")).toBe("/adminLogin");
    expect(land("/dashboard", "super_admin")).toBe("/practitionerLogin");
    expect(land("/dashboard", "patient")).toBe("/patient/home");
    expect(land("/patient/home", "practice_admin")).toBe("/dashboard");
  });

  it("opens the site on the practitioner sign-in (no homepage yet)", () => {
    expect(visit("/")).toBe("/practitionerLogin");
    expect(land("/", "practitioner")).toBe("/dashboard");
  });

  describe("portal addresses", () => {
    const at = (url: string, cookie?: string) => {
      const headers = new Headers({ host: new URL(url).host });
      if (cookie) headers.set("cookie", cookie);
      return proxy(new NextRequest(new URL(url), { headers }));
    };
    const where = (res: Response) => res.headers.get("location");
    const rewrite = (res: Response) => res.headers.get("x-middleware-rewrite");

    it("serves each sign-in at the root of its address", () => {
      expect(new URL(rewrite(at("https://admin.example.com/"))!).pathname).toBe("/adminLogin");
      expect(new URL(rewrite(at("https://practice.example.com/"))!).pathname).toBe("/practitionerLogin");
    });

    it("sends someone signed in from the root to their dashboard", () => {
      expect(where(at("https://admin.example.com/", "admin_token=a"))).toBe("https://admin.example.com/dashboard");
      expect(where(at("https://practice.example.com/", "token=t; role=practitioner"))).toBe(
        "https://practice.example.com/dashboard",
      );
    });

    it("moves a page opened on the wrong address", () => {
      expect(where(at("https://practice.example.com/adminLogin"))).toBe("https://admin.example.com/");
      expect(where(at("https://practice.example.com/admin/practices?x=1"))).toBe(
        "https://admin.example.com/practices?x=1",
      );
      expect(where(at("https://practice.example.com/practices"))).toBe("https://admin.example.com/practices");
      expect(where(at("https://admin.example.com/practitionerLogin"))).toBe("https://practice.example.com/");
      expect(where(at("https://admin.example.com/acceptInvite?token=abc"))).toBe(
        "https://practice.example.com/acceptInvite?token=abc",
      );
      expect(where(at("https://admin.example.com/patients/1"))).toBe("https://practice.example.com/patients/1");
    });

    it("still recognises the old practitioner. address", () => {
      expect(new URL(rewrite(at("https://practitioner.example.com/"))!).pathname).toBe("/practitionerLogin");
      expect(where(at("https://practitioner.example.com/adminLogin"))).toBe("https://admin.example.com/");
    });

    it("keeps each sign-in at its clean root address", () => {
      expect(where(at("https://practice.example.com/practitionerLogin"))).toBe("https://practice.example.com/");
      expect(where(at("https://admin.example.com/adminLogin"))).toBe("https://admin.example.com/");
      // The root itself serves the form, so there is no loop.
      expect(where(at("https://practice.example.com/"))).toBeNull();
      expect(where(at("https://admin.example.com/"))).toBeNull();
      // Other hosts keep the paths.
      expect(where(at("https://app.example.com/practitionerLogin"))).toBeNull();
    });

    it("serves the console at clean paths on admin.<domain>", () => {
      // Signed in: /practices is served by the /admin/practices page.
      expect(new URL(rewrite(at("https://admin.example.com/practices", "admin_token=a"))!).pathname).toBe("/admin/practices");
      expect(new URL(rewrite(at("https://admin.example.com/support/123", "admin_token=a"))!).pathname).toBe(
        "/admin/support/123",
      );
      expect(new URL(rewrite(at("https://admin.example.com/dashboard", "admin_token=a"))!).pathname).toBe("/admin/dashboard");
      // Signed out: the sign-in at the root.
      expect(where(at("https://admin.example.com/practices"))).toBe("https://admin.example.com/");
      // Old /admin/* links: the clean path.
      expect(where(at("https://admin.example.com/admin/practices?q=x", "admin_token=a"))).toBe(
        "https://admin.example.com/practices?q=x",
      );
      expect(where(at("https://admin.example.com/admin", "admin_token=a"))).toBe("https://admin.example.com/");
    });

    it("renames /appointmentsPractitioner to /appointments", () => {
      expect(where(at("https://practice.example.com/appointmentsPractitioner?open=1"))).toBe(
        "https://practice.example.com/appointments?open=1",
      );
    });

    it("serves the shared password change on either address", () => {
      expect(where(at("https://admin.example.com/change-password?portal=admin"))).toBeNull();
    });
  });

  it("sends signed-out visitors to the matching sign-in page", () => {
    expect(visit("/dashboard")).toBe("/practitionerLogin");
    expect(visit("/patient/home")).toBe("/patientLogin");
    expect(visit("/admin/dashboard")).toBe("/adminLogin");
    expect(visit("/practitionerLogin")).toBeNull();
  });
});
