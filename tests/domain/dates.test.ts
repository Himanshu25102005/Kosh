import { validateDateKey, validateLocalDateTime } from "@/domain/dates";

describe("transaction dates", () => {
  it("accepts valid historical dates", () => {
    expect(validateDateKey("2026-07-15")).toBe("2026-07-15");
  });
  it("rejects invalid date formats and calendar dates", () => {
    expect(() => validateDateKey("15-07-2026")).toThrow();
    expect(() => validateDateKey("2026-02-31")).toThrow();
  });
  it("validates exact local date and time values", () => {
    expect(validateLocalDateTime("2026-07-15T09:30:00.000")).toBe("2026-07-15T09:30:00.000");
    expect(() => validateLocalDateTime("2026-07-15T25:30:00.000")).toThrow();
  });
});
