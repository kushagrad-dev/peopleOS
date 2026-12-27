import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.services';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy tenant and session checks', () => {
  const findFirst = jest.fn();
  const strategy = new JwtStrategy(
    new ConfigService({ JWT_SECRET: 'isolated-unit-test-secret' }),
    { authSession: { findFirst } } as unknown as PrismaService,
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
      where: { id: payload.sid, userId: payload.sub, tenantId: payload.tenantId, revokedAt: null,
        expiresAt: { gt: expect.any(Date) } },
      include: { user: true },
    });
  });

  it('rejects missing or cross-tenant sessions', async () => {
    findFirst.mockResolvedValue(null);
    await expect(strategy.validate(payload)).rejects.toThrow();
    await expect(strategy.validate({ ...payload, sid: '' })).rejects.toThrow('Invalid session');
  });
});
