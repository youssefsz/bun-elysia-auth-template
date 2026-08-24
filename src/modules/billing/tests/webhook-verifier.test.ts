import { createHmac } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { createTestConfig } from "@/test/config";
import { verifyRevenueCatWebhook } from "../webhook-verifier";

const config = createTestConfig({ revenueCatWebhookAuthorization: "Bearer webhook-placeholder", revenueCatWebhookHmacSecret: "webhook-hmac-placeholder", revenueCatWebhookReplayWindowSeconds: 300 });
const payload = { event: { app_id: "app-placeholder", app_user_id: "rc_customer", environment: "SANDBOX", id: "event-1", type: "INITIAL_PURCHASE" } };
const signed = (body: Uint8Array, timestamp = Math.floor(Date.now() / 1_000)) => {
  const signature = createHmac("sha256", config.revenueCatWebhookHmacSecret!).update(`${timestamp}.`).update(body).digest("hex");
  return new Headers({ authorization: config.revenueCatWebhookAuthorization!, "x-revenuecat-webhook-signature": `t=${timestamp},v1=${signature}` });
};

describe("RevenueCat webhook verification", () => {
  test("verifies authorization and the exact raw body", () => {
    const raw = new TextEncoder().encode(JSON.stringify(payload));
    expect(verifyRevenueCatWebhook(raw, signed(raw), config).id).toBe("event-1");
    const changed = new TextEncoder().encode(`${JSON.stringify(payload)} `);
    expect(() => verifyRevenueCatWebhook(changed, signed(raw), config)).toThrow("signature verification failed");
  });

  test("rejects replayed timestamps and malformed authorization", () => {
    const raw = new TextEncoder().encode(JSON.stringify(payload));
    expect(() => verifyRevenueCatWebhook(raw, signed(raw, Math.floor(Date.now() / 1_000) - 301), config)).toThrow("outside the allowed window");
    const headers = signed(raw);
    headers.set("authorization", "Bearer wrong");
    expect(() => verifyRevenueCatWebhook(raw, headers, config)).toThrow("authorization failed");
  });
});
