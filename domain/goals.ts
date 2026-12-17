import { validateDateKey } from "@/domain/dates";

export type GoalStatus = "active" | "completed" | "archived";

export type GoalMetrics = {
  contributedPaise: number;
  remainingPaise: number;
  progressRatio: number;
  monthsRemaining: number;
  requiredMonthlyPaise: number;
  isOverdue: boolean;
  effectiveStatus: GoalStatus;
};

function dateToDayNumber(dateKey: string): number {
  const valid = validateDateKey(dateKey);
  return Math.floor(Date.parse(`${valid}T12:00:00Z`) / 86_400_000);
}

export function monthsRemainingUntil(today: string, deadline?: string | null): number {
  if (!deadline) return 0;
  const todayKey = validateDateKey(today);
  const deadlineKey = validateDateKey(deadline);
  if (dateToDayNumber(deadlineKey) < dateToDayNumber(todayKey)) return 0;
  const [todayYear, todayMonth] = todayKey.split("-").map(Number);
  const [deadlineYear, deadlineMonth] = deadlineKey.split("-").map(Number);
  return Math.max(1, (deadlineYear - todayYear) * 12 + deadlineMonth - todayMonth + 1);
}

export function calculateGoalMetrics(targetAmountPaise: number, contributionAmountsPaise: number[], deadline: string | null | undefined, today: string, plannedMonthlyPacePaise?: number | null): GoalMetrics {
  if (!Number.isInteger(targetAmountPaise) || targetAmountPaise <= 0) throw new Error("Goal target must be a positive integer number of paise.");
  const contributedPaise = contributionAmountsPaise.reduce((sum, amount) => sum + amount, 0);
  const remainingPaise = Math.max(0, targetAmountPaise - contributedPaise);
  const progressRatio = Math.min(1, Math.max(0, contributedPaise / targetAmountPaise));
  const monthsRemaining = deadline ? monthsRemainingUntil(today, deadline) : 0;
  const requiredMonthlyPaise = remainingPaise === 0 ? 0 : plannedMonthlyPacePaise && plannedMonthlyPacePaise > 0 ? plannedMonthlyPacePaise : monthsRemaining === 0 ? 0 : Math.ceil(remainingPaise / monthsRemaining);
  return { contributedPaise, remainingPaise, progressRatio, monthsRemaining, requiredMonthlyPaise, isOverdue: Boolean(deadline) && remainingPaise > 0 && monthsRemaining === 0, effectiveStatus: remainingPaise === 0 ? "completed" : "active" };
}
