const DECIMALS_KEPT_BEFORE_TRUNCATING = 6;

export const formatPrice = (price: number) => {
  const cents = Math.floor(Number((price * 100).toFixed(DECIMALS_KEPT_BEFORE_TRUNCATING)));
  const truncated = cents / 100;
  const formatted = truncated.toFixed(2);
  return formatted.endsWith('.00') ? String(truncated) : formatted;
};
