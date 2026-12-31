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
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  IsDateString,
  IsIn,
  IsInt,
  Matches,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { Role } from "@prisma/client";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import {
  CurrentUser,
  AuthenticatedUser,
} from "../auth/decorators/current-user.decorator";
import { db, WorkspaceInterceptor } from "../../prisma/workspace";
import { recordAudit } from "../audit/audit-event";
import { balances, lockLeaves } from "./leave-balances";

class Interval {
  @IsDateString({ strict: true }) start!: string;
  @IsDateString({ strict: true }) end!: string;
  @IsString() @MaxLength(300) reason!: string;
}
class Assignment extends Interval {
  @IsUUID() employeeId!: string;
}
class Revision {
  @IsInt() @Min(1) revision!: number;
}
class Reschedule extends Interval {
  @IsInt() @Min(1) revision!: number;
}
class Decision {
  @IsIn(["APPROVED", "REJECTED"]) status!: "APPROVED" | "REJECTED";
}
class Region {
  @IsString() @Matches(/^[A-Z0-9-]{0,24}$/) region!: string;
}
class Recurrence {
  @IsInt() @Min(0) @Max(31) days!: number;
  @Matches(/^20[0-9]{2}-(0[1-9]|1[0-2])$/) start!: string;
}
class Credit {
  @IsUUID() employeeId!: string;
  @IsInt() @Min(2001) @Max(2100) year!: number;
  @IsInt() @Min(0) @Max(12) month!: number;
  @IsInt() @Min(1) @Max(366) days!: number;
}
const admin = [Role.OWNER, Role.ADMIN, Role.HR_MANAGER];
function interval(body: Interval) {
  const start = new Date(body.start),
    end = new Date(body.end);
  if (+end <= +start || +end - +start > 86400000 || !body.reason.trim())
    throw new BadRequestException(
      "Supply a reason and a positive interval of up to 24 hours",
    );
  return { start, end, reason: body.reason.trim() };
}
export function minutes(start: Date, end: Date, from: Date, to: Date) {
  return Math.max(
    0,
    Math.round((Math.min(+end, +to) - Math.max(+start, +from)) / 60000),
  );
}
@Controller("planning")
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(WorkspaceInterceptor)
export class PlanningController {
  @Get(":month")
  async report(
    @CurrentUser() user: AuthenticatedUser,
    @Param("month") month: string,
  ) {
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month))
      throw new BadRequestException();
    const { tenantId } = user;
    const from = new Date(month + "-01T00:00:00Z"),
      to = new Date(from);
    to.setUTCMonth(to.getUTCMonth() + 1);
    const period = { start: { lt: to }, end: { gt: from } };
    const people = await db().employee.findMany({
      where: {
        tenantId,
        ...(admin.some((r) => r === user.role) ? {} : { userId: user.userId }),
      },
      select: {
        id: true,
        fullName: true,
        userId: true,
        region: true,
        monthlyCredit: true,
        creditStart: true,
        timePlans: { where: period, orderBy: { start: "asc" } },
        shifts: { where: period, orderBy: { start: "asc" } },
      },
    });
    return people.map(
      ({
        id,
        fullName,
        userId,
        region,
        monthlyCredit,
        creditStart,
        timePlans,
        shifts,
      }) => {
        const scheduled = timePlans
          .filter((p) => p.status === "SCHEDULED")
          .reduce((a, r) => a + minutes(r.start, r.end, from, to), 0);
        const worked = shifts.reduce(
          (a, r) => a + minutes(r.start, r.end!, from, to),
          0,
        );
        return {
          id,
          fullName,
          region,
          monthlyCredit,
          creditStart,
          own: userId === user.userId,
          scheduled,
          worked,
          extra: scheduled ? Math.max(0, worked - scheduled) : null,
          timePlans,
          shifts,
        };
      },
    );
  }
  @Post("shift")
  @Roles(...admin)
  async schedule(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Assignment,
  ) {
    const { tenantId } = user,
      employeeId = body.employeeId,
      range = interval(body);
    if (
      !(await db().employee.findFirst({
        where: {
          tenantId,
          id: employeeId,
          status: { not: "EXITED" },
          archivedAt: null,
        },
      }))
    )
      throw new NotFoundException();
    if (
      await db().timePlan.count({
        where: {
          tenantId,
          employeeId,
          status: "SCHEDULED",
          start: { lt: range.end },
          end: { gt: range.start },
        },
      })
    )
      throw new ConflictException("Overlapping shift");
    const created = await db().timePlan.create({
      data: { tenantId, employeeId, ...range, status: "SCHEDULED" },
    });
    await recordAudit(db(), user, "UPDATED", "EMPLOYEE", employeeId, [
      "shiftScheduled",
      created.id,
    ]);
    return created;
  }

  @Post("shift/:id/edit")
  @Roles(...admin)
  async editShift(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: Reschedule,
  ) {
    return this.changeShift(user, id, body.revision, interval(body));
  }

  @Post("shift/:id/cancel")
  @Roles(...admin)
  async cancelShift(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: Revision,
  ) {
    return this.changeShift(user, id, body.revision);
  }

  private async changeShift(
    user: AuthenticatedUser,
    id: string,
    revision: number,
    range?: ReturnType<typeof interval>,
  ) {
    const { tenantId } = user;
    const shift = await db().timePlan.findFirst({
      where: { id, tenantId, attendanceId: null },
      include: { employee: { select: { status: true, archivedAt: true } } },
    });
    if (!shift) throw new NotFoundException();
    if (shift.status !== "SCHEDULED" || shift.revision !== revision)
      throw new ConflictException(
        "Schedule has changed. Reload before editing.",
      );
    if (range) {
      if (shift.employee.archivedAt || shift.employee.status === "EXITED")
        throw new ConflictException("This employee is no longer active.");
      if (
        await db().timePlan.count({
          where: {
            tenantId,
            employeeId: shift.employeeId,
            id: { not: id },
            status: "SCHEDULED",
            start: { lt: range.end },
            end: { gt: range.start },
          },
        })
      )
        throw new ConflictException("Overlapping shift");
    }
    const result = await db().timePlan.update({
      where: { id, tenantId, revision, status: "SCHEDULED" },
      data: {
        ...(range ?? { status: "CANCELLED" }),
        revision: { increment: 1 },
      },
    });
    await recordAudit(db(), user, "UPDATED", "EMPLOYEE", shift.employeeId, [
      range ? "shiftEdited" : "shiftCancelled",
      id,
    ]);
    return result;
  }
  @Post("correction/:id")
  async request(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) attendanceId: string,
    @Body() body: Interval,
  ) {
    const { tenantId } = user,
      range = interval(body);
    const original = await db().attendance.findFirst({
      where: {
        id: attendanceId,
        tenantId,
        employee: { userId: user.userId },
        end: { not: null },
      },
    });
    if (!original) throw new NotFoundException();
    if (range.end > new Date())
      throw new BadRequestException("Choose a completed interval");
    if (
      await db().timePlan.count({
        where: { tenantId, attendanceId, status: "PENDING" },
      })
    )
      throw new ConflictException("Correction already pending");
    return db().timePlan.create({
      data: {
        tenantId,
        employeeId: original.employeeId,
        attendanceId,
        ...range,
        status: "PENDING",
      },
    });
  }
  @Post("review/:id")
  @Roles(...admin)
  async review(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: Decision,
  ) {
    const { tenantId } = user;
    const plan = await db().timePlan.findFirst({
      where: {
        id,
        tenantId,
        status: "PENDING",
        employee: { userId: { not: user.userId } },
      },
    });
    if (!plan?.attendanceId) throw new NotFoundException();
    const { employeeId, start, end, attendanceId } = plan;
    if (body.status === "APPROVED") {
      if (
        await db().attendance.count({
          where: {
            tenantId,
            employeeId,
            id: { not: attendanceId },
            start: { lt: end },
            OR: [{ end: null }, { end: { gt: start } }],
          },
        })
      )
        throw new ConflictException("Overlapping attendance");
      const prior = await db().attendance.update({
        where: { tenantId, employeeId, id: attendanceId },
        data: { start, end },
      });
      if (!prior) throw new NotFoundException();
    }
    await db().auditEvent.create({
      data: {
        tenantId,
        actorId: user.userId,
        entityId: id,
        entityType: "TimePlan",
        action: body.status,
      },
    });
    return db().timePlan.update({
      where: { id, tenantId },
      data: { status: body.status },
    });
  }
  @Post("region/:id")
  @Roles(...admin)
  async region(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: Region,
  ) {
    const { tenantId } = user;
    await lockLeaves(db(), tenantId);
    if (
      body.region &&
      !(await db().workCalendar.count({
        where: { tenantId, region: body.region },
      }))
    )
      throw new BadRequestException("Publish the regional calendar first.");
    const result = await db().employee.updateMany({
      where: { tenantId, id, archivedAt: null, status: { not: "EXITED" } },
      data: { region: body.region },
    });
    if (!result.count) throw new NotFoundException();
    await recordAudit(db(), user, "UPDATED", "EMPLOYEE", id, ["region"]);
    return { region: body.region };
  }

  @Post("recurrence/:id")
  @Roles(...admin)
  async recurrence(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: Recurrence,
  ) {
    const { tenantId } = user;
    const today = new Date().toISOString().slice(0, 7);
    if (body.days && body.start < today)
      throw new BadRequestException("Choose this month or a later month.");
    const data = {
      monthlyCredit: body.days,
      creditStart: body.days ? body.start : null,
      creditActor: body.days ? user.userId : null,
    };
    const result = await db().employee.updateMany({
      where: { tenantId, id, archivedAt: null, status: { not: "EXITED" } },
      data,
    });
    if (!result.count) throw new NotFoundException();
    await db().auditEvent.create({
      data: {
        tenantId,
        actorId: user.userId,
        entityType: "Employee",
        entityId: id,
        action: "ACCRUAL_SETTINGS",
        changes: { days: body.days, start: data.creditStart },
      },
    });
    return { days: body.days };
  }

  @Post("credit")
  @Roles(...admin)
  async credit(@CurrentUser() user: AuthenticatedUser, @Body() body: Credit) {
    return postCredit(db(), user, body);
  }
}

export async function postCredit(
  tx: ReturnType<typeof db>,
  user: Pick<AuthenticatedUser, "userId" | "tenantId">,
  body: Credit,
  automatic = false,
) {
  const { tenantId } = user,
    { employeeId, year, month, days } = body;
  await lockLeaves(tx, tenantId);
  if (
    !(await tx.employee.findFirst({
      where: {
        tenantId,
        id: employeeId,
        archivedAt: null,
        status: { not: "EXITED" },
      },
    }))
  )
    throw new NotFoundException();
  const period = year + "-" + month;
  const scope = { tenantId, entityId: employeeId, entityType: "EarnedLeave" };
  if (
    await tx.auditEvent.count({
      where: { ...scope, changes: { path: ["period"], equals: period } },
    })
  ) {
    if (automatic) return null;
    throw new ConflictException("Credit already posted");
  }
  const earned = async (y: number) =>
    (await balances(tx, tenantId, employeeId, y)).find(
      (b) => b.leaveType === "EARNED",
    )!;
  const current = await earned(year);
  if (current.allowanceDays === null)
    throw new ConflictException(
      "Configure earned leave before posting credits",
    );
  if (!month && days > ((await earned(year - 1)).remainingDays ?? 0))
    throw new ConflictException("Exceeds unused prior-year allowance");
  const allowanceDays = current.allowanceDays + days;
  if (allowanceDays > 366) throw new ConflictException("Annual limit exceeded");
  const key = { tenantId, employeeId, year, leaveType: "EARNED" as const };
  if (!month) {
    const previous = await earned(year - 1);
    const prevKey = { ...key, year: year - 1 };
    const newDays = previous.allowanceDays! - days;
    await tx.employeeAllowance.upsert({
      where: { tenantId_employeeId_year_leaveType: prevKey },
      create: { ...prevKey, allowanceDays: newDays },
      update: { allowanceDays: newDays },
    });
  }
  await tx.auditEvent.create({
    data: {
      ...scope,
      actorId: user.userId,
      action: month ? "ACCRUAL" : "CARRYOVER",
      changes: { period, days, automatic },
    },
  });
  return tx.employeeAllowance.upsert({
    where: { tenantId_employeeId_year_leaveType: key },
    create: { ...key, allowanceDays },
    update: { allowanceDays },
  });
}
