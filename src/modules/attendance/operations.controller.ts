import { Type } from 'class-transformer';
import { ArrayMinSize, ArrayMaxSize, IsArray, IsBoolean, ValidateNested } from 'class-validator';
import { CreateEmployeeDto } from '../employees/dto/create-employee.dto';
import { lockSeats, usage } from '../billing/entitlements';
import { recordAudit } from '../audit/audit-event';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { IsIn, IsString, Length, Matches } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.services';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser, type AuthenticatedUser as Actor } from '../auth/decorators/current-user.decorator';
import { workDay, minutes } from './time';

class Profile {
  @IsString() @Length(0,80) preferredName!: string;
  @Matches(/^[+0-9 ()-]{0,24}$/) contactPhone!: string;
}
class Checklist {
  @IsIn(['orientation','equipment','paperwork']) task!: 'orientation'|'equipment'|'paperwork';
  @IsBoolean() done!: boolean;
}
class HolidayInput {
  @IsString() day!: string;
  @IsString() @Length(1,80) name!: string;
}
class ImportInput {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100)
  @ValidateNested({ each: true }) @Type(() => CreateEmployeeDto)
  rows!: CreateEmployeeDto[];
}
function requireHR(a: Actor) {
  if (!hr(a)) throw new ForbiddenException();
}
class Change {
  @Matches(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/) start!: string;
  @Matches(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/) end!: string;
  @IsString() @Length(3,300) reason!: string;
}
class Decision { @IsIn(['Approved','Rejected']) status!: string; }
function hr(a: Actor) {
  return a.role === Role.OWNER || a.role === Role.ADMIN || a.role === Role.HR_MANAGER;
}
function dayOf(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(+date) || date.toISOString().slice(0,10) !== value)
    throw new BadRequestException('Invalid date');
  return date;
}
async function team(tx: Prisma.TransactionClient, a: Actor) {
  if (!hr(a) && a.role !== Role.MANAGER) throw new ForbiddenException();
  return tx.user.findMany({
    where: { tenantId: a.tenantId, ...(hr(a) ? {} : {
      employee: { is: { managerUserId: a.userId, archivedAt: null, tenantId: a.tenantId } },
    }) }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' },
  });
}

@Controller('operations')
@UseGuards(JwtAuthGuard)
export class OperationsController {
  constructor(private readonly db: PrismaService) {}

  @Get('corrections')
  mine(@CurrentUser() { tenantId, userId }: Actor) {
    return this.db.inTenant(tenantId, tx => tx.correction.findMany({
      where: { tenantId, userId }, orderBy: { created: 'desc' }, take: 10,
    }));
  }

  @Post('corrections')
  async request(@CurrentUser() { tenantId, userId }: Actor, @Body() body: Change) {
    const day = dayOf(body.start.slice(0,10));
    dayOf(body.end.slice(0,10));
    const start = new Date(body.start + ':00+05:30');
    const end = new Date(body.end + ':00+05:30');
    const reason = body.reason.trim();
    if (!(end > start && +end <= Date.now() && +end - +start <= 86400000 &&
      +workDay(start) === +day && reason.length >= 3))
      throw new BadRequestException('Enter a completed shift of up to 24 hours and a reason.');
    try {
      return await this.db.inTenant(tenantId, tx => tx.correction.create({
        data: { tenantId, userId, day, start, end, reason },
      }));
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException('Already pending for this day');
      throw e;
    }
  }

  @Get('team')
  summary(@CurrentUser() a: Actor, @Query('day') value: string) {
    const day = dayOf(value);
    const tenantId = a.tenantId;
    return this.db.inTenant(tenantId, async tx => {
      const people = await team(tx, a);
      const scope = { tenantId, userId: { in: people.map(p => p.id) } };
      const shifts = await tx.attendanceShift.findMany({ where: { ...scope, day } });
      const pending = await tx.correction.findMany({
        where: { ...scope, status: 'Pending', NOT: { userId: a.userId } }, orderBy: { created: 'asc' },
      });
      return { pending, people: people.map(p => {
        const shift = shifts.find(s => s.userId === p.id);
        return { ...p, shift, minutes: shift ? minutes(shift.startedAt, shift.endedAt ?? new Date()) : 0 };
      }) };
    });
  }

  @Post('corrections/:id')
  review(@CurrentUser() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() body: Decision) {
    const tenantId = a.tenantId;
    return this.db.inTenant(tenantId, async tx => {
      const people = await team(tx, a);
      const row = await tx.correction.findFirst({ where: { id, tenantId } });
      if (!row || row.userId === a.userId || !people.some(p => p.id === row.userId))
        throw new ForbiddenException();
      const { userId, day, start: startedAt, end: endedAt } = row;
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
      const result = await tx.correction.updateMany({
        where: { id, tenantId, status: 'Pending' },
        data: { status: body.status, reviewer: a.userId, reviewed: new Date() },
      });
      if (!result.count) throw new ConflictException('Already reviewed');
      if (body.status === 'Approved') {
        const overlap = await tx.attendanceShift.findFirst({ where: {
          tenantId, userId, day: { not: day }, startedAt: { lt: endedAt },
          OR: [{ endedAt: null }, { endedAt: { gt: startedAt } }],
        } });
        if (overlap) throw new ConflictException('Overlaps another shift');
        await tx.attendanceShift.upsert({
          where: { tenantId_userId_day: { tenantId, userId, day } },
          create: { tenantId, userId, day, startedAt, endedAt }, update: { startedAt, endedAt },
        });
      }
      return { status: body.status };
    });
  }

  @Get('workspace')
  workspace(@CurrentUser() a: Actor) {
    const tenantId = a.tenantId;
    return this.db.inTenant(tenantId, async tx => {
      const profile = await tx.user.findFirstOrThrow({
        where: { tenantId, id: a.userId },
        select: { fullName: true, email: true, preferredName: true, contactPhone: true,
          employee: { select: { jobTitle: true, employeeCode: true } } },
      });
      const holidays = await tx.holiday.findMany({ where: { tenantId }, orderBy: { day: 'asc' } });
      const employees = hr(a) ? await tx.employee.findMany({
        where: { tenantId, archivedAt: null, status: { not: 'EXITED' } },
        select: { id: true, employeeCode: true, fullName: true, orientation: true, equipment: true, paperwork: true },
        orderBy: { fullName: 'asc' },
      }) : [];
      return { profile, holidays, employees };
    });
  }

  @Post('profile')
  profile(@CurrentUser() a: Actor, @Body() b: Profile) {
    return this.db.inTenant(a.tenantId, tx => tx.user.updateMany({
      where: { tenantId: a.tenantId, id: a.userId },
      data: { preferredName: b.preferredName.trim(), contactPhone: b.contactPhone.trim() },
    }));
  }

  @Post('checklist/:id')
  checklist(@CurrentUser() a: Actor, @Param('id',ParseUUIDPipe) id: string, @Body() b: Checklist) {
    requireHR(a);
    return this.db.inTenant(a.tenantId, async tx => {
      const result = await tx.employee.updateMany({
        where: { id, tenantId: a.tenantId, archivedAt: null, status: { not: 'EXITED' } },
        data: { [b.task]: b.done },
      });
      if (!result.count) throw new BadRequestException('Employee unavailable');
      await recordAudit(tx, a, 'UPDATED', 'EMPLOYEE', id, [b.task]);
      return result;
    });
  }

  @Post('holidays')
  holiday(@CurrentUser() a: Actor, @Body() b: HolidayInput) {
    requireHR(a);
    const name = b.name.trim();
    if (!name) throw new BadRequestException('Enter a holiday name');
    return this.db.inTenant(a.tenantId, tx => tx.holiday.createMany({
      data: [{ tenantId: a.tenantId, day: dayOf(b.day), name }], skipDuplicates: true,
    })).then(result => {
      if (!result.count) throw new ConflictException('Holiday already exists');
      return result;
    });
  }

  @Post('holidays/:day/remove')
  remove(@CurrentUser() a: Actor, @Param('day') day: string) {
    requireHR(a);
    return this.db.inTenant(a.tenantId, tx => tx.holiday.deleteMany({
      where: { tenantId: a.tenantId, day: dayOf(day) },
    }));
  }

  @Post('import')
  async importRows(@CurrentUser() a: Actor, @Body() input: ImportInput) {
    requireHR(a);
    const tenantId = a.tenantId;
    try {
      return await this.db.inTenant(tenantId, async tx => {
        await lockSeats(tx, tenantId);
        const { seatsUsed, seatLimit } = await usage(tx, tenantId);
        if (seatsUsed + input.rows.length > seatLimit)
          throw new ConflictException('Not enough employee seats for this file.');
        const data = input.rows.map(({ employeeCode, fullName, workEmail, jobTitle, departmentId, joiningDate }) => {
          if (departmentId || joiningDate || !employeeCode || !fullName || !workEmail)
            throw new BadRequestException('Use only employeeCode, fullName, workEmail and jobTitle.');
          return { tenantId, employeeCode, fullName, workEmail, jobTitle };
        });
        const added = await tx.employee.createManyAndReturn({ data, select: { id: true } });
        await tx.auditEvent.createMany({ data: added.map(({ id }) => ({
          tenantId, actorId: a.userId, entityId: id, entityType: 'EMPLOYEE', action: 'CREATED', changedFields: ['import'],
        })) });
        return { count: added.length };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException('Duplicate employee code or email. Nothing imported.');
      throw e;
    }
  }
}
