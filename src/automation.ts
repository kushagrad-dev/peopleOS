import { failedJob } from "./metrics";
import {
  Injectable,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from "@nestjs/common";
import { readFile } from "node:fs/promises";
import { PrismaService } from "./prisma/prisma.services";
import { lockWorkspace } from "./prisma/workspace";
import { remind, dispatchDecisions } from "./modules/auth/mail";
import { postCredit } from "./modules/leaves/planning.controller";

@Injectable()
export class Automation
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  constructor(private readonly client: PrismaService) {}
  private timer?: NodeJS.Timeout;
  private running = false;
  onApplicationBootstrap() {
    if (!process.env.WORKSPACE_JOB_FILE) return;
    this.timer = setInterval(() => void this.run(), 15 * 60000);
    this.timer.unref();
    void this.run();
  }
  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      const ids = await readFile(process.env.WORKSPACE_JOB_FILE!, "utf8");
      for (const id of new Set(ids.trim().split(/\s+/))) {
        if (!/^[0-9a-f-]{36}$/.test(id)) continue;
        try {
          await this.processScope(id);
        } catch { failedJob();
          console.warn("Workspace job unavailable. Retrying next interval.");
        }
      }
    } catch { failedJob();
      console.warn("Workspace job index unavailable. Retrying next interval.");
    } finally {
      this.running = false;
    }
  }

  async processScope(tenantId: string, now = new Date()) {
    const month = now.toISOString().slice(0, 7);
    const [credits, recipients] = await this.client.inTenant(
      tenantId,
      async (tx) =>
        Promise.all([
          tx.employee.findMany({
            where: {
              tenantId,
              monthlyCredit: { gt: 0 },
              creditStart: { lte: month },
              archivedAt: null,
              status: { not: "EXITED" },
            },
            select: { id: true },
          }),
          tx.user.findMany({
            where: {
              tenantId,
              status: "ACTIVE",
              emailNotices: true,
              notifications: { some: { readAt: null } },
              OR: [
                { lastDigest: null },
                { lastDigest: { lt: new Date(+now - 86400000) } },
              ],
            },
            select: { id: true },
          }),
        ]),
    );
    for (const { id } of credits) {
      try {
        await this.client.inTenant(tenantId, async (tx) => {
          await lockWorkspace(tx, tenantId);
          const employee = await tx.employee.findFirst({
            where: {
              id,
              tenantId,
              archivedAt: null,
              status: { not: "EXITED" },
              OR: [{ joiningDate: null }, { joiningDate: { lte: now } }],
            },
            select: {
              monthlyCredit: true,
              creditStart: true,
              creditActor: true,
            },
          });
          if (
            !employee?.creditActor ||
            !employee.monthlyCredit ||
            !employee.creditStart ||
            employee.creditStart > month ||
            employee.creditStart.slice(0, 4) !== month.slice(0, 4)
          )
            return;
          const actor = await tx.user.findFirst({
            where: {
              id: employee.creditActor,
              tenantId,
              status: "ACTIVE",
              role: { in: ["OWNER", "ADMIN", "HR_MANAGER"] },
            },
            select: { id: true },
          });
          if (actor)
            await postCredit(
              tx,
              { tenantId, userId: actor.id },
              {
                employeeId: id,
                year: now.getUTCFullYear(),
                month: now.getUTCMonth() + 1,
                days: employee.monthlyCredit,
              },
              true,
            );
        });
      } catch { failedJob();
        console.warn(
          "Monthly credit deferred. Check earned leave limits and policy.",
        );
      }
    }
    await dispatchDecisions(this.client,tenantId);
    for (const { id } of recipients) {
      try {
        await remind(this.client, tenantId, id);
      } catch { failedJob();
        console.warn("Digest deferred until next interval.");
      }
    }
  }
}
