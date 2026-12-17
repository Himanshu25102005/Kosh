import type { Account, Category } from "@/database/schema";
import { parseRupeesToPaise } from "@/domain/money";

export type QuickEntryType = "expense" | "income" | "transfer";

export type QuickEntryDefaults = {
  lastAccountByType: Partial<Record<QuickEntryType, string>>;
  recentCategoriesByType: Partial<Record<"expense" | "income", string[]>>;
};

export type QuickEntryDraft = {
  type: QuickEntryType;
  amountText: string;
  accountId: string;
  destinationAccountId?: string;
  categoryId?: string;
  note?: string;
};

export type ValidatedQuickEntry = {
  type: QuickEntryType;
  amountPaise: number;
  accountId: string;
  destinationAccountId?: string;
  categoryId: string | null;
  note: string;
};

export function resolveSmartAccounts(
  type: QuickEntryType,
  accounts: Account[],
  defaults: QuickEntryDefaults,
): { accountId: string; destinationAccountId: string } {
  const active = accounts.filter((a) => a.archived === 0 && a.systemAccount === 0);
  if (active.length === 0) {
    return { accountId: "", destinationAccountId: "" };
  }

  const preferredId = defaults.lastAccountByType[type];
  const preferredValid = active.find((a) => a.id === preferredId);
  const fallbackSource =
    type === "expense"
      ? active.find((a) => a.isSpending === 1) ?? active[0]
      : active[0];

  const accountId = preferredValid?.id ?? fallbackSource.id;

  if (type !== "transfer") {
    return { accountId, destinationAccountId: "" };
  }

  const other = active.find((a) => a.id !== accountId);
  return {
    accountId,
    destinationAccountId: other?.id ?? "",
  };
}

export function resolveOrderedCategories(
  type: QuickEntryType,
  categories: Category[],
  defaults: QuickEntryDefaults,
): { categories: Category[]; defaultCategoryId: string } {
  if (type === "transfer") {
    return { categories: [], defaultCategoryId: "" };
  }

  const activeForKind = categories.filter(
    (c) => c.archived === 0 && c.kind === type,
  );
  if (activeForKind.length === 0) {
    return { categories: [], defaultCategoryId: "" };
  }

  const recentIds = defaults.recentCategoriesByType[type] ?? [];
  const recentSet = new Set(recentIds);

  const recent = recentIds
    .map((id) => activeForKind.find((c) => c.id === id))
    .filter((c): c is Category => Boolean(c));

  const rest = activeForKind.filter((c) => !recentSet.has(c.id));
  const ordered = [...recent, ...rest];

  return {
    categories: ordered,
    defaultCategoryId: recent[0]?.id ?? ordered[0].id,
  };
}

export function recordQuickEntryDefault(
  current: QuickEntryDefaults,
  entry: {
    type: QuickEntryType;
    accountId: string;
    categoryId?: string | null;
  },
): QuickEntryDefaults {
  const nextAccounts: Partial<Record<QuickEntryType, string>> = {
    ...current.lastAccountByType,
    [entry.type]: entry.accountId,
  };

  const nextCategories = { ...current.recentCategoriesByType };
  if ((entry.type === "expense" || entry.type === "income") && entry.categoryId) {
    const prevList = nextCategories[entry.type] ?? [];
    nextCategories[entry.type] = [
      entry.categoryId,
      ...prevList.filter((id) => id !== entry.categoryId),
    ].slice(0, 6);
  }

  return {
    lastAccountByType: nextAccounts,
    recentCategoriesByType: nextCategories,
  };
}

export function validateQuickEntry(
  draft: QuickEntryDraft,
  accounts: Account[],
  categories: Category[],
): ValidatedQuickEntry {
  const amountPaise = parseRupeesToPaise(draft.amountText);
  if (amountPaise <= 0) {
    throw new Error("Enter a positive amount.");
  }

  const activeAccounts = accounts.filter((a) => a.archived === 0 && a.systemAccount === 0);
  const source = activeAccounts.find((a) => a.id === draft.accountId);
  if (!source) {
    throw new Error("Choose an active account.");
  }

  if (draft.type === "transfer") {
    const dest = activeAccounts.find((a) => a.id === draft.destinationAccountId);
    if (!dest) {
      throw new Error("Choose an active destination account.");
    }
    if (dest.id === source.id) {
      throw new Error("Choose two different accounts for a transfer.");
    }
    return {
      type: "transfer",
      amountPaise,
      accountId: source.id,
      destinationAccountId: dest.id,
      categoryId: null,
      note: (draft.note ?? "").trim(),
    };
  }

  let categoryId: string | null = null;
  if (draft.categoryId) {
    const validCategory = categories.find(
      (c) => c.id === draft.categoryId && c.archived === 0 && c.kind === draft.type,
    );
    if (!validCategory) {
      throw new Error("Choose an active category.");
    }
    categoryId = validCategory.id;
  }

  return {
    type: draft.type,
    amountPaise,
    accountId: source.id,
    categoryId,
    note: (draft.note ?? "").trim(),
  };
}

