import { Elysia } from "elysia";
import type { AppConfig } from "@/config/env";
import type { AuthGuard } from "@/modules/auth/guard";
import { enforceTrustedBrowserOrigin } from "@/core/http/browser-origin";
import type { RequestRateLimiter } from "@/core/http/rate-limiter";
import { AppError } from "@/core/http/app-error";
import type { BillingService, RevenueCatWebhookWorker } from "./service";
import { verifyRevenueCatWebhook } from "./webhook-verifier";

export const createBillingRoutes = (deps: {
  authGuard: AuthGuard;
  config: AppConfig;
  rateLimiter: RequestRateLimiter;
  service: BillingService;
  worker: RevenueCatWebhookWorker;
}) => new Elysia()
  .get("/subscriptions/bootstrap", async ({ cookie, request, set, server }) => {
    deps.rateLimiter.enforce("account", request, set, server);
    const user = await deps.authGuard.require({ cookie, headers: request.headers });
    return deps.service.bootstrap(user.id);
  })
  .post("/subscriptions/refresh", async ({ cookie, request, set, server }) => {
    deps.rateLimiter.enforce("account", request, set, server);
    enforceTrustedBrowserOrigin(request, deps.config);
    const user = await deps.authGuard.require({ cookie, headers: request.headers });
    return deps.service.refresh(user.id);
  })
  .post("/integrations/revenuecat/webhook", async ({ request, set, server }) => {
    deps.rateLimiter.enforce("webhook", request, set, server);
    const rawBody = new Uint8Array(await request.arrayBuffer());
    if (rawBody.byteLength > deps.config.revenueCatWebhookMaxBodyBytes) {
      throw new AppError(413, "WEBHOOK_BODY_TOO_LARGE", "Webhook body is too large.");
    }
    const event = verifyRevenueCatWebhook(rawBody, request.headers, deps.config);
    const result = await deps.service.receiveWebhook(event);
    deps.worker.wake();
    set.status = 202;
    return result;
  }, { parse: "none" });
