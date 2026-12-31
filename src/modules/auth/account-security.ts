import { checkPassword } from './password-policy';
import { deliver } from './mail';
import { IsBoolean } from 'class-validator';
import { Role } from "@prisma/client";
import { RolesGuard } from "./guards/roles.guard";
import { Roles } from "./decorators/roles.decorator";
import { lockSeats } from "../billing/entitlements";
import { AuthRateLimitGuard } from "./guards/auth-rate-limit.guard";
import { UseInterceptors } from "@nestjs/common";
import { WorkspaceInterceptor } from "../../prisma/workspace";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Post, Param, ParseUUIDPipe,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import {
  IsEmail,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { Secret, TOTP } from "otpauth";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../../prisma/prisma.services";
import { db, lockWorkspace } from "../../prisma/workspace";
import {
  CurrentUser,
  AuthenticatedUser,
} from "./decorators/current-user.decorator";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";

class Password {
  @IsString() @MinLength(8) @MaxLength(72) password!: string;
}
class MfaPolicy extends Password { @IsBoolean() required!:boolean }
class Verify {
  @Matches(/^[0-9]{6}$/) code!: string;
}
class EmailRequest {
  @IsUUID() tenantId!:string;
  @IsEmail() @MaxLength(255) email!:string;
}
class Preferences { @IsBoolean() emailNotices!:boolean }
class ResetPassword extends Password {
  @IsUUID() tenantId!: string;
  @IsEmail() @MaxLength(255) email!: string;
  @Matches(/^[0-9a-f]{24}$/) code!: string;
}
class ReplaceCodes extends Password {
  @Matches(/^(?:[0-9]{6}|[a-f0-9]{24})$/) code!: string;
}
class ChangePassword extends Password {
  @IsString() @MinLength(8) @MaxLength(72) newPassword!: string;
}

function key() {
  const value = process.env.MFA_KEY;
  if (!value || !/^[a-f0-9]{64}$/i.test(value))
    throw new ServiceUnavailableException("Authenticator setup is unavailable");
  return Buffer.from(value, "hex");
}
function encrypt(userId: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(userId));
  const data = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function decrypt(userId: string, value: string) {
  const data = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(userId));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString();
}
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export async function verifyCode(
  tx: Prisma.TransactionClient,
  user: User,
  code?: string,
) {
  const invalid = new ForbiddenException(
    "Enter a valid authenticator or recovery code",
  );
  if (!code || !user.otpSecret) throw invalid;
  const where = { id: user.id, tenantId: user.tenantId };
  if (code.length === 24 && user.otpEnabled) {
    const hash = digest(code);
    if (!user.backupHashes.includes(hash)) throw invalid;
    await tx.user.update({
      where,
      data: { backupHashes: user.backupHashes.filter((h) => h !== hash) },
    });
    return;
  }
  const otp = new TOTP({ secret: decrypt(user.id, user.otpSecret) });
  const timestamp = Date.now();
  const delta = otp.validate({ token: code, window: 1, timestamp });
  if (delta === null) throw invalid;
  const step = Math.floor(timestamp / 30000) + delta;
  if (user.otpStep !== null && step <= user.otpStep)
    throw new ForbiddenException("Wait for a new authenticator code");
  await tx.user.update({ where, data: { otpStep: step } });
}

async function updatePassword(
  tx: Prisma.TransactionClient,
  user: User,
  value: string,
  action: string,
) {
  if (Buffer.byteLength(value) > 72)
    throw new BadRequestException("Use at most 72 bytes for your password");
  checkPassword(value);
  const { tenantId, id } = user;
  await tx.user.update({
    where: { id, tenantId },
    data: { failedLogins:0, loginAfter:null, passwordHash: await bcrypt.hash(value, 12), resetHash:null, resetUntil:null },
  });
  await tx.authSession.deleteMany({ where: { tenantId, userId: id } });
  await tx.auditEvent.create({
    data: { tenantId, actorId: id, entityId: id, entityType: "User", action },
  });
  return { changed: true };
}

@UseInterceptors(WorkspaceInterceptor)
@Controller("auth")
export class AccountSecurityController {
  constructor(private readonly client: PrismaService) {}
  private get tx() {
    return db();
  }
  private async account(actor: AuthenticatedUser, currentPassword?: string) {
    const account = await this.tx.user.findFirstOrThrow({
      where: { id: actor.userId, tenantId: actor.tenantId },
    });
    if (
      currentPassword !== undefined &&
      (Buffer.byteLength(currentPassword) > 72 ||
        !(await bcrypt.compare(currentPassword, account.passwordHash)))
    )
      throw new ForbiddenException("Check your current password");
    return account;
  }

  @UseGuards(JwtAuthGuard)
  @Get("security")
  async status(@CurrentUser() actor: AuthenticatedUser) {
    const account = await this.account(actor);
    const tenantId=actor.tenantId;
    const privileged={tenantId,status:"ACTIVE" as const,role:{in:[Role.OWNER,Role.ADMIN,Role.HR_MANAGER]}};
    const overview = actor.role===Role.OWNER || actor.role===Role.ADMIN ? {
      administrators:await this.tx.user.count({where:privileged}),
      enrolled:await this.tx.user.count({where:{...privileged,otpEnabled:true}}),
      activeSessions:await this.tx.authSession.count({where:{tenantId,revokedAt:null,expiresAt:{gt:new Date()},lastSeen:{gt:new Date(Date.now()-1800000)}}}),
      alerts:await this.tx.auditEvent.count({where:{tenantId,action:"LOGIN_THROTTLED",createdAt:{gte:new Date(Date.now()-86400000)}}}),
      legacy:await this.tx.employeeRecord.count({where:{tenantId,redactedAt:null,keyId:null}}),
      scannerConfigured:!!process.env.CLAMD_HOST,
    }:undefined;
    return {
      overview,
      owner: actor.role === Role.OWNER,
      privilegedMfa: (await this.tx.tenant.findUniqueOrThrow({where:{id:actor.tenantId}})).privilegedMfa,
      enabled: account.otpEnabled, emailNotices:account.emailNotices,
      recoveryCodes: account.backupHashes.length,
      configured: /^[a-f0-9]{64}$/i.test(process.env.MFA_KEY ?? ""),
      otherSessions: await this.tx.authSession.count({
        where: {
          tenantId: actor.tenantId,
          userId: actor.userId,
          id: { not: actor.sessionId },
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      }),
    };
  }

  @UseGuards(JwtAuthGuard, AuthRateLimitGuard)
  @Post("security/setup")
  async setup(@CurrentUser() actor: AuthenticatedUser, @Body() body: Password) {
    const user = await this.account(actor, body.password);
    if (user.otpEnabled)
      throw new ConflictException("An authenticator is already linked");
    const secret = new Secret({ size: 20 }).base32;
    await this.tx.user.update({
      where: { id: user.id, tenantId: user.tenantId },
      data: {
        otpSecret: encrypt(user.id, secret),
        otpPendingUntil: new Date(Date.now() + 600000),
      },
    });
    return { secret };
  }

  @UseGuards(JwtAuthGuard, AuthRateLimitGuard)
  @Post("security/confirm")
  async confirm(@CurrentUser() actor: AuthenticatedUser, @Body() body: Verify) {
    const user = await this.account(actor);
    if (
      user.otpEnabled ||
      !user.otpPendingUntil ||
      user.otpPendingUntil <= new Date()
    )
      throw new ConflictException("Start setup again");
    await verifyCode(this.tx, user, body.code);
    const codes = Array.from({ length: 10 }, () =>
      randomBytes(12).toString("hex"),
    );
    const { id, tenantId } = user;
    await this.tx.user.update({
      where: { id, tenantId },
      data: {
        otpEnabled: true,
        otpPendingUntil: null,
        backupHashes: codes.map(digest),
      },
    });
    await this.tx.authSession.deleteMany({
      where: { tenantId, userId: id, id: { not: actor.sessionId } },
    });
    await this.tx.auditEvent.create({
      data: {
        tenantId,
        actorId: id,
        entityId: id,
        entityType: "User",
        action: "MFA_ENABLED",
      },
    });
    return { codes };
  }

  @UseGuards(JwtAuthGuard,RolesGuard,AuthRateLimitGuard)
  @Roles(Role.OWNER)
  @Post("security/require-mfa")
  async requireMfa(@CurrentUser() actor:AuthenticatedUser,@Body() body: MfaPolicy) {
    const account = await this.account(actor,body.password);
    if(!account.otpEnabled) throw new ConflictException("Enable your own authenticator first");
    await this.tx.tenant.update({where:{id:actor.tenantId},data:{privilegedMfa:body.required}});
    await this.tx.auditEvent.create({data:{tenantId:actor.tenantId,actorId:actor.userId,entityId:actor.tenantId,entityType:"Tenant",action:"MFA_POLICY",changes:{required:body.required}}});
    return {privilegedMfa:body.required};
  }

  @UseGuards(JwtAuthGuard)
  @Post("security/sign-out-others")
  async revokeOthers(@CurrentUser() actor: AuthenticatedUser) {
    const { tenantId, userId } = actor;
    const result = await this.tx.authSession.deleteMany({
      where: { tenantId, userId, id: { not: actor.sessionId } },
    });
    await this.tx.auditEvent.create({
      data: {
        tenantId,
        actorId: userId,
        entityType: "User",
        entityId: userId,
        action: "OTHER_SESSIONS_REVOKED",
        changes: { count: result.count },
      },
    });
    return result;
  }
  @UseGuards(JwtAuthGuard, AuthRateLimitGuard)
  @Post("security/codes")
  async replaceCodes(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: ReplaceCodes,
  ) {
    const user = await this.account(actor, body.password);
    if (!user.otpEnabled)
      throw new ConflictException("Enable two-step sign-in first");
    await verifyCode(this.tx, user, body.code);
    const codes = Array.from({ length: 10 }, () =>
      randomBytes(12).toString("hex"),
    );
    await this.tx.user.update({
      where: { id: user.id, tenantId: user.tenantId },
      data: { backupHashes: codes.map(digest) },
    });
    await this.tx.auditEvent.create({
      data: {
        tenantId: user.tenantId,
        actorId: user.id,
        entityType: "User",
        entityId: user.id,
        action: "RECOVERY_CODES_REPLACED",
      },
    });
    return { codes };
  }

  @UseGuards(JwtAuthGuard, AuthRateLimitGuard)
  @Post("security/password")
  async change(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: ChangePassword,
  ) {
    return updatePassword(
      this.tx,
      await this.account(actor, body.password),
      body.newPassword,
      "PASSWORD_CHANGED",
    );
  }

  @UseGuards(AuthRateLimitGuard)
  @Post("request-reset")
  async requestReset(@Body() body:EmailRequest) {
    const response={accepted:true};
    if(!process.env.SMTP_URL)return response;
    const code=randomBytes(12).toString("hex");
    const target=await this.client.inTenant(body.tenantId,async tx=>{
      await lockWorkspace(tx,body.tenantId);
      const account=await tx.user.findFirst({where:{tenantId:body.tenantId,status:"ACTIVE",email:body.email.toLowerCase()},select:{id:true,email:true,resetUntil:true}});
      if(!account || (account.resetUntil && +account.resetUntil>Date.now()+14*60000))return;
      await tx.user.update({where:{id:account.id},data:{resetHash:digest(code),resetUntil:new Date(Date.now()+15*60000)}});
      return account.email;
    });
    if(target)void deliver(target,"PeopleOS password reset","Use this code within 15 minutes.\n"+code+"\nIgnore this message if you did not request it.");
    return response;
  }

  @UseGuards(JwtAuthGuard)
  @Post("security/notices")
  preferences(@CurrentUser() actor:AuthenticatedUser,@Body() body:Preferences){
    return this.tx.user.update({where:{id:actor.userId,tenantId:actor.tenantId},data:{emailNotices:body.emailNotices},select:{emailNotices:true}});
  }

  @UseGuards(AuthRateLimitGuard)
  @Post("recover")
  async recover(@Body() body: ResetPassword) {
    return this.client.inTenant(body.tenantId, async (tx) => {
      await lockWorkspace(tx, body.tenantId);
      const user = await tx.user.findFirst({
        where: {
          tenantId: body.tenantId,
          email: body.email.toLowerCase(),
          status: "ACTIVE",
          NOT: { employee: { is: { status: "EXITED" } } },
        },
      });
      if (!user)
        throw new ForbiddenException(
          "Enter a valid authenticator or recovery code",
        );
      if (!(user.resetUntil && user.resetUntil > new Date() && user.resetHash === digest(body.code))) {
        if(!user.otpEnabled)throw new ForbiddenException("Invalid or expired code");
        await verifyCode(tx,user,body.code);
      }
      return updatePassword(tx, user, body.password, "PASSWORD_RECOVERED");
    });
  }

  private pending(actor: AuthenticatedUser) {
    return { tenantId: actor.tenantId, acceptedAt: null, revokedAt: null,
      expiresAt: { gt: new Date() },
      ...(actor.role === Role.OWNER ? {} : { invitedById: actor.userId }) };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  @Get("invitations")
  async invitations(@CurrentUser() actor: AuthenticatedUser) {
    const invitations = await this.tx.invitation.findMany({
      where: this.pending(actor), select: { id: true, email: true, role: true },
      orderBy: { createdAt: "desc" },
    });
    return { invitations };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  @Post("invitations/:id/revoke")
  async revoke(@CurrentUser() actor: AuthenticatedUser, @Param("id", ParseUUIDPipe) id: string) {
    await lockSeats(this.tx, actor.tenantId);
    const result = await this.tx.invitation.updateMany({
      where: { ...this.pending(actor), id }, data: { revokedAt: new Date() },
    });
    if (!result.count) throw new ConflictException("Invitation unavailable");
    return { revoked: true };
  }
}
