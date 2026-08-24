import { Elysia } from "elysia";
import type { AppConfig } from "@/config/env";
import { enforceTrustedBrowserOrigin } from "@/core/http/browser-origin";
import type { RequestRateLimiter } from "@/core/http/rate-limiter";
import { AppError } from "@/core/http/app-error";
import { adminLoginSchema, adminPasswordSchema, assignAdminRolesSchema, blockUserSchema, createAdminSchema, entitlementGrantSchema, privilegedReasonSchema, resetAdminPasswordSchema, roleSchema } from "./schemas";
import type { AdminService } from "./service";

const readToken = (request: Request, cookie: Record<string, { value?: unknown }>, name: string) => {
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const cookieValue = cookie[name]?.value;
  return bearer ?? (typeof cookieValue === "string" ? cookieValue : null);
};
const idempotencyKey = (request: Request) => {
  const value = request.headers.get("idempotency-key")?.trim();
  if (!value || value.length > 200) throw new AppError(400, "IDEMPOTENCY_KEY_REQUIRED", "A valid Idempotency-Key header is required.");
  return value;
};
interface AdminCookie { remove(): void; set(value: { httpOnly: boolean; maxAge: number; path: string; sameSite: "strict"; secure: boolean; value: string }): void; value?: unknown }
const setCookie = (cookie: Record<string, AdminCookie>, config: AppConfig, token: string) => {
  cookie[config.adminSessionCookieName].set({ httpOnly: true, maxAge: config.adminSessionAbsoluteTtlSeconds, path: "/api/v1/admin", sameSite: "strict", secure: config.isProduction, value: token });
};
const clearCookie = (cookie: Record<string, AdminCookie>, config: AppConfig) => cookie[config.adminSessionCookieName].remove();

export const createAdminRoutes = (deps: { config: AppConfig; rateLimiter: RequestRateLimiter; service: AdminService }) =>
  new Elysia({ prefix: "/admin" })
    .post("/auth/login", async ({ body, cookie, request, set, server }) => {
      deps.rateLimiter.enforce("admin", request, set, server);
      enforceTrustedBrowserOrigin(request, deps.config);
      const parsed = adminLoginSchema.parse(body);
      const result = await deps.service.login(parsed.username, parsed.password);
      setCookie(cookie, deps.config, result.token);
      return { admin: result.identity, passwordChangeRequired: result.identity?.forcePasswordChange ?? true };
    })
    .get("/auth/session", async ({ cookie, request }) => {
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName));
      return { admin, authenticated: true };
    })
    .post("/auth/password", async ({ body, cookie, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName));
      const parsed = adminPasswordSchema.parse(body);
      await deps.service.changePassword(admin, parsed.currentPassword, parsed.newPassword);
      clearCookie(cookie, deps.config);
      return { reauthenticationRequired: true, success: true };
    })
    .post("/auth/logout", async ({ cookie, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const token = readToken(request, cookie, deps.config.adminSessionCookieName);
      if (token) await deps.service.logout(token);
      clearCookie(cookie, deps.config);
      return { success: true };
    })
    .get("/users", async ({ cookie, query, request, set, server }) => {
      deps.rateLimiter.enforce("admin", request, set, server);
      await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "users.read");
      return { users: await deps.service.listUsers(typeof query.search === "string" ? query.search.slice(0, 120) : undefined) };
    })
    .patch("/users/:id/block", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "users.block");
      const parsed = blockUserSchema.parse(body);
      return deps.service.blockUser(admin, params.id, parsed.blocked, parsed.reason, idempotencyKey(request));
    })
    .post("/users/:id/sessions/revoke", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "users.sessions.revoke");
      return deps.service.revokeUserSessions(admin, params.id, privilegedReasonSchema.parse(body).reason, idempotencyKey(request));
    })
    .get("/audit", async ({ cookie, request }) => {
      await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "audit.read");
      return { events: await deps.service.listAudit() };
    })
    .get("/deletion-receipts", async ({ cookie, request }) => {
      await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "operations.read");
      return { receipts: await deps.service.listDeletionReceipts() };
    })
    .get("/roles", async ({ cookie, request }) => {
      await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "roles.read");
      return { roles: await deps.service.listRoles() };
    })
    .get("/admins", async ({ cookie, request }) => {
      await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "admins.read");
      return { admins: await deps.service.listAdmins() };
    })
    .post("/admins", async ({ body, cookie, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "admins.manage");
      const parsed = createAdminSchema.parse(body);
      return deps.service.createAdmin(admin, parsed, idempotencyKey(request));
    })
    .post("/admins/:id/disable", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "admins.manage");
      return deps.service.setAdminStatus(admin, params.id, "disabled", privilegedReasonSchema.parse(body).reason, idempotencyKey(request));
    })
    .post("/admins/:id/reactivate", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "admins.manage");
      return deps.service.setAdminStatus(admin, params.id, "active", privilegedReasonSchema.parse(body).reason, idempotencyKey(request));
    })
    .post("/admins/:id/reset-password", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "admins.reset_password");
      const parsed = resetAdminPasswordSchema.parse(body);
      return deps.service.resetAdminPassword(admin, params.id, parsed.password, parsed.reason, idempotencyKey(request));
    })
    .post("/admins/:id/roles", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "roles.manage");
      const parsed = assignAdminRolesSchema.parse(body);
      return deps.service.assignAdminRoles(admin, params.id, parsed.roleIds, parsed.reason, idempotencyKey(request));
    })
    .get("/admins/:id/sessions", async ({ cookie, params, request }) => {
      await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "admins.read");
      return { sessions: await deps.service.listAdminSessions(params.id) };
    })
    .post("/admins/:id/sessions/revoke", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "admins.manage");
      return deps.service.revokeAdminSessions(admin, params.id, privilegedReasonSchema.parse(body).reason, idempotencyKey(request));
    })
    .post("/admins/:id/sessions/:sessionId/revoke", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "admins.manage");
      return deps.service.revokeAdminSessions(admin, params.id, privilegedReasonSchema.parse(body).reason, idempotencyKey(request), params.sessionId);
    })
    .post("/roles", async ({ body, cookie, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "roles.manage");
      return deps.service.createRole(admin, roleSchema.parse(body), idempotencyKey(request));
    })
    .patch("/roles/:id", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "roles.manage");
      return deps.service.updateRole(admin, params.id, roleSchema.parse(body), idempotencyKey(request));
    })
    .delete("/roles/:id", async ({ body, cookie, params, request }) => {
      enforceTrustedBrowserOrigin(request, deps.config);
      const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "roles.manage");
      return deps.service.deleteRole(admin, params.id, privilegedReasonSchema.parse(body).reason, idempotencyKey(request));
    })
    .use(deps.config.revenueCatEnabled
      ? new Elysia()
        .post("/users/:id/entitlements", async ({ body, cookie, params, request }) => {
          enforceTrustedBrowserOrigin(request, deps.config);
          const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "entitlements.manage");
          const parsed = entitlementGrantSchema.parse(body);
          return deps.service.grantEntitlement(admin, params.id, parsed.expiresAt ? new Date(parsed.expiresAt) : null, parsed.reason, idempotencyKey(request));
        })
        .post("/entitlements/:grantId/revoke", async ({ body, cookie, params, request }) => {
          enforceTrustedBrowserOrigin(request, deps.config);
          const admin = await deps.service.require(readToken(request, cookie, deps.config.adminSessionCookieName), "entitlements.manage");
          return deps.service.revokeEntitlement(admin, params.grantId, privilegedReasonSchema.parse(body).reason, idempotencyKey(request));
        })
      : new Elysia({ name: "admin-entitlements-disabled" }));
