/** Shopify fee passed on to the club, as a percent of the products (always charged). TGF can
 * change it with TRANSACTION_FEE_PERCENT in Vercel. */
export function transactionFeePercent(): number {
  const v = Number(process.env.TRANSACTION_FEE_PERCENT ?? "3.7");
  return Number.isFinite(v) && v >= 0 && v <= 20 ? v : 3.7;
}
