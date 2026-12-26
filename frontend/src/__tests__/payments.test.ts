import { describe, expect, it } from "vitest";
import { formatRupees, parseAmount, periodRange } from "@/lib/payments";

describe("payments", () => {
  it("parses typed amounts", () => {
    expect(parseAmount("1,500")).toBe(1500);
    expect(parseAmount("₹ 99.50")).toBe(99.5);
    for (const bad of ["", "0", "-5", "1.234", "abc", "10000001"]) expect(parseAmount(bad)).toBeNull();
  });

  it("formats rupees, with paise only when present", () => {
    expect(formatRupees(150000)).toBe("₹1,50,000");
    expect(formatRupees(99.5)).toBe("₹99.50");
  });

  it("covers the whole local day and month", () => {
    const now = new Date(2026, 11, 31, 18);
    expect(periodRange("today", now)).toEqual({
      from: new Date(2026, 11, 31).toISOString(),
      to: new Date(2027, 0, 1).toISOString(),
    });
    expect(periodRange("month", now).to).toBe(new Date(2027, 0, 1).toISOString());
    expect(periodRange("all", now)).toEqual({});
  });
});
