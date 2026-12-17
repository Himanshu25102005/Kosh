export function parseRupeesToPaise(value: string): number {
  const normalized = value.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) throw new Error("Enter a valid amount with up to two decimal places.");
  const [rupees, paise = ""] = normalized.split(".");
  return Number(rupees) * 100 + Number(paise.padEnd(2, "0"));
}

export function formatINR(paise: number): string {
  const sign = paise < 0 ? "−" : "";
  return `${sign}₹${(Math.abs(paise) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
