import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { randomUUID } from 'node:crypto';
import { protect, reveal, scanDocument } from './record-privacy';
import { screenPdf } from "./pdf-screen";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from "class-validator";
import { Role } from "@prisma/client";
import PDFDocument = require("pdfkit");
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import {
  CurrentUser,
  AuthenticatedUser,
} from "../auth/decorators/current-user.decorator";
import { db, WorkspaceInterceptor } from "../../prisma/workspace";

function retentionCutoff() {
  const days=Number(process.env.RECORD_RETENTION_DAYS);
  return Number.isInteger(days) && days>=1 && days<=36500 ? new Date(Date.now()-days*86400000):null;
}

const tasks = {
  Onboarding: [
    "Collect signed documents",
    "Provision equipment and accounts",
    "Schedule orientation",
  ],
  Offboarding: [
    "Arrange handover",
    "Recover equipment",
    "Confirm account revocation",
    "Review final settlement",
  ],
};
class RecordInput {
  @IsIn([
    "Onboarding",
    "Offboarding",
    "Probation",
    "Review",
    "Offer",
    "Experience",
    "Document",
  ])
  kind!: string;
  @IsString() @Matches(/\S/) @MaxLength(120) title!: string;
  @IsString() @MaxLength(5000) notes!: string;
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  due?: string;
}

@Controller("employees/:employeeId/records")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
@UseInterceptors(WorkspaceInterceptor)
export class RecordsController {
  private audit(user: AuthenticatedUser, entityId: string, action: string) {
    return db().auditEvent.create({
      data: {
        tenantId: user.tenantId,
        actorId: user.userId,
        entityType: "EmployeeRecord",
        entityId,
        action,
      },
    });
  }
  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param("employeeId", ParseUUIDPipe) employeeId: string,
  ) {
    const rows = await db().employeeRecord.findMany({
      where: { tenantId: user.tenantId, employeeId },
      omit: { file: true },
      orderBy: { createdAt: "desc" },
    });
    const cutoff = retentionCutoff();
    return rows.map(row=>({
      ...row, keyId:undefined, notes:reveal(row).notes,
      canRedact:user.role===Role.OWNER && !row.redactedAt && !!cutoff && row.createdAt<cutoff,
    }));
  }
  @Post(":id/redact")
  @Roles(Role.OWNER)
  async redact(@CurrentUser() user:AuthenticatedUser, @Param("employeeId",ParseUUIDPipe) employeeId:string,
    @Param("id",ParseUUIDPipe) id:string) {
    const cutoff=retentionCutoff();
    if(!cutoff || user.role!==Role.OWNER)throw new ConflictException("Retention is disabled");
    const now=new Date();
    const result=await db().employeeRecord.updateMany({
      where:{id,employeeId,tenantId:user.tenantId,redactedAt:null,createdAt:{lt:cutoff}},
      data:{notes:"",title:"Redacted",file:null,keyId:null,due:null,completedAt:now,redactedAt:now},
    });
    if(!result.count)throw new NotFoundException();
    await this.audit(user,id,"REDACTED");
    return {redacted:true};
  }
  @Post()
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 768 * 1024, files: 1, fields: 4 },
    }),
  )
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param("employeeId", ParseUUIDPipe) employeeId: string,
    @Body() input: RecordInput,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    const scope = { tenantId: user.tenantId, employeeId };
    if (
      !(await db().employee.findFirst({
        where: { id: employeeId, tenantId: user.tenantId, archivedAt: null },
      }))
    )
      throw new NotFoundException();
    const { kind, notes, title } = input;
    if (
      kind === "Document"
        ? !file || file.buffer.subarray(0, 5).toString() !== "%PDF-"
        : !!file
    )
      throw new BadRequestException("Attach a PDF only for a document");
    if (file) { await scanDocument(file.buffer); await screenPdf(file.buffer); }
    if (kind === "Probation" && !input.due)
      throw new BadRequestException("Choose a review date");
    const due = input.due ? new Date(input.due) : null;
    const checklist =
      kind === "Onboarding" || kind === "Offboarding" ? tasks[kind] : null;
    if (
      checklist &&
      (await db().employeeRecord.count({
        where: { ...scope, kind, completedAt: null },
      }))
    )
      throw new ConflictException("Complete the existing checklist first");
    for (const item of checklist ?? [title]) {
      const id=randomUUID();
      const record = await db().employeeRecord.create({
        data: {
          ...scope,
          kind,
          title: item,
          id, due,
          ...protect({...scope,id},notes,file?.buffer),
        },
        select: { id: true },
      });
      await this.audit(user, record.id, "CREATED");
    }
    return { created: checklist?.length ?? 1 };
  }
  @Post(":id/complete")
  async complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param("employeeId", ParseUUIDPipe) employeeId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const updated = await db().employeeRecord.updateMany({
      where: { tenantId: user.tenantId, employeeId, id, completedAt: null },
      data: { completedAt: new Date() },
    });
    if (!updated.count) throw new NotFoundException();
    await this.audit(user, id, "COMPLETED");
    return updated;
  }
  @Get(":id/file")
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param("employeeId", ParseUUIDPipe) employeeId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const row = await db().employeeRecord.findFirst({
      where: { tenantId: user.tenantId, employeeId, id },
      include: {
        employee: {
          select: {
            fullName: true,
            jobTitle: true,
            tenant: { select: { name: true } },
          },
        },
      },
    });
    if (!row || row.redactedAt || !["Offer", "Experience", "Document"].includes(row.kind))
      throw new NotFoundException();
    await this.audit(user, id, "DOWNLOADED");
    const opts = {
      type: "application/pdf",
      disposition: 'attachment; filename="employee-record.pdf"',
    };
    const {notes,file}=reveal(row);
    if (file) {
      await scanDocument(file);
      await screenPdf(file);
      return new StreamableFile(file, opts);
    }
    const doc = new PDFDocument({ size: "A4" });
    doc
      .fontSize(18)
      .text(row.employee.tenant.name)
      .moveDown()
      .text(row.kind + " letter")
      .fontSize(12)
      .moveDown()
      .text(row.title)
      .text(row.employee.fullName)
      .text(row.employee.jobTitle ?? "")
      .moveDown()
      .text(notes)
      .moveDown()
      .text("Draft for review");
    doc.end();
    return new StreamableFile(doc, opts);
  }
}
