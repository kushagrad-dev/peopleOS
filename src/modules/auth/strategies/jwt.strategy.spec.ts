import type { ConfigService } from '@nestjs/config';

// Configuration is ESM in the current dependency version. Stub the constructor
// for this isolated unit test; the real module is exercised by the API test.
jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));
import { Role } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.services';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy tenant and session checks', () => {
  const findFirst = jest.fn();
  const strategy = new JwtStrategy(
    { getOrThrow: () => 'isolated-unit-test-secret' } as unknown as ConfigService,
    { inTenant: (_tenant: string, action: (tx: unknown) => unknown) => action({ authSession: { findFirst } }) } as unknown as PrismaService,
  );
  const payload = { sid: 'session-1', sub: 'user-1', tenantId: 'tenant-1', role: 'OWNER', email: 'test@example.com' };

  beforeEach(() => jest.resetAllMocks());

  it('checks session identity and uses the current database role', async () => {
    findFirst.mockResolvedValue({ user: {
      id: payload.sub, tenantId: payload.tenantId, email: payload.email, role: Role.EMPLOYEE, status: 'ACTIVE',
    } });
    const user = await strategy.validate(payload);
    expect(user.role).toBe(Role.EMPLOYEE);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: payload.sid, userId: payload.sub, tenantId: payload.tenantId, revokedAt: null, lastSeen:{gt:expect.any(Date)},
        expiresAt: { gt: expect.any(Date) } },
      include: { user: {include:{tenant:{select:{privilegedMfa:true}}}} },
    });
  });

  it('rejects missing or cross-tenant sessions', async () => {
    findFirst.mockResolvedValue(null);
    await expect(strategy.validate(payload)).rejects.toThrow();
    await expect(strategy.validate({ ...payload, sid: '' })).rejects.toThrow('Invalid session');
  });
});
