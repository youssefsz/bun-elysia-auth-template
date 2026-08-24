import { z } from "zod";
import { paywallContexts } from "./types";

const base = z.object({ id: z.string().uuid(), occurredAt: z.string().datetime({ offset: true }) });
const noProperties = z.object({}).strict().optional();
const stepProperties = z.object({ stepId: z.string().regex(/^[a-z0-9_-]{1,64}$/), stepIndex: z.number().int().min(0).max(100) }).strict();
const durationProperties = z.object({ durationMs: z.number().int().min(0).max(86_400_000) }).strict().optional();
const paywallProperties = z.object({ context: z.enum(paywallContexts) }).strict();

export const telemetryEventSchema = z.discriminatedUnion("name", [
  base.extend({ name: z.literal("app_opened"), properties: noProperties }).strict(),
  base.extend({ name: z.literal("onboarding_started"), properties: noProperties }).strict(),
  base.extend({ name: z.literal("onboarding_step_viewed"), properties: stepProperties }).strict(),
  base.extend({ name: z.literal("onboarding_step_completed"), properties: stepProperties }).strict(),
  base.extend({ name: z.literal("onboarding_completed"), properties: durationProperties }).strict(),
  base.extend({ name: z.literal("paywall_viewed"), properties: paywallProperties }).strict(),
  base.extend({ name: z.literal("paywall_dismissed"), properties: paywallProperties }).strict(),
]);

export const telemetryBatchSchema = z.object({
  events: z.array(z.unknown()),
  installationId: z.string().uuid(),
}).strict();
