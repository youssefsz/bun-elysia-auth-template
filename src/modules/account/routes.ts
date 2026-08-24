import { Elysia } from "elysia";
import type { AppConfig } from "@/config/env";
import { clearSessionCookie } from "@/modules/auth/session-cookie";
import type { AuthGuard } from "@/modules/auth/guard";
import { enforceTrustedBrowserOrigin } from "@/core/http/browser-origin";
import type { RequestRateLimiter } from "@/core/http/rate-limiter";
import {
  deleteAccountBodySchema,
  updateAccountBodySchema,
} from "@/modules/account/schemas";
import type { AccountService } from "@/modules/account/service";

interface AccountRouteDependencies {
  accountService: AccountService;
  authGuard: AuthGuard;
  config: AppConfig;
  rateLimiter: RequestRateLimiter;
}

export const createAccountRoutes = (deps: AccountRouteDependencies) =>
  new Elysia({ prefix: "/account" })
    .get("/", async ({ cookie, request, set, server }) => {
      deps.rateLimiter.enforce("account", request, set, server);

      const user = await deps.authGuard.require({
        cookie,
        headers: request.headers,
      });

      return {
        account: await deps.accountService.getAccount(user.id),
      };
    })
    .get("/export", async ({ cookie, request, set, server }) => {
      deps.rateLimiter.enforce("account", request, set, server);
      const user = await deps.authGuard.require({ cookie, headers: request.headers });
      return deps.accountService.exportAccount(user.id);
    })
    .patch("/", async ({ body, cookie, request, set, server }) => {
      deps.rateLimiter.enforce("account", request, set, server);
      enforceTrustedBrowserOrigin(request, deps.config);

      const user = await deps.authGuard.require({
        cookie,
        headers: request.headers,
      });
      const parsedBody = updateAccountBodySchema.parse(body);

      return {
        account: await deps.accountService.updateAccount(user.id, parsedBody),
      };
    })
    .delete("/", async ({ body, cookie, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);
      enforceTrustedBrowserOrigin(request, deps.config);

      const user = await deps.authGuard.require({
        cookie,
        headers: request.headers,
      });
      const parsedBody = deleteAccountBodySchema.parse(body);
      const result = await deps.accountService.deleteAccount(
        user.id,
        parsedBody.confirmEmail,
      );

      clearSessionCookie(cookie, deps.config);

      return result;
    });
