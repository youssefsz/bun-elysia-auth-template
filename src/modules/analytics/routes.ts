import { Elysia } from "elysia";
import type { AppConfig } from "@/config/env";
import type { AdminService } from "@/modules/admin/service";
import type { AnalyticsService } from "./service";

const token = (request: Request, cookie: Record<string, { value?: unknown }>, name: string) => {
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const value = cookie[name]?.value;
  return bearer ?? (typeof value === "string" ? value : null);
};

export const createAnalyticsRoutes = (deps: { adminService: AdminService; config: AppConfig; service: AnalyticsService }) =>
  new Elysia({ prefix: "/admin/analytics" })
    .get("/overview", async ({ cookie, request }) => { await deps.adminService.require(token(request, cookie, deps.config.adminSessionCookieName), "analytics.read"); return deps.service.overview(); })
    .get("/users", async ({ cookie, request }) => { await deps.adminService.require(token(request, cookie, deps.config.adminSessionCookieName), "analytics.read"); return deps.service.read("users"); })
    .get("/onboarding", async ({ cookie, request }) => { await deps.adminService.require(token(request, cookie, deps.config.adminSessionCookieName), "analytics.read"); return deps.service.read("onboarding"); })
    .get("/subscriptions", async ({ cookie, request }) => { await deps.adminService.require(token(request, cookie, deps.config.adminSessionCookieName), "analytics.read"); return deps.service.read("subscriptions"); })
    .get("/operations", async ({ cookie, request }) => { await deps.adminService.require(token(request, cookie, deps.config.adminSessionCookieName), "analytics.read"); return deps.service.read("operations"); });
