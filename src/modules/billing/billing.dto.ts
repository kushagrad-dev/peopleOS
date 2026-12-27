import { IsEnum, IsInt, IsUUID, Max, Min } from 'class-validator';
import { SubscriptionPlan, SubscriptionStatus } from '@prisma/client';

export class SandboxPlanDto {
  @IsEnum(SubscriptionPlan)
  plan!: SubscriptionPlan;
}

export class BillingEventDto {
  @IsUUID()
  eventId!: string;

  @IsUUID()
  tenantId!: string;

  @IsInt() @Min(1) @Max(2147483647)
  version!: number;

  @IsEnum(SubscriptionPlan)
  plan!: SubscriptionPlan;

  @IsEnum(SubscriptionStatus)
  status!: SubscriptionStatus;
}
