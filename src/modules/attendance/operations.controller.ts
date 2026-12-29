import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { IsIn, IsString, Length, Matches } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.services';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser, type AuthenticatedUser as Actor } from '../auth/decorators/current-user.decorator';
import { workDay, minutes } from './time';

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
}
