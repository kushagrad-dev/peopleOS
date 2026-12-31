import { UseInterceptors } from "@nestjs/common";
import { WorkspaceInterceptor } from "../../prisma/workspace";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Post,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import { Role, Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { parse } from "csv-parse/sync";
import { plainToInstance } from "class-transformer";
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  validateSync,
} from "class-validator";
import { db } from "../../prisma/workspace";
import { lockSeats, usage } from "../billing/entitlements";
import { PrismaService } from "../../prisma/prisma.services";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import {
  AuthenticatedUser,
  CurrentUser,
} from "../auth/decorators/current-user.decorator";
import { CreateEmployeeDto } from "./dto/create-employee.dto";

class ImportDto {
  @IsString() @MinLength(1) @MaxLength(40000) csv!: string;
  @IsOptional() @IsUUID() previewId?: string;
}
const header = [
  "employeeCode",
  "fullName",
  "workEmail",
  "jobTitle",
  "joiningDate",
];
export function parseDirectory(csv: string) {
  let records: string[][];
  try {
    records = parse(csv, {
      bom: true,
      skip_empty_lines: true,
      trim: true,
      max_record_size: 2048,
    });
  } catch {
    throw new BadRequestException(
      "Invalid CSV. Check quotes, column counts and record lengths.",
    );
  }
  if (
    records.length < 2 ||
    records.length > 101 ||
    JSON.stringify(records.shift()) !== JSON.stringify(header)
  )
    throw new BadRequestException(
      "Use 1 to 100 rows with the header " + header.join(","),
    );
  return records.map(
    ([employeeCode, fullName, workEmail, jobTitle, joiningDate]) =>
      plainToInstance(CreateEmployeeDto, {
        employeeCode,
        fullName,
        workEmail,
        jobTitle: jobTitle || undefined,
        joiningDate: joiningDate || undefined,
      }),
  );
}
function file(name: string, content: unknown) {
  return new StreamableFile(Buffer.from(JSON.stringify(content, null, 2)), {
    type: "application/json",
    disposition: 'attachment; filename="peopleos-' + name + '.json"',
  });
}
@UseInterceptors(WorkspaceInterceptor)
@Controller("employees/data")
@UseGuards(JwtAuthGuard, RolesGuard)
export class TransferController {
  constructor(private readonly client: PrismaService) {}
  private get tx() {
    return db();
  }

  @Post("import")
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async upload(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: ImportDto,
  ) {
    const { tenantId, userId: actorId } = actor;
    await lockSeats(this.tx, tenantId);
    const rows = parseDirectory(body.csv);
    const digest = createHash("sha256").update(body.csv).digest("hex");
    const id = body.previewId ?? randomUUID();
    const event = {
      tenantId,
      actorId,
      entityType: "EmployeeImport",
      entityId: id,
    };
    if (body.previewId) {
      const preview = await this.tx.auditEvent.findFirst({
        where: { ...event, action: "PREVIEWED" },
      });
      if (!preview || (preview.changes as Prisma.JsonObject)?.digest !== digest)
        throw new ConflictException("Preview this file again before importing");
      const done = await this.tx.auditEvent.findFirst({
        where: { ...event, action: "IMPORTED" },
      });
      if (done) return { imported: rows.length, reused: true };
      if (Date.now() - preview.createdAt.getTime() > 600000)
        throw new ConflictException("Preview expired. Check the file again.");
    }
    const codes = rows.map((x) => x.employeeCode);
    const emails = rows.map((x) => x.workEmail);
    const existing = await this.tx.employee.findMany({
      where: {
        tenantId,
        OR: [
          { employeeCode: { in: codes } },
          { workEmail: { in: emails, mode: "insensitive" } },
        ],
      },
      select: { employeeCode: true, workEmail: true },
    });
    const seenEmails = new Set(existing.map((x) => x.workEmail.toLowerCase()));
    const seenCodes = new Set(existing.map((x) => x.employeeCode));
    const errors: { row: number; fields: string[] }[] = [];
    rows.forEach((row, index) => {
      const fields = validateSync(row).map((f) => f.property);
      if (seenEmails.has(row.workEmail)) fields.push("duplicate workEmail");
      if (seenCodes.has(row.employeeCode))
        fields.push("duplicate employeeCode");
      seenEmails.add(row.workEmail);
      seenCodes.add(row.employeeCode);
      if (fields.length) errors.push({ row: index + 2, fields });
    });
    if (errors.length) return { errors };
    const invitations = await this.tx.invitation.count({
      where: {
        tenantId,
        email: { in: emails },
        expiresAt: { gt: new Date() },
        revokedAt: null,
        acceptedAt: null,
      },
    });
    const { seatsUsed, seatLimit } = await usage(this.tx, tenantId);
    if (seatsUsed + rows.length - invitations > seatLimit)
      throw new ConflictException(
        "This file exceeds the available seats on your plan",
      );
    if (!body.previewId) {
      await this.tx.auditEvent.create({
        data: {
          ...event,
          action: "PREVIEWED",
          changes: { digest, count: rows.length },
        },
      });
      return { previewId: id, count: rows.length, errors: [] };
    }
    const data = rows.map((row) => ({
      id: randomUUID(),
      tenantId,
      employeeCode: row.employeeCode,
      fullName: row.fullName,
      workEmail: row.workEmail,
      jobTitle: row.jobTitle,
      joiningDate: row.joiningDate ? new Date(row.joiningDate) : null,
    }));
    await this.tx.employee.createMany({ data });

    await this.tx.auditEvent.createMany({
      data: data.map((row) => ({
        tenantId,
        actorId,
        entityType: "Employee",
        entityId: row.id,
        action: "IMPORTED",
        changes: { batchId: id },
      })),
    });
    await this.tx.auditEvent.create({
      data: { ...event, action: "IMPORTED", changes: { count: rows.length } },
    });
    return { imported: rows.length, reused: false };
  }

  @Post("directory")
  @Roles(Role.OWNER)
  async directory(@CurrentUser() user: AuthenticatedUser) {
    const { tenantId } = user;
    const people = await this.tx.employee.findMany({
      where: { tenantId },
      orderBy: { employeeCode: "asc" },
      select: {
        employeeCode: true,
        fullName: true,
        workEmail: true,
        jobTitle: true,
        joiningDate: true,
        status: true,
        department: { select: { name: true } },
        manager: { select: { fullName: true } },
      },
      take: 1001,
    });
    if (people.length > 1000)
      throw new BadRequestException(
        "Directory exceeds the 1,000 record export limit",
      );
    await this.tx.auditEvent.create({
      data: {
        tenantId,
        actorId: user.userId,
        entityType: "Tenant",
        entityId: tenantId,
        action: "DIRECTORY_EXPORTED",
        changes: { count: people.length },
      },
    });
    return file("directory", { generatedAt: new Date(), people });
  }

  @Post("self")
  async personal(@CurrentUser() user: AuthenticatedUser) {
    const { tenantId, userId } = user;
    const employee = await this.tx.employee.findFirst({
      where: { tenantId, userId },
      select: {
        employeeCode: true,
        fullName: true,
        workEmail: true,
        jobTitle: true,
        joiningDate: true,
        status: true,
        department: { select: { name: true } },
        leaveRequests: {
          where: { tenantId },
          select: {
            leaveType: true,
            startDate: true,
            endDate: true,
            chargeDays: true,
            status: true,
            reason: true,
            reviewNote: true,
          },
        },
        shifts: { where: { tenantId }, select: { start: true, end: true } },
      },
    });
    await this.tx.auditEvent.create({
      data: {
        tenantId,
        actorId: userId,
        entityType: "User",
        entityId: userId,
        action: "PERSONAL_EXPORT",
      },
    });
    return file("account", {
      generatedAt: new Date(),
      account: { email: user.email, role: user.role },
      employee,
    });
  }

  @Post("link-owner")
  @Roles(Role.OWNER)
  async linkOwner(@CurrentUser() user: AuthenticatedUser) {
    const { tenantId, userId } = user;
    await lockSeats(this.tx, tenantId);
    const owner = await this.tx.user.findFirstOrThrow({
      where: { tenantId, id: userId },
      select: {
        fullName: true,
        email: true,
        employee: { select: { id: true } },
      },
    });
    if (owner.employee) return { linked: true };
    const profile = await this.tx.employee.findFirst({
      where: {
        tenantId,
        workEmail: { equals: owner.email, mode: "insensitive" },
      },
    });
    if (profile && (profile.userId || profile.status === "EXITED"))
      throw new ConflictException(
        "This email belongs to an unavailable employee profile",
      );
    const linked = profile
      ? await this.tx.employee.update({
          where: { id: profile.id, tenantId },
          data: { userId },
        })
      : await this.tx.employee.create({
          data: {
            tenantId,
            userId,
            workEmail: owner.email,
            fullName: owner.fullName,
            employeeCode: "OWNER-" + randomUUID().slice(0, 8).toUpperCase(),
          },
        });
    const cap = await usage(this.tx, tenantId);
    if (cap.seatsUsed > cap.seatLimit) throw new ConflictException("Workspace is full");
    await this.tx.auditEvent.create({
      data: {
        tenantId,
        actorId: userId,
        entityType: "Employee",
        entityId: linked.id,
        action: "OWNER_LINKED",
      },
    });
    return { linked: true };
  }
}
