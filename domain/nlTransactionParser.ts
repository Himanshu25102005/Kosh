import type { Account, Category } from "@/database/schema";
import type { QuickEntryType } from "@/domain/quickEntry";

export type ParsedTransactionResult = {
  rawInput: string;
  type: QuickEntryType;
  amountPaise: number | null;
  amountText: string;
  accountId: string;
  destinationAccountId: string;
  categoryId: string;
  occurredAt: string;
  note: string;
  ambiguousAccounts: Account[];
  ambiguousCategories: Category[];
  missingFields: Array<"amount" | "account" | "destinationAccount" | "category">;
  warnings: string[];
};

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const CATEGORY_SYNONYMS: Record<string, string[]> = {
  food: ["coffee", "tea", "lunch", "dinner", "breakfast", "snack", "restaurant", "swiggy", "zomato", "pizza", "burger"],
  dining: ["coffee", "lunch", "dinner", "breakfast", "restaurant"],
  groceries: ["grocery", "milk", "vegetables", "fruits", "supermarket", "blinkit", "zepto", "instamart"],
  utilities: ["electricity", "water", "gas", "wifi", "internet", "broadband", "bill", "recharge", "mobile"],
  bills: ["electricity", "water", "gas", "wifi", "internet", "broadband", "recharge", "mobile"],
  entertainment: ["netflix", "spotify", "prime", "movie", "cinema", "hotstar", "youtube"],
  subscriptions: ["netflix", "spotify", "prime", "icloud", "youtube"],
  transport: ["uber", "ola", "cab", "auto", "metro", "bus", "train", "petrol", "diesel", "fuel", "parking"],
  shopping: ["amazon", "flipkart", "myntra", "clothes", "shoes", "shopping"],
  salary: ["salary", "payroll", "paycheck", "stipend", "wages"],
  health: ["doctor", "medicine", "pharmacy", "hospital", "clinic", "gym"],
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatLocalDateTime(d: Date): string {
  return `${formatDateKey(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, "0")}`;
}

export function parseIndianAmountToPaise(raw: string): { paise: number | null; error?: string } {
  const cleaned = raw.trim();
  if (!cleaned) return { paise: null };

  // Detect explicit negative amount
  const negativeMatch = cleaned.match(/(?:^|\s)-\s*(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*([kl])?\b/i);
  if (negativeMatch) {
    return { paise: null, error: "Amount must be positive." };
  }

  // Match currency/number with optional k (thousand) or l (lakh) suffix
  const match = cleaned.match(
    /(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*(k|l)?(?:\b|(?=\s|$))/i,
  );
  if (!match) return { paise: null };

  const numStr = match[1].replace(/,/g, "");
  const base = Number(numStr);
  if (!Number.isFinite(base) || base <= 0) {
    return { paise: null, error: "Enter a positive amount." };
  }

  const suffix = (match[2] ?? "").toLowerCase();
  const multiplier = suffix === "k" ? 1000 : suffix === "l" ? 100000 : 1;
  const paise = Math.round(base * multiplier * 100);
  if (paise <= 0) return { paise: null, error: "Enter a positive amount." };

  return { paise };
}

export function parseRelativeDateTime(raw: string, referenceNow = new Date()): string {
  const lower = raw.toLowerCase();
  const target = new Date(referenceNow.getTime());

  if (/\byesterday\b/.test(lower)) {
    target.setDate(target.getDate() - 1);
  } else {
    const lastDayMatch = lower.match(/\blast\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
    if (lastDayMatch) {
      const targetIdx = WEEKDAYS.indexOf(lastDayMatch[1]);
      const currentIdx = target.getDay();
      let diff = currentIdx - targetIdx;
      if (diff <= 0) diff += 7;
      target.setDate(target.getDate() - diff);
    } else {
      const isoMatch = lower.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      if (isoMatch) {
        const [y, m, d] = isoMatch[1].split("-").map(Number);
        target.setFullYear(y, m - 1, d);
      }
    }
  }

  if (/\bthis morning\b|\bmorning\b/.test(lower)) {
    target.setHours(9, 0, 0, 0);
  } else if (/\bafternoon\b/.test(lower)) {
    target.setHours(14, 0, 0, 0);
  } else if (/\bevening\b/.test(lower)) {
    target.setHours(19, 0, 0, 0);
  } else if (/\btonight\b|\bnight\b/.test(lower)) {
    target.setHours(21, 0, 0, 0);
  }

  return formatLocalDateTime(target);
}

function detectType(lower: string): QuickEntryType {
  if (/\b(transfer|transferred|moved|move)\b/.test(lower)) {
    return "transfer";
  }
  if (/\b(received|credited|earned|got\s+paid|salary|refund|income|bonus|deposited)\b/.test(lower)) {
    return "income";
  }
  return "expense";
}

function findMatchingAccounts(phrase: string, activeAccounts: Account[]): Account[] {
  const lower = phrase.trim().toLowerCase();
  if (!lower) return [];
  const exact = activeAccounts.filter((a) => a.name.toLowerCase() === lower);
  if (exact.length > 0) return exact;
  return activeAccounts.filter(
    (a) => lower.includes(a.name.toLowerCase()) || a.name.toLowerCase().includes(lower),
  );
}

function findMatchingCategories(
  lowerInput: string,
  kind: "expense" | "income",
  activeCategories: Category[],
): Category[] {
  const scoped = activeCategories.filter((c) => c.archived === 0 && c.kind === kind);
  if (scoped.length === 0) return [];

  // 1. Direct name match in input
  const direct = scoped.filter((c) => lowerInput.includes(c.name.toLowerCase()));
  if (direct.length > 0) return direct;

  // 2. Synonym match
  const synonymMatches: Category[] = [];
  for (const cat of scoped) {
    const catLower = cat.name.toLowerCase();
    for (const [key, words] of Object.entries(CATEGORY_SYNONYMS)) {
      if (catLower.includes(key) && words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(lowerInput))) {
        synonymMatches.push(cat);
        break;
      }
    }
  }
  return synonymMatches;
}

export function parseNaturalLanguageTransaction(
  input: string,
  accounts: Account[],
  categories: Category[],
  referenceNow = new Date(),
): ParsedTransactionResult {
  const rawInput = input.trim();
  const lower = rawInput.toLowerCase();
  const activeAccounts = accounts.filter((a) => a.archived === 0 && a.systemAccount === 0);
  const type = detectType(lower);
  const occurredAt = parseRelativeDateTime(rawInput, referenceNow);
  const { paise, error: amountError } = parseIndianAmountToPaise(rawInput);

  const warnings: string[] = [];
  if (amountError) warnings.push(amountError);

  let accountId = "";
  let destinationAccountId = "";
  let ambiguousAccounts: Account[] = [];

  if (type === "transfer") {
    const fromTo = lower.match(/\bfrom\s+(.+?)\s+to\s+(.+?)(?:\s+(?:today|yesterday|on|last)\b|$)/i);
    if (fromTo) {
      const fromMatches = findMatchingAccounts(fromTo[1], activeAccounts);
      const toMatches = findMatchingAccounts(fromTo[2], activeAccounts);
      if (fromMatches.length === 1) accountId = fromMatches[0].id;
      else if (fromMatches.length > 1) ambiguousAccounts = fromMatches;

      if (toMatches.length === 1 && toMatches[0].id !== accountId) {
        destinationAccountId = toMatches[0].id;
      } else if (toMatches.length > 1) {
        ambiguousAccounts = toMatches;
      }
    }
  } else {
    const fromMatch = lower.match(
      /\b(?:from|via|using|in|to)\s+([a-z0-9\s]+?)(?:\s+(?:today|yesterday|this|last|on)\b|$)/i,
    );
    if (fromMatch) {
      const matches = findMatchingAccounts(fromMatch[1], activeAccounts);
      if (matches.length === 1) accountId = matches[0].id;
      else if (matches.length > 1) ambiguousAccounts = matches;
    }
    if (!accountId && ambiguousAccounts.length === 0) {
      const directAcc = activeAccounts.filter((a) => lower.includes(a.name.toLowerCase()));
      if (directAcc.length === 1) accountId = directAcc[0].id;
      else if (directAcc.length > 1) ambiguousAccounts = directAcc;
    }
  }

  let categoryId = "";
  let ambiguousCategories: Category[] = [];
  if (type !== "transfer") {
    const catMatches = findMatchingCategories(lower, type, categories);
    if (catMatches.length === 1) categoryId = catMatches[0].id;
    else if (catMatches.length > 1) ambiguousCategories = catMatches;
  }

  // Extract a clean note
  const note = rawInput
    .replace(/\b(?:yesterday|today|this morning|this afternoon|this evening|tonight)\b/gi, "")
    .replace(/\blast\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  const missingFields: ParsedTransactionResult["missingFields"] = [];
  if (!paise) missingFields.push("amount");
  if (!accountId) missingFields.push("account");
  if (type === "transfer" && !destinationAccountId) missingFields.push("destinationAccount");
  if (type !== "transfer" && !categoryId) missingFields.push("category");

  if (ambiguousAccounts.length > 1) {
    warnings.push("Multiple accounts matched — please choose one below.");
  }
  if (ambiguousCategories.length > 1) {
    warnings.push("Multiple categories matched — please choose one below.");
  }

  return {
    rawInput,
    type,
    amountPaise: paise,
    amountText: paise ? (paise / 100).toString() : "",
    accountId,
    destinationAccountId,
    categoryId,
    occurredAt,
    note,
    ambiguousAccounts,
    ambiguousCategories,
    missingFields,
    warnings,
  };
}

