import { calculateAccountBalance } from "@/domain/transactions";

export type SpendableAccountInput = { id: string; isSpending: number; openingBalancePaise: number; reservedGoalPaise?: number };
export type SpendableLedgerInput = { accountId: string; amountPaise: number; direction: "in" | "out"; type?: string };

export function calculateSpendableTotal(accounts: SpendableAccountInput[], ledger: SpendableLedgerInput[]): number {
  return accounts.filter((account) => account.isSpending === 1).reduce((total, account) => total + calculateAccountBalance(account.openingBalancePaise, ledger.filter((item) => item.accountId === account.id)) - (account.reservedGoalPaise ?? 0), 0);
}
