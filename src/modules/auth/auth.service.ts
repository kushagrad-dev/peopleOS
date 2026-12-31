import { checkPassword, idleCutoff, needsEnrollment } from './password-policy';
import { deliver, remind } from './mail';
import { verifyCode } from './account-security';
import { lockWorkspace } from '../../prisma/workspace';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';


import {
  EmployeeStatus,
  Prisma,
  Role,
  UserStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.services';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { lockSeats, requireSeat } from '../billing/entitlements';
import { recordAudit } from '../audit/audit-event';
import { SESSION_TTL_MS } from './session.config';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  // CREATE AN INVITATION
  async createInvitation(
    inviter: {
      userId: string;
      tenantId: string;
      role: Role;
    },
    body: {
      fullName: string;
      email: string;
      role: Role;
    },
  ) {
    const { fullName, email, role } = body;

    if (!fullName?.trim() || !email?.trim() || !role) {
      throw new BadRequestException('All fields are required');
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Define which roles each inviter can assign.
    const allowedRoles: Record<Role, Role[]> = {
      OWNER: [
        Role.ADMIN,
        Role.HR_MANAGER,
        Role.MANAGER,
        Role.EMPLOYEE,
      ],
      ADMIN: [
        Role.HR_MANAGER,
        Role.MANAGER,
        Role.EMPLOYEE,
      ],
      HR_MANAGER: [
        Role.MANAGER,
        Role.EMPLOYEE,
      ],
      MANAGER: [],
      EMPLOYEE: [],
    };

    if (!allowedRoles[inviter.role]?.includes(role)) {
      throw new ForbiddenException(
        'You are not allowed to invite users with this role',
      );
    }

    const existingUser = await this.prisma.inTenant(inviter.tenantId, (tx) => tx.user.findUnique({
      where: {
        tenantId_email: {
          tenantId: inviter.tenantId,
          email: normalizedEmail,
        },
      },
    }));

    if (existingUser) {
      throw new ConflictException(
        'A user with this email already exists in this company',
      );
    }

    // Generate a secure random invitation token.
    const invitationToken = randomBytes(32).toString('hex');

    // Store only the SHA-256 hash in the database.
    const tokenHash = createHash('sha256')
      .update(invitationToken)
      .digest('hex');

    const expiresAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000,
    );

    const invitation = await this.prisma.inTenant(inviter.tenantId, async tx => {
      await lockSeats(tx, inviter.tenantId);
      if (await tx.invitation.findFirst({ where: { tenantId: inviter.tenantId, email: normalizedEmail,
        acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } }))
        throw new ConflictException('Revoke the pending invitation before sending a new one');
      if (!await tx.employee.findFirst({ where: { tenantId: inviter.tenantId, workEmail: normalizedEmail,
        status: { not: 'EXITED' }, archivedAt: null } })) await requireSeat(tx, inviter.tenantId);
      return tx.invitation.create({
      data: {
        tenantId: inviter.tenantId,
        invitedById: inviter.userId,
        email: normalizedEmail,
        fullName: fullName.trim(),
        role,
        tokenHash,
        expiresAt,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        expiresAt: true,
        createdAt: true,
      },
    });
    });

    // Return the raw token only once.
    const delivered = await deliver(normalizedEmail,'Your PeopleOS invitation',
      ['Accept your invitation in PeopleOS using this token.',invitationToken,'Company ID',inviter.tenantId,'Expires '+expiresAt.toISOString()].join('\n'));
    return {
      message: 'Invitation created successfully',
      invitation,
      invitationToken, delivered,
    };
  }


  // REGISTER USING AN INVITATION TOKEN
  async register(body: {
    invitationToken: string;
    password: string;
  }) {
    const { invitationToken, password } = body;

    if (!invitationToken || !password) {
      throw new BadRequestException(
        'Invitation token and password are required',
      );
    }

    if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException(
        'Password must be at least 8 characters and at most 72 UTF-8 bytes',
      );
    }

    const tokenHash = createHash('sha256')
      .update(invitationToken)
      .digest('hex');

    const invitation = await this.prisma.byInvitation(tokenHash, (tx) => tx.invitation.findUnique({
      where: { tokenHash },
    }));

    if (!invitation) {
      throw new BadRequestException('Invalid invitation token');
    }

    if (invitation.revokedAt) throw new BadRequestException('Invitation was revoked');
    if (invitation.acceptedAt) {
      throw new BadRequestException(
        'This invitation has already been used',
      );
    }

    if (invitation.expiresAt <= new Date()) {
      throw new BadRequestException('This invitation has expired');
    }

    checkPassword(password);
    const passwordHash = await bcrypt.hash(password, 12);

    try {
      const user = await this.prisma.inTenant(invitation.tenantId, async (tx) => {
        await lockSeats(tx, invitation.tenantId);
        // 1. Atomically claim the invitation.
        const claimedInvitation = await tx.invitation.updateMany({
          where: {
            id: invitation.id,
            tenantId: invitation.tenantId,
            tokenHash,
            acceptedAt: null, revokedAt: null,
            expiresAt: {
              gt: new Date(),
            },
          },
          data: {
            acceptedAt: new Date(),
          },
        });

        if (claimedInvitation.count !== 1) {
          throw new BadRequestException(
            'This invitation is invalid, expired, or already used',
          );
        }

        // 2. Create the user account.
        const newUser = await tx.user.create({
          data: {
            tenantId: invitation.tenantId,
            fullName: invitation.fullName,
            email: invitation.email,
            passwordHash,
            role: invitation.role,
            status: UserStatus.ACTIVE,
          },
          select: {
            id: true,
            tenantId: true,
            fullName: true,
            email: true,
            role: true,
            status: true,
            createdAt: true,
          },
        });

        // 3. Find an existing employee profile.
        const existingEmployee = await tx.employee.findFirst({
          where: {
            tenantId: invitation.tenantId,
            workEmail: {
              equals: invitation.email,
              mode: 'insensitive',
            },
          },
        });

        const actor = { tenantId: invitation.tenantId, userId: newUser.id };
        if (existingEmployee) {
          if (existingEmployee.archivedAt || existingEmployee.status === EmployeeStatus.EXITED) {
            throw new ConflictException('Restore and reactivate the employee profile before registration');
          }
          if (existingEmployee.userId) {
            throw new ConflictException(
              'This employee profile is already linked to another account',
            );
          }

          // 4. Link the existing profile.
          const linkedEmployee = await tx.employee.updateMany({
            where: {
              id: existingEmployee.id,
              tenantId: invitation.tenantId,
              userId: null,
              archivedAt: null,
              status: { not: EmployeeStatus.EXITED },
            },
            data: {
              userId: newUser.id,
            },
          });

          if (linkedEmployee.count !== 1) {
            throw new ConflictException(
              'Unable to link the employee profile',
            );
          }
          await recordAudit(tx, actor, 'UPDATED', 'EMPLOYEE', existingEmployee.id, ['userId']);
        } else {
          await requireSeat(tx, invitation.tenantId);
          // 5. Create a profile if one does not exist.
          const employeeCode = `EMP-${randomBytes(4)
            .toString('hex')
            .toUpperCase()}`;

          const employee = await tx.employee.create({
            data: {
              tenantId: invitation.tenantId,
              userId: newUser.id,
              employeeCode,
              fullName: invitation.fullName,
              workEmail: invitation.email,
              status: EmployeeStatus.ACTIVE,
            },
          });
          await recordAudit(tx, actor, 'CREATED', 'EMPLOYEE', employee.id);
        }

        return newUser;
      });

      return {
        message: 'User registered successfully',
        user,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A user or employee with this email or employee code already exists',
        );
      }

      throw error;
    }
  }

  // USER LOGIN
  async login(body: {
    tenantId: string;
    email: string;
    password: string;
    code?: string;
  }) {
    const { tenantId, email, password } = body;

    if (!tenantId || !email || !password) {
      throw new BadRequestException('All fields are required');
    }

    const user = await this.prisma.inTenant(tenantId, (tx) => tx.user.findUnique({
      where: {
        tenantId_email: {
          tenantId,
          email: email.trim().toLowerCase(),
        },
      },
    }));

    if (!user || (user.loginAfter && user.loginAfter > new Date())) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.passwordHash,
    );

    if (!passwordMatches && user.status === UserStatus.ACTIVE) {
      const failures = await this.prisma.inTenant(tenantId, async tx => {
        const where = {id:user.id,tenantId};
        const row = await tx.user.update({where,data:{failedLogins:{increment:1}},select:{failedLogins:true}});
        if(row.failedLogins >= 5) {
          const delay = Math.min(900, 15 * 2 ** Math.min(row.failedLogins-5,6));
          await tx.user.update({where,data:{loginAfter:new Date(Date.now()+1000*delay)}});
          if(row.failedLogins===5) await tx.auditEvent.create({data:{tenantId,actorId:user.id,entityId:user.id,entityType:'User',action:'LOGIN_THROTTLED'}});
        }
        return row.failedLogins;
      });
      if(failures===5) void deliver(user.email,'PeopleOS sign-in alert','Several unsuccessful sign-ins temporarily delayed access. If this was unexpected, contact your workspace owner.');
    }
    if (!passwordMatches || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const refreshToken = randomBytes(32).toString('hex');
    const id = randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const response = await this.sessionResponse(user, id, 'Login successful');
    await this.prisma.inTenant(user.tenantId, async tx => {
      await lockWorkspace(tx, user.tenantId);
      const current = await tx.user.findUnique({ where: { id: user.id },include:{tenant:{select:{privilegedMfa:true}}} });
      if (!current || current.passwordHash !== user.passwordHash || current.status !== 'ACTIVE')
        throw new UnauthorizedException('Sign in again');
      if (current.loginAfter && current.loginAfter > new Date()) throw new UnauthorizedException('Invalid email or password');
      if (current.otpEnabled) await verifyCode(tx, current, body.code);
      if (current.failedLogins) await tx.user.update({where:{id:user.id},data:{failedLogins:0,loginAfter:null}});
      response.user.enrollMfa = needsEnrollment(current);
      return tx.authSession.create({
      data: {
        id, tenantId: user.tenantId, userId: user.id,
        tokenHash: this.hashToken(refreshToken), expiresAt,
      },
    });
    });
    void remind(this.prisma,user.tenantId,user.id).catch(()=>console.warn("Reminder unavailable"));
    return { response, refreshToken, expiresAt };
  }

  async refresh(token: string | undefined) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) {
      throw new UnauthorizedException('Session expired');
    }
    const tokenHash = this.hashToken(token);
    const match = await this.prisma.bySession(tokenHash, (tx) => tx.authSession.findUnique({
      where: { tokenHash }, select: { tenantId: true },
    }));
    if (!match) throw new UnauthorizedException('Session expired');
    const session = await this.prisma.inTenant(match.tenantId, (tx) => tx.authSession.findUnique({
      where: { tokenHash }, include: { user: {include:{tenant:{select:{privilegedMfa:true}}}} },
    }));
    if (!session || session.lastSeen < idleCutoff() || session.revokedAt || session.expiresAt <= new Date()
        || session.user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Session expired');
    }

    const refreshToken = randomBytes(32).toString('hex');
    const response = await this.sessionResponse(session.user, session.id, 'Session refreshed');
    const result = await this.prisma.inTenant(session.tenantId, (tx) => tx.authSession.updateMany({
      where: {
        id: session.id, tenantId: session.tenantId, userId: session.userId,
        tokenHash, lastSeen:{gt:idleCutoff()}, revokedAt: null, expiresAt: { gt: new Date() },
        user: { status: UserStatus.ACTIVE },
      },
      data: { lastSeen:new Date(), tokenHash: this.hashToken(refreshToken) },
    }));
    if (result.count !== 1) throw new UnauthorizedException('Session expired');
    return { response, refreshToken, expiresAt: session.expiresAt };
  }

  async logout(token: string | undefined) {
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      const tokenHash = this.hashToken(token);
      const match = await this.prisma.bySession(tokenHash, (tx) => tx.authSession.findUnique({
        where: { tokenHash }, select: { tenantId: true },
      }));
      if (match) await this.prisma.inTenant(match.tenantId, (tx) => tx.authSession.updateMany({
        where: { tokenHash, tenantId: match.tenantId, revokedAt: null },
        data: { revokedAt: new Date() },
      }));
    }
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private async sessionResponse(
    user: { id: string; tenantId: string; email: string; fullName: string; role: Role; status: UserStatus },
    sid: string,
    message: string,
  ) {
    const accessToken = await this.jwtService.signAsync({
      sub: user.id, tenantId: user.tenantId, email: user.email, role: user.role, sid,
    });
    return {
      message, accessToken,
      user: {
        id: user.id, tenantId: user.tenantId, fullName: user.fullName,
        email: user.email, role: user.role, status: user.status, enrollMfa:needsEnrollment(user),
      },
    };
  }
}
