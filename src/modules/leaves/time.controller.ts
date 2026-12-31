import { UseInterceptors } from "@nestjs/common";
import { WorkspaceInterceptor } from "../../prisma/workspace";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsInt,
  Matches,
  Max,
  Min,
} from "class-validator";
import { Role, WorkCalendar } from "@prisma/client";
import { db } from "../../prisma/workspace";
import { PrismaService } from "../../prisma/prisma.services";
import {
  AuthenticatedUser,
  CurrentUser,
} from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";

class CalendarDto {
  @IsInt() @Min(0) revision!: number;
  @IsArray()
  @ArrayUnique()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  workingDays!: number[];
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(366)
  @IsDateString({ strict: true }, { each: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true })
  holidays!: string[];
}

export function chargeDays(
  calendar: Pick<WorkCalendar, "workingDays" | "holidays"> | null,
  start: Date,
  end: Date,
) {
  const holidays = new Set(calendar?.holidays);
  let count = 0;
  for (
    const day = new Date(start);
    day <= end;
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    if (
      !calendar ||
      (calendar.workingDays.includes(day.getUTCDay()) &&
        !holidays.has(day.toISOString().slice(0, 10)))
    )
      count++;
  }
  return count;
}

@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(WorkspaceInterceptor)
@Controller("time")
export class TimeController {
  constructor(private readonly client: PrismaService) {}
  private get tx() {
    return db();
  }
  @Get("regions")
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async regions(@CurrentUser() actor: AuthenticatedUser) {
    const rows = await this.tx.workCalendar.findMany({
      where: { tenantId: actor.tenantId, region: { not: "" } },
      select: { region: true },
      distinct: ["region"],
      orderBy: { region: "asc" },
    });
    return rows.map((row) => row.region);
  }
  @Get("calendar/:year")
  async calendar(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("year", ParseIntPipe) year: number,
    @Query("region") requested = "",
  ) {
    if (typeof requested !== "string" || !/^[A-Z0-9-]{0,24}$/.test(requested))
      throw new BadRequestException("Invalid region");
    const canEdit = [Role.OWNER, Role.ADMIN, Role.HR_MANAGER].some(
      (role) => role === actor.role,
    );
    const region = canEdit
      ? requested
      : ((
          await this.tx.employee.findFirst({
            where: { tenantId: actor.tenantId, userId: actor.userId },
            select: { region: true },
          })
        )?.region ?? "");
    if (year < 2020 || year > 2100)
      throw new BadRequestException("Choose a year from 2020 through 2100");
    return (
      (await this.tx.workCalendar.findFirst({
        where: { tenantId: actor.tenantId, year, region },
        orderBy: { revision: "desc" },
      })) ??
      (!canEdit && region
        ? await this.tx.workCalendar.findFirst({
            where: { tenantId: actor.tenantId, year, region: "" },
            orderBy: { revision: "desc" },
          })
        : null) ?? {
        region: "",
        year,
        workingDays: [0, 1, 2, 3, 4, 5, 6],
        holidays: [],
        revision: 0,
      }
    );
  }
  @Post("calendar/:year")
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async save(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("year", ParseIntPipe) year: number,
    @Body() body: CalendarDto,
    @Query("region") region = "",
  ) {
    const current = await this.calendar(actor, year, region);
    if (current.revision !== body.revision)
      throw new ConflictException(
        "Calendar has changed. Reload before saving.",
      );
    if (body.holidays.some((date) => !date.startsWith(year + "-")))
      throw new BadRequestException(
        "Holiday dates must be in the selected year",
      );
    const data = await this.tx.workCalendar.create({
      data: {
        tenantId: actor.tenantId,
        year,
        region,
        workingDays: body.workingDays,
        holidays: body.holidays.sort(),
        revision: current.revision + 1,
      },
    });
    await this.tx.auditEvent.create({
      data: {
        actorId: actor.userId,
        tenantId: actor.tenantId,
        entityType: "WorkCalendar",
        entityId: data.id,
        action: "PUBLISHED",
      },
    });
    return data;
  }
  private async profile(actor: AuthenticatedUser) {
    return this.tx.employee.findFirst({
      where: {
        tenantId: actor.tenantId,
        userId: actor.userId,
        archivedAt: null,
        status: { not: "EXITED" },
      },
      select: { id: true },
    });
  }
  @Get("attendance")
  async mine(@CurrentUser() user: AuthenticatedUser) {
    const employee = await this.profile(user);
    if (!employee) return { linked: false, shifts: [] };
    const shifts = await this.tx.attendance.findMany({
      where: { tenantId: user.tenantId, employeeId: employee.id },
      orderBy: { start: "desc" },
      take: 31,
    });
    return { linked: true, shifts };
  }
  @Post("attendance/start")
  async start(@CurrentUser() user: AuthenticatedUser) {
    const employee = await this.profile(user);
    if (!employee) throw new NotFoundException("No linked employee");
    const data = { tenantId: user.tenantId, employeeId: employee.id };
    if (await this.tx.attendance.findFirst({ where: { ...data, end: null } }))
      throw new ConflictException("You are already clocked in");
    return this.tx.attendance.create({ data });
  }
  @Post("attendance/:id/end")
  async end(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const employee = await this.profile(user);
    if (!employee) throw new NotFoundException("No linked employee");
    const where = {
      id,
      tenantId: user.tenantId,
      employeeId: employee.id,
      end: null,
    };
    const result = await this.tx.attendance.updateMany({
      where,
      data: { end: new Date() },
    });
    if (!result.count) throw new ConflictException("No matching open shift");
    return { closed: true };
  }
  @Get("team")
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER, Role.MANAGER)
  async team(@CurrentUser() user: AuthenticatedUser) {
    const manager = user.role === "MANAGER" ? await this.profile(user) : null;
    if (user.role === "MANAGER" && !manager)
      throw new NotFoundException("No linked manager");
    const shifts = await this.tx.attendance.findMany({
      where: {
        tenantId: user.tenantId,
        ...(manager ? { employee: { managerUserId: user.userId } } : {}),
      },
      include: { employee: { select: { fullName: true, employeeCode: true } } },
      orderBy: { start: "desc" },
      take: 100,
    });
    return { shifts };
  }
}
