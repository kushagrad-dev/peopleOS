import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../../../prisma/prisma.services';

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const action = context.getHandler().name;
    const address = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const key = createHmac('sha256', process.env.JWT_SECRET!)
      .update('request-window:'+action+':'+address).digest('hex');
    const limit = action === 'refresh' ? 100 : 20;
    // Atomic across API replicas, including the first request after expiry.
    const [row] = await this.prisma.$queryRaw<{attempts:number}[]>`
      INSERT INTO "RequestWindow" ("key",expires,attempts)
      VALUES (${key},now()+interval '15 minutes',1)
      ON CONFLICT ("key") DO UPDATE SET
        attempts = CASE WHEN "RequestWindow".expires <= now() THEN 1 ELSE LEAST("RequestWindow".attempts+1,101) END,
        expires = CASE WHEN "RequestWindow".expires <= now() THEN now()+interval '15 minutes' ELSE "RequestWindow".expires END
      RETURNING attempts`;
    if (row.attempts === 1)
      await this.prisma.requestWindow.deleteMany({where:{expires:{lte:new Date()}}});
    if (row.attempts > limit)
      throw new HttpException('Too many requests. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    return true;
  }
}
