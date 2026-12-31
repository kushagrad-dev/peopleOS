
import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { PrismaService } from '../../prisma/prisma.services';
import { JwtService } from '@nestjs/jwt';
import { EmployeeStatus, Role, UserStatus } from '@prisma/client';
import { createHash } from 'crypto';

describe('AuthService', () => {
  let service: AuthService;

  const txMock = {
    auditEvent: { create: jest.fn() },
    $queryRaw: jest.fn().mockResolvedValue([{ count: 0 }]),
    subscription: { findUnique: jest.fn() },
    invitation: { updateMany: jest.fn() },
    user: { create: jest.fn() },
    employee: {
      findFirst: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
  };

  const prismaMock = {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    invitation: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    authSession: { create: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn() },
    inTenant: jest.fn(),
    byInvitation: jest.fn(),
    bySession: jest.fn(),
  };

  const jwtMock = { signAsync: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    txMock.$queryRaw.mockResolvedValue([{ count: 0 }]);
    txMock.employee.count.mockResolvedValue(0);
    txMock.subscription.findUnique.mockResolvedValue(null);

    txMock.employee.findFirst.mockResolvedValue(null);
    txMock.employee.updateMany.mockResolvedValue({ count: 1 });
    txMock.employee.create.mockResolvedValue({ id: 'employee-1' });

    prismaMock.inTenant.mockImplementation((_tenant, callback) => callback({
      ...txMock,
      user: { ...prismaMock.user, ...txMock.user },
      invitation: { ...prismaMock.invitation, ...txMock.invitation },
      authSession: prismaMock.authSession,
    }));
    prismaMock.byInvitation.mockImplementation((_hash, callback) => callback(prismaMock));
    prismaMock.bySession.mockImplementation((_hash, callback) => callback(prismaMock));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: JwtService, useValue: jwtMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('register', () => {
    it('should reject an invalid invitation token', async () => {
      prismaMock.invitation.findUnique.mockResolvedValue(null);

      await expect(
        service.register({
          invitationToken: 'invalid-token',
          password: 'Password123',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject an already accepted invitation', async () => {
      prismaMock.invitation.findUnique.mockResolvedValue({
        id: 'inv-1',
        acceptedAt: new Date(),
        expiresAt: new Date(Date.now() + 86400000),
      });

      await expect(
        service.register({
          invitationToken: 'used-token',
          password: 'Password123',
        }),
      ).rejects.toThrow('This invitation has already been used');
    });

    it('should reject an expired invitation', async () => {
      prismaMock.invitation.findUnique.mockResolvedValue({
        id: 'inv-2',
        acceptedAt: null,
        expiresAt: new Date(Date.now() - 86400000),
      });

      await expect(
        service.register({
          invitationToken: 'expired-token',
          password: 'Password123',
        }),
      ).rejects.toThrow('This invitation has expired');
    });

    it('should reject a password shorter than 8 characters', async () => {
      await expect(
        service.register({
          invitationToken: 'valid-token',
          password: 'short',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(prismaMock.invitation.findUnique).not.toHaveBeenCalled();
    });

    it('should register and create an employee profile when none exists', async () => {
      const token = 'test-invitation-token';

      const invitation = {
        id: 'inv-3',
        tenantId: 'tenant-1',
        fullName: 'Test Employee',
        email: 'employee@example.com',
        role: Role.EMPLOYEE,
        acceptedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      };

      prismaMock.invitation.findUnique.mockResolvedValue(invitation);
      txMock.invitation.updateMany.mockResolvedValue({ count: 1 });

      txMock.user.create.mockResolvedValue({
        id: 'user-1',
        tenantId: invitation.tenantId,
        fullName: invitation.fullName,
        email: invitation.email,
        role: invitation.role,
        status: UserStatus.ACTIVE,
        createdAt: new Date(),
      });

      const result = await service.register({
        invitationToken: token,
        password: 'SecurePassword123',
      });

      expect(prismaMock.invitation.findUnique).toHaveBeenCalledWith({
        where: {
          tokenHash: createHash('sha256').update(token).digest('hex'),
        },
      });

      expect(txMock.invitation.updateMany).toHaveBeenCalled();
      
      const createCall = txMock.user.create.mock.calls[0][0];

      expect(createCall.data.tenantId).toBe(invitation.tenantId);
      expect(createCall.data.email).toBe(invitation.email);
      expect(createCall.data.role).toBe(Role.EMPLOYEE);
      expect(createCall.data.status).toBe(UserStatus.ACTIVE);
      expect(createCall.data.passwordHash).not.toBe('SecurePassword123');

      expect(txMock.employee.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: invitation.tenantId,
          userId: 'user-1',
          fullName: invitation.fullName,
          workEmail: invitation.email,
          status: EmployeeStatus.ACTIVE,
        }),
      });

      expect(result.user.id).toBe('user-1');
    });

    it('should link an existing unlinked employee profile', async () => {
      const invitation = {
        id: 'inv-5',
        tenantId: 'tenant-1',
        fullName: 'Existing Employee',
        email: 'existing@example.com',
        role: Role.EMPLOYEE,
        acceptedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      };

      prismaMock.invitation.findUnique.mockResolvedValue(invitation);
      txMock.invitation.updateMany.mockResolvedValue({ count: 1 });
      txMock.user.create.mockResolvedValue({ id: 'user-5' });

      txMock.employee.findFirst.mockResolvedValue({
        id: 'employee-5',
        userId: null,
      });

      const result = await service.register({
        invitationToken: 'existing-profile-token',
        password: 'SecurePassword123',
      });

      expect(txMock.employee.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'employee-5',
          tenantId: 'tenant-1',
          userId: null,
          archivedAt: null,
          status: { not: EmployeeStatus.EXITED },
        },
        data: { userId: 'user-5' },
      });

      expect(txMock.employee.create).not.toHaveBeenCalled();
      expect(result.user.id).toBe('user-5');
    });

    it('should reject linking an employee profile already connected to another user', async () => {
      prismaMock.invitation.findUnique.mockResolvedValue({
        id: 'inv-6',
        tenantId: 'tenant-1',
        fullName: 'Existing Employee',
        email: 'existing@example.com',
        role: Role.EMPLOYEE,
        acceptedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      });

      txMock.invitation.updateMany.mockResolvedValue({ count: 1 });
      txMock.user.create.mockResolvedValue({ id: 'user-6' });

      txMock.employee.findFirst.mockResolvedValue({
        id: 'employee-6',
        userId: 'another-user',
      });

      await expect(
        service.register({
          invitationToken: 'already-linked-token',
          password: 'SecurePassword123',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject registration if invitation was claimed concurrently', async () => {
      prismaMock.invitation.findUnique.mockResolvedValue({
        id: 'inv-4',
        tenantId: 'tenant-1',
        fullName: 'Test Employee',
        email: 'employee@example.com',
        role: Role.EMPLOYEE,
        acceptedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
      });

      txMock.invitation.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.register({
          invitationToken: 'race-token',
          password: 'SecurePassword123',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(txMock.user.create).not.toHaveBeenCalled();
      expect(txMock.employee.create).not.toHaveBeenCalled();
    });
  });

  describe('sessions', () => {
    const user = {
      id: 'user-1', tenantId: 'tenant-1', email: 'employee@example.com',
      fullName: 'Test Employee', role: Role.EMPLOYEE, status: UserStatus.ACTIVE,
    };
    const token = 'a'.repeat(64);
    const session = {
      id: 'session-1', tenantId: user.tenantId, userId: user.id,
      user, expiresAt: new Date(Date.now() + 60000), revokedAt: null,
    };

    it('rotates a refresh token using a conditional tenant-scoped update', async () => {
      prismaMock.authSession.findUnique.mockResolvedValue(session);
      prismaMock.authSession.updateMany.mockResolvedValue({ count: 1 });
      jwtMock.signAsync.mockResolvedValue('access-token');
      const result = await service.refresh(token);
      expect(result.refreshToken).not.toBe(token);
      expect(result.response.accessToken).toBe('access-token');
      expect(prismaMock.authSession.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          id: session.id, tenantId: user.tenantId, userId: user.id,
          tokenHash: createHash('sha256').update(token).digest('hex'), revokedAt: null,
        }),
        data: { lastSeen:expect.any(Date), tokenHash: createHash('sha256').update(result.refreshToken).digest('hex') },
      });
      expect(jwtMock.signAsync).toHaveBeenCalledWith(expect.objectContaining({ sid: session.id }));
    });

    it('rejects a concurrent refresh after the token was consumed', async () => {
      prismaMock.authSession.findUnique.mockResolvedValue(session);
      prismaMock.authSession.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.refresh(token)).rejects.toThrow('Session expired');
    });

    it('rejects expired, revoked and suspended sessions', async () => {
      for (const invalid of [
        { ...session, expiresAt: new Date(0) },
        { ...session, revokedAt: new Date() },
        { ...session, user: { ...user, status: UserStatus.SUSPENDED } },
      ]) {
        prismaMock.authSession.findUnique.mockResolvedValue(invalid);
        await expect(service.refresh(token)).rejects.toThrow('Session expired');
      }
      expect(prismaMock.authSession.updateMany).not.toHaveBeenCalled();
    });

    it('revokes the session matching the hashed refresh token on logout', async () => {
      prismaMock.authSession.findUnique.mockResolvedValue(session);
      await service.logout(token);
      expect(prismaMock.authSession.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: createHash('sha256').update(token).digest('hex'), tenantId: session.tenantId, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('createInvitation', () => {
    it('should prevent employees from inviting users', async () => {
      await expect(
        service.createInvitation(
          {
            userId: 'user-1',
            tenantId: 'tenant-1',
            role: Role.EMPLOYEE,
          },
          {
            fullName: 'New Employee',
            email: 'new@example.com',
            role: Role.EMPLOYEE,
          },
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
