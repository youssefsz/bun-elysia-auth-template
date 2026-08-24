import { createHmac, timingSafeEqual } from "node:crypto";
import type { AppConfig } from "@/config/env";
import { AppError } from "@/core/http/app-error";
import { revenueCatWebhookBodySchema } from "./schemas";

const safeEqual = (left: string, right: string) => {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.byteLength === rightBytes.byteLength && timingSafeEqual(leftBytes, rightBytes);
};

export const verifyRevenueCatWebhook = (
  rawBody: Uint8Array,
  headers: Headers,
  config: AppConfig,
) => {
  const authorization = headers.get("authorization") ?? "";
  if (!config.revenueCatWebhookAuthorization || !safeEqual(authorization, config.revenueCatWebhookAuthorization)) {
    throw new AppError(401, "INVALID_WEBHOOK_AUTHORIZATION", "Webhook authorization failed.");
  }
  const header = headers.get("x-revenuecat-webhook-signature") ?? "";
  const parts = Object.fromEntries(header.split(",").flatMap((part) => {
    const index = part.indexOf("=");
    return index > 0 ? [[part.slice(0, index).trim(), part.slice(index + 1).trim()]] : [];
  }));
  const timestamp = parts.t;
  const signature = parts.v1;
  if (!timestamp || !signature || !/^\d+$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(signature)) {
    throw new AppError(401, "INVALID_WEBHOOK_SIGNATURE", "Webhook signature is malformed.");
  }
  if (Math.abs(Math.floor(Date.now() / 1_000) - Number(timestamp)) > config.revenueCatWebhookReplayWindowSeconds) {
    throw new AppError(401, "WEBHOOK_SIGNATURE_EXPIRED", "Webhook signature timestamp is outside the allowed window.");
  }
  const prefix = new TextEncoder().encode(`${timestamp}.`);
  const signed = new Uint8Array(prefix.byteLength + rawBody.byteLength);
  signed.set(prefix);
  signed.set(rawBody, prefix.byteLength);
  const computed = createHmac("sha256", config.revenueCatWebhookHmacSecret!).update(signed).digest("hex");
  if (!safeEqual(computed, signature.toLowerCase())) {
    throw new AppError(401, "INVALID_WEBHOOK_SIGNATURE", "Webhook signature verification failed.");
  }
  let decoded: unknown;
  try { decoded = JSON.parse(new TextDecoder().decode(rawBody)); } catch {
    throw new AppError(400, "INVALID_WEBHOOK_BODY", "Webhook body must be valid JSON.");
  }
  const parsed = revenueCatWebhookBodySchema.safeParse(decoded);
  if (!parsed.success) throw new AppError(400, "INVALID_WEBHOOK_BODY", "Webhook body is invalid.");
  return parsed.data.event;
};
