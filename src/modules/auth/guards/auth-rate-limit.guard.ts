import {
  CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly attempts = new Map<string, { count: number; until: number }>();
  private readonly windowMs = 15 * 60 * 1000;

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const now = Date.now();
    const action = context.getHandler().name;
    const key = `${req.ip ?? req.socket.remoteAddress ?? 'unknown'}:${action}`;
    const limit = action === 'refresh' ? 100 : 20;
    let entry = this.attempts.get(key);

    if (!entry || entry.until <= now) {
      if (this.attempts.size >= 10000) {
        for (const [id, value] of this.attempts) {
          if (value.until <= now) this.attempts.delete(id);
        }
        if (this.attempts.size >= 10000) {
          throw new HttpException('Try again later', HttpStatus.TOO_MANY_REQUESTS);
        }
      }
      entry = { count: 0, until: now + this.windowMs };
      this.attempts.set(key, entry);
    }

    if (++entry.count > limit) {
      throw new HttpException('Too many requests. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
