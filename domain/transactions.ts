import type { Transaction } from "@/database/schema";

export type TransactionType = "expense" | "income" | "refund" | "transfer" | "balance_adjustment" | "goal_contribution";
export type Direction = "in" | "out";

export function directionFor(type: TransactionType, transferSide?: "source" | "destination"): Direction {
  if (type === "expense") return "out";
  if (type === "transfer") return transferSide === "source" ? "out" : "in";
  if (type === "goal_contribution") return transferSide === "source" ? "out" : "in";
  return "in";
}

export function transactionTypeLabel(type: TransactionType | string): string {
  if (type === "balance_adjustment") return "Balance adjustment";
  if (type === "goal_contribution") return "Goal contribution";
  return type.replace(/^./, (letter) => letter.toUpperCase());
}

export function accountDelta(transaction: Pick<Transaction, "amountPaise" | "direction"> & Partial<Pick<Transaction, "type">>): number {
  if (transaction.type === "goal_contribution") return 0;
  return transaction.direction === "out" ? -transaction.amountPaise : transaction.amountPaise;
}

export function calculateAccountBalance(openingBalancePaise: number, ledger: Array<Pick<Transaction, "amountPaise" | "direction"> & Partial<Pick<Transaction, "type">>>): number {
  return openingBalancePaise + ledger.reduce((sum, item) => sum + accountDelta(item), 0);
}

export function calculateNetWorth(accounts: Array<{ openingBalancePaise: number }>, ledger: Array<Pick<Transaction, "amountPaise" | "direction" | "type">>): number {
  return accounts.reduce((sum, account) => sum + account.openingBalancePaise, 0) + ledger.filter((item) => item.type !== "transfer").reduce((sum, item) => sum + accountDelta(item), 0);
}
