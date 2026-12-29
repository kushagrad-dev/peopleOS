import { OperationsController } from './operations.controller';
import { ConflictException, Controller, Get, Header, Module, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaModule } from '../../prisma/prisma.module';
import { PrismaService } from '../../prisma/prisma.services';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { minutes, workDay } from './time';

@Controller('attendance')
@UseGuards(JwtAuthGuard)
export class AttendanceController {
  constructor(private readonly db: PrismaService) {}

  @Get('me')
  @Header('Cache-Control', 'no-store')
  history(@CurrentUser() { tenantId, userId }: AuthenticatedUser) {
    return this.db.inTenant(tenantId, async tx => {
      const rows = await tx.attendanceShift.findMany({
        where: { tenantId, userId }, orderBy: { day: 'desc' }, take: 7,
        select: { day: true, startedAt: true, endedAt: true },
      });
      const now = new Date();
      return {
        today: workDay(now),
        shifts: rows.map(row => ({ ...row, minutes: minutes(row.startedAt, row.endedAt ?? now) })),
      };
    });
  }

  @Post('clock-in')
  async start(@CurrentUser() { tenantId, userId }: AuthenticatedUser) {
    try {
      await this.db.inTenant(tenantId, async tx => {
        const startedAt = new Date();
        await tx.attendanceShift.create({ data: { tenantId, userId, startedAt, day: workDay(startedAt) } });
      });
      return { success: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Already clocked in or finished for today.');
      }
      throw error;
    }
  }

  @Post('clock-out')
  async finish(@CurrentUser() { tenantId, userId }: AuthenticatedUser) {
    const result = await this.db.inTenant(tenantId, tx => tx.attendanceShift.updateMany({
      where: { tenantId, userId, endedAt: null }, data: { endedAt: new Date() },
    }));
    if (!result.count) throw new ConflictException('No active shift.');
    return { success: true };
  }
}

@Module({ imports: [PrismaModule, AuthModule], controllers: [AttendanceController, OperationsController] })
export class AttendanceModule {}
