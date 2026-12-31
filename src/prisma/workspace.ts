import { AsyncLocalStorage } from "node:async_hooks";
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { defer, lastValueFrom } from "rxjs";
import type { Request } from "express";
import type { AuthenticatedUser } from "../modules/auth/decorators/current-user.decorator";
import { PrismaService } from "./prisma.services";

type Tx = Prisma.TransactionClient;
const scope = new AsyncLocalStorage<Tx>();

export function db() {
  const tx = scope.getStore();
  if (!tx) throw new Error("Missing tenant transaction");
  return tx;
}

export async function lockWorkspace(tx: Tx, tenantId: string) {
  await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
}

@Injectable()
export class WorkspaceInterceptor implements NestInterceptor {
  constructor(private readonly client: PrismaService) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = req.user;
    if (!user) return next.handle();
    const { tenantId, userId, sessionId } = user;
    return defer(() => this.client.inTenant(tenantId, async tx => {
      if (req.method !== "GET") await lockWorkspace(tx, tenantId);
      if (!sessionId || !await tx.authSession.findFirst({
        where: { id: sessionId, tenantId, userId, revokedAt: null, expiresAt: { gt: new Date() },
          user: { status: "ACTIVE", role: user.role } },
        select: { id: true },
      })) throw new UnauthorizedException("Sign in again");
      return scope.run(tx, () => lastValueFrom(next.handle()));
    }));
  }
}
