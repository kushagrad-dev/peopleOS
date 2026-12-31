import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Headers,
  HttpCode,
  NotFoundException,
  Post,
  RawBodyRequest,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Request } from "express";
import { randomUUID } from "node:crypto";
import { isUUID } from "class-validator";
import Stripe from "stripe";
import { Role, SubscriptionStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.services";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import {
  CurrentUser,
  AuthenticatedUser,
} from "../auth/decorators/current-user.decorator";
import { SandboxPlanDto } from "./billing.dto";
import { lockSeats } from "./entitlements";

import { providerConfig } from "./provider-config";
function provider() {
  const config = providerConfig();
  if (!config) throw new NotFoundException("Test billing unavailable");
  return {
    ...config,
    client: new Stripe(config.key, { timeout: 3500, maxNetworkRetries: 0 }),
  };
}

export function statusOf(status: string): SubscriptionStatus {
  if (status === "active" || status === "trialing") return "ACTIVE";
  if (status === "canceled" || status === "incomplete_expired")
    return "CANCELLED";
  return "PAST_DUE";
}

@Controller("billing/provider")
export class ProviderController {
  constructor(private prisma: PrismaService) {}
  @Post("checkout")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER)
  async checkout(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: SandboxPlanDto,
  ) {
    const { client, prices, back } = provider();
    const { tenantId } = actor;
    if (body.plan === "STARTER")
      throw new BadRequestException("Manage your existing plan in the portal");
    const price = prices[body.plan];
    const current = await this.prisma.inTenant(tenantId, async (tx) => {
      await lockSeats(tx, tenantId);
      const sub = await tx.subscription.findUnique({ where: { tenantId } });
      if (sub?.providerSubscription && sub.status !== "CANCELLED")
        throw new ConflictException(
          "Manage the existing subscription in the portal",
        );
      const checkoutKey = sub?.checkoutKey ?? randomUUID();
      const providerCustomer =
        sub?.providerCustomer ??
        (
          await client.customers.create(
            { metadata: { tenantId } },
            { idempotencyKey: "workspace-" + tenantId },
          )
        ).id;
      return tx.subscription.upsert({
        where: { tenantId },
        create: { tenantId, checkoutKey, providerCustomer },
        update: { checkoutKey, providerCustomer },
      });
    });
    const days = Number(process.env.STRIPE_TRIAL_DAYS ?? 0);
    const trial =
      !current.providerSubscription &&
      Number.isInteger(days) &&
      days > 0 &&
      days <= 90
        ? days
        : undefined;
    const session = await client.checkout.sessions.create(
      {
        mode: "subscription",
        customer: current.providerCustomer!,
        line_items: [{ price, quantity: 1 }],
        subscription_data: {
          metadata: { tenantId, checkoutKey: current.checkoutKey! },
          trial_period_days: trial,
        },
        success_url: back,
        cancel_url: back,
      },
      { idempotencyKey: "checkout-" + current.checkoutKey },
    );
    return { url: session.url };
  }

  @Post("portal")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER)
  async portal(@CurrentUser() actor: AuthenticatedUser) {
    const { client, back } = provider();
    const customer = await this.prisma.inTenant(actor.tenantId, (tx) =>
      tx.subscription.findUnique({ where: { tenantId: actor.tenantId } }),
    );
    if (!customer?.providerCustomer) throw new NotFoundException();
    const session = await client.billingPortal.sessions.create({
      customer: customer.providerCustomer,
      return_url: back,
    });
    return { url: session.url };
  }

  @Post("events")
  @HttpCode(200)
  async event(
    @Req() req: RawBodyRequest<Request>,
    @Headers("stripe-signature") signature?: string,
  ) {
    const { client, secret, prices } = provider();
    if (!req.rawBody || !signature) throw new BadRequestException();
    let event: Stripe.Event;
    try {
      event = client.webhooks.constructEvent(req.rawBody, signature, secret);
    } catch {
      throw new BadRequestException("Invalid notification");
    }
    if (event.livemode || !event.type.startsWith("customer.subscription."))
      return { ignored: true };
    const incoming = event.data.object as Stripe.Subscription;
    const tenantId = incoming.metadata?.tenantId;
    if (!isUUID(tenantId)) return { ignored: true };
    return this.prisma.inTenant(tenantId, async (tx) => {
      await lockSeats(tx, tenantId);
      const saved = await tx.subscription.findUnique({ where: { tenantId } });
      if (
        !saved?.providerCustomer ||
        incoming.customer !== saved.providerCustomer
      )
        return { ignored: true };
      if (
        saved.providerSubscription !== incoming.id &&
        (!saved.checkoutKey ||
          saved.checkoutKey !== incoming.metadata.checkoutKey)
      )
        return { ignored: true };
      // Re-read provider state under the seat lock to handle reordered notifications.
      const latest = await client.subscriptions.retrieve(incoming.id);
      if (
        latest.customer !== saved.providerCustomer ||
        latest.metadata.tenantId !== tenantId ||
        latest.livemode
      )
        throw new BadRequestException();
      const price = latest.items.data[0]?.price.id;
      const plan =
        price === prices.GROWTH
          ? "GROWTH"
          : price === prices.SCALE
            ? "SCALE"
            : "STARTER";
      const status = statusOf(latest.status);
      const trialEnd = latest.trial_end
        ? new Date(latest.trial_end * 1000)
        : null;
      if (
        saved.providerSubscription === incoming.id &&
        saved.plan === plan &&
        saved.status === status &&
        saved.trialEnd?.getTime() === trialEnd?.getTime()
      )
        return { unchanged: true };
      await tx.subscription.update({
        where: { tenantId },
        data: {
          providerSubscription: latest.id,
          plan,
          status,
          trialEnd,
          checkoutKey: null,
          version: { increment: 1 },
        },
      });
      return { applied: true };
    });
  }
}
