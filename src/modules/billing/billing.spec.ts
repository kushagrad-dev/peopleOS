import { UnauthorizedException } from '@nestjs/common';
import { SubscriptionPlan, SubscriptionStatus } from '@prisma/client';
import { signEvent, verifyEvent } from './billing-signature';
import { effectivePlan, PLAN_LIMITS, requireSeat } from './entitlements';
import { sandboxEnabled } from './billing.service';
import type { Prisma } from '@prisma/client';

describe('billing sandbox and seat entitlement', () => {
  const body = Buffer.from('{"event":"synthetic"}');
  const secret = 'synthetic-secret-only-for-tests-123456';
  const now = Date.now();
  const timestamp = String(Math.floor(now / 1000));
  it('accepts a signed event and rejects tampering and expiry', () => {
    const signature = signEvent(body, timestamp, secret);
    expect(() => verifyEvent(body, timestamp, signature, secret, now)).not.toThrow();
    expect(() => verifyEvent(Buffer.from('changed'), timestamp, signature, secret, now)).toThrow(UnauthorizedException);
    expect(() => verifyEvent(body, timestamp, signature, secret, now + 301000)).toThrow(UnauthorizedException);
  });
  it('falls back to Starter for cancelled or past-due plans', () => {
    expect(effectivePlan(SubscriptionPlan.SCALE, SubscriptionStatus.PAST_DUE)).toBe(SubscriptionPlan.STARTER);
    expect(effectivePlan(SubscriptionPlan.GROWTH, SubscriptionStatus.CANCELLED)).toBe(SubscriptionPlan.STARTER);
  });
  it('enforces the limit before creating a new active employee', async () => {
    const tx = { $queryRaw: jest.fn().mockResolvedValue([{ count: 0 }]), subscription: { findUnique: jest.fn().mockResolvedValue(null) },
      employee: { count: jest.fn().mockResolvedValue(PLAN_LIMITS.STARTER) } } as unknown as Prisma.TransactionClient;
    await expect(requireSeat(tx, 'tenant')).rejects.toThrow('Workspace employee seat limit reached');
  });
  it('disables synthetic plan changes in production', () => {
    const old = process.env;
    try {
      process.env = { ...old, NODE_ENV: 'production', BILLING_SANDBOX_ENABLED: 'true', BILLING_SANDBOX_SECRET: secret };
      expect(sandboxEnabled()).toBe(false);
    } finally { process.env = old; }
  });
});

import { statusOf } from './provider';
import { providerConfig } from './provider-config';
it('does not grant active access to paused or unpaid subscriptions',()=>{
  expect(statusOf('trialing')).toBe('ACTIVE');
  expect(statusOf('canceled')).toBe('CANCELLED');
  for (const state of ['unpaid','paused','past_due','unknown'])expect(statusOf(state)).toBe('PAST_DUE');
});
it('ignores live credentials for the test checkout',()=>{
 const saved=process.env;
 try{
 process.env={...saved,STRIPE_SECRET_KEY:'sk_live_placeholder',STRIPE_WEBHOOK_SECRET:'whsec_test',STRIPE_RETURN_ORIGIN:'https://example.test',FRONTEND_ORIGINS:'https://example.test',STRIPE_GROWTH_PRICE:'price_a',STRIPE_SCALE_PRICE:'price_b',BILLING_SANDBOX_ENABLED:'false'};
 expect(providerConfig()).toBeNull();
 process.env.STRIPE_SECRET_KEY='sk_test_placeholder';
 expect(providerConfig()?.prices.GROWTH).toBe('price_a');
 }finally{process.env=saved}
});
