export function providerConfig() {
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const origin = process.env.STRIPE_RETURN_ORIGIN;
  const growth = process.env.STRIPE_GROWTH_PRICE,
    scale = process.env.STRIPE_SCALE_PRICE;
  if (
    !key?.startsWith("sk_test_") ||
    !secret?.startsWith("whsec_") ||
    !origin?.startsWith("https://") ||
    !process.env.FRONTEND_ORIGINS?.split(",")
      .map((x) => x.trim())
      .includes(origin) ||
    !growth?.startsWith("price_") ||
    !scale?.startsWith("price_") ||
    growth === scale ||
    process.env.BILLING_SANDBOX_ENABLED === "true"
  )
    return null;
  return {
    key,
    secret,
    back: origin + "/#settings",
    prices: { GROWTH: growth, SCALE: scale },
  };
}
