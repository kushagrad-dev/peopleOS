import { Controller, Get, Query, ParseUUIDPipe, NotFoundException, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.services';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('audit')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER, Role.ADMIN)
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query('before',new ParseUUIDPipe({optional:true})) before?:string) {
    const events = await this.prisma.inTenant(user.tenantId, async (tx) => {
      if(before && !await tx.auditEvent.findFirst({where:{id:before,tenantId:user.tenantId},select:{id:true}}))throw new NotFoundException();
      return tx.auditEvent.findMany({
        ...(before ? {cursor:{id:before},skip:1}:{}),
        select:{id:true,actorId:true,entityId:true,entityType:true,action:true,changedFields:true,createdAt:true},
        where: { tenantId: user.tenantId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 101,
      });
    });
    return { events:events.slice(0,100), next:events.length>100 ? events[99].id : null };
  }
}
