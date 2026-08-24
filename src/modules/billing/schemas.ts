import { z } from "zod";

export const revenueCatWebhookEventSchema = z.object({
  aliases: z.array(z.string()).optional(),
  app_id: z.string(),
  app_user_id: z.string(),
  environment: z.enum(["SANDBOX", "PRODUCTION"]),
  id: z.string().min(1),
  product_id: z.string().optional(),
  transferred_from: z.array(z.string()).optional(),
  transferred_to: z.array(z.string()).optional(),
  type: z.string().min(1),
}).passthrough();

export const revenueCatWebhookBodySchema = z.object({
  event: revenueCatWebhookEventSchema,
}).passthrough();
