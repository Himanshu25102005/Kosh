export const MASKED_AMOUNT = "₹••••";

export type FormatAmountOptions = {
  showDecimals?: boolean;
  signed?: boolean;
};

/**
 * Formats integer paise as Indian Rupees, or returns the standard masked string
 * when balances are hidden. Never mutates underlying numeric values.
 */
export function formatDisplayAmount(
  paise: number,
  hidden: boolean,
  options: FormatAmountOptions = {},
): string {
  if (hidden) {
    return MASKED_AMOUNT;
  }
  const { showDecimals = true, signed = false } = options;
  const prefix = paise < 0 ? "−" : signed && paise > 0 ? "+" : "";
  const rupees = Math.abs(paise) / 100;
  const formatted = rupees.toLocaleString("en-IN", {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return `${prefix}₹${formatted}`;
}

export function getAmountAccessibilityLabel(
  paise: number,
  hidden: boolean,
  labelPrefix?: string,
): string {
  const valueText = hidden ? "Hidden balance" : formatDisplayAmount(paise, false);
  return labelPrefix ? `${labelPrefix}: ${valueText}` : valueText;
}

/**
 * Masks explicit currency amounts (e.g. ₹5,000, Rs 350, INR 1200) inside free-form text
 * when global balance visibility is hidden.
 */
export function maskSensitiveAmountsInText(text: string, hidden: boolean): string {
  if (!hidden) return text;
  return text.replace(
    /(?:₹|rs\.?|inr)\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*[kl])?/gi,
    MASKED_AMOUNT,
  );
}

