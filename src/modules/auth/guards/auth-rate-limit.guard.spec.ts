import type { ExecutionContext } from '@nestjs/common';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';

describe('AuthRateLimitGuard', () => {
  const context = (ip: string) => ({
    getHandler: () => function login() {},
    switchToHttp: () => ({ getRequest: () => ({ ip }) }),
  }) as unknown as ExecutionContext;

  it('limits repeated requests independently by address', () => {
    const guard = new AuthRateLimitGuard();
    for (let i = 0; i < 20; i++) expect(guard.canActivate(context('127.0.0.1'))).toBe(true);
    expect(() => guard.canActivate(context('127.0.0.1'))).toThrow('Too many requests');
    expect(guard.canActivate(context('127.0.0.2'))).toBe(true);
  });
});
