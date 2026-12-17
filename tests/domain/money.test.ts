import { formatINR, parseRupeesToPaise } from "@/domain/money";

describe("money", () => {
  it("stores rupees as exact paise", () => {
    expect(parseRupeesToPaise("1,250.50")).toBe(125050);
    expect(formatINR(125050)).toBe("₹1,250.50");
  });
  it("rejects more than two decimal places", () => {
    expect(() => parseRupeesToPaise("10.123")).toThrow();
  });
});
