import { Elysia } from "elysia";
import type { AppConfig } from "@/config/env";
import type { AuthGuard } from "@/modules/auth/guard";
import type { AuthService } from "@/modules/auth/service";
import type { RequestRateLimiter } from "@/core/http/rate-limiter";
import { AppError } from "@/core/http/app-error";
import type { TelemetryService } from "./service";

export const createTelemetryRoutes = (deps: {
  authGuard: AuthGuard;
  authService: AuthService;
  config: AppConfig;
  rateLimiter: RequestRateLimiter;
  service: TelemetryService;
}) => new Elysia({ prefix: "/telemetry" }).post("/events/batch", async ({ body, cookie, request, set, server }) => {
  deps.rateLimiter.enforce("telemetry", request, set, server);
  const bytes = new TextEncoder().encode(JSON.stringify(body)).byteLength;
  if (bytes > deps.config.telemetryMaxBatchBytes) throw new AppError(413, "TELEMETRY_BATCH_TOO_LARGE", "Telemetry batch is too large.");
  const token = deps.authGuard.readSessionToken({ cookie, headers: request.headers });
  const user = await deps.authService.getAuthenticatedUser(token);
  return deps.service.ingest(body, user?.id ?? null);
});
