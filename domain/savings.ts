import { calculateAccountBalance } from "@/domain/transactions";

export type SavingsAccountInput = { id: string; isSavings: number; openingBalancePaise: number };
export type SavingsLedgerInput = { accountId: string; amountPaise: number; direction: "in" | "out"; type?: string };

export function calculateSavingsTotal(accounts: SavingsAccountInput[], ledger: SavingsLedgerInput[], goalSavedPaise: number): number {
  if (!Number.isInteger(goalSavedPaise) || goalSavedPaise < 0) throw new Error("Saved goal amount cannot be negative.");
  const savingsBalance = accounts.filter((account) => account.isSavings === 1).reduce((total, account) => total + calculateAccountBalance(account.openingBalancePaise, ledger.filter((item) => item.accountId === account.id)), 0);
  return savingsBalance + goalSavedPaise;
}
