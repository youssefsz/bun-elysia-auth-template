import { Elysia } from "elysia";
import type { AppConfig } from "@/config/env";
import { clearSessionCookie, setSessionCookie } from "@/modules/auth/session-cookie";
import type { AuthGuard } from "@/modules/auth/guard";
import { enforceTrustedBrowserOrigin } from "@/core/http/browser-origin";
import type { RequestRateLimiter } from "@/core/http/rate-limiter";
import {
  appleAuthBodySchema,
  emailVerificationRequestBodySchema,
  googleAuthBodySchema,
  loginBodySchema,
  passwordResetConfirmBodySchema,
  passwordResetRequestBodySchema,
  registerBodySchema,
  verifyEmailBodySchema,
  verifyEmailQuerySchema,
} from "@/modules/auth/schemas";
import type { AuthService } from "@/modules/auth/service";

interface AuthRouteDependencies {
  authGuard: AuthGuard;
  authService: AuthService;
  config: AppConfig;
  rateLimiter: RequestRateLimiter;
}

const buildSessionPayload = (config: AppConfig, sessionToken: string) => ({
  expiresInSeconds: config.sessionTtlSeconds,
  token: sessionToken,
  tokenType: "Bearer" as const,
});

const loginMetadata = (request: Request, server: { requestIP(request: Request): { address: string } | null } | null, config: AppConfig) => {
  const platform = request.headers.get("x-client-platform")?.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 40);
  const version = request.headers.get("x-client-version")?.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 40);
  const forwarded = config.trustProxyHeaders ? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() : undefined;
  return { client: [platform, version].filter(Boolean).join("/") || undefined, ipAddress: forwarded ?? server?.requestIP(request)?.address };
};

export const createAuthRoutes = (deps: AuthRouteDependencies) =>
  new Elysia({ prefix: "/auth" })
    .post("/register", async ({ body, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);

      const parsedBody = registerBodySchema.parse(body);

      return deps.authService.registerWithEmailPassword(parsedBody);
    })
    .post("/login", async ({ body, cookie, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);
      enforceTrustedBrowserOrigin(request, deps.config);

      const parsedBody = loginBodySchema.parse(body);
      const result = await deps.authService.loginWithEmailPassword(parsedBody, loginMetadata(request, server, deps.config));

      setSessionCookie(cookie, deps.config, result.sessionToken);

      return {
        session: buildSessionPayload(deps.config, result.sessionToken),
        user: result.user,
      };
    })
    .post("/verify-email/request", async ({ body, request, set, server }) => {
      deps.rateLimiter.enforce("authEmail", request, set, server);

      const parsedBody = emailVerificationRequestBodySchema.parse(body);

      return deps.authService.requestEmailVerification(parsedBody.email);
    })
    .post("/verify-email/confirm", async ({ body, cookie, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);
      enforceTrustedBrowserOrigin(request, deps.config);

      const parsedBody = verifyEmailBodySchema.parse(body);
      const result = await deps.authService.verifyEmailToken(parsedBody.token);

      if (result.status === "verified") {
        setSessionCookie(cookie, deps.config, result.sessionToken);
      }

      return result.status === "verified"
        ? {
            session: buildSessionPayload(deps.config, result.sessionToken),
            status: result.status,
            user: result.user,
          }
        : {
            status: result.status,
          };
    })
    .get("/verify-email", async ({ cookie, query, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);

      const parsedQuery = verifyEmailQuerySchema.parse(query);

      if (deps.config.frontendPublicUrl) {
        const redirectUrl = new URL(
          deps.config.emailVerificationFrontendPath,
          `${deps.config.frontendPublicUrl.replace(/\/$/, "")}/`,
        );
        redirectUrl.searchParams.set("token", parsedQuery.token);
        set.status = 303;
        set.headers.location = redirectUrl.toString();

        return new Response(null, {
          headers: {
            location: redirectUrl.toString(),
          },
          status: 303,
        });
      }

      const result = await deps.authService.verifyEmailToken(parsedQuery.token);

      if (result.status === "verified") {
        setSessionCookie(cookie, deps.config, result.sessionToken);
      }

      return result.status === "verified"
        ? {
            status: result.status,
            user: result.user,
          }
        : {
            status: result.status,
          };
    })
    .post("/password-reset/request", async ({ body, request, set, server }) => {
      deps.rateLimiter.enforce("authEmail", request, set, server);

      const parsedBody = passwordResetRequestBodySchema.parse(body);

      return deps.authService.requestPasswordReset(parsedBody.email);
    })
    .post("/password-reset/confirm", async ({ body, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);

      const parsedBody = passwordResetConfirmBodySchema.parse(body);

      return deps.authService.resetPasswordWithToken(parsedBody);
    })
    .post("/providers/google", async ({ body, cookie, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);
      enforceTrustedBrowserOrigin(request, deps.config);

      const parsedBody = googleAuthBodySchema.parse(body);
      const result = await deps.authService.signInWithProvider(
        "google",
        parsedBody.idToken,
        { telemetry: loginMetadata(request, server, deps.config) },
      );

      setSessionCookie(cookie, deps.config, result.sessionToken);

      return {
        session: buildSessionPayload(deps.config, result.sessionToken),
        user: result.user,
      };
    })
    .post("/providers/apple", async ({ body, cookie, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);
      enforceTrustedBrowserOrigin(request, deps.config);

      const parsedBody = appleAuthBodySchema.parse(body);
      const result = await deps.authService.signInWithProvider(
        "apple",
        parsedBody.idToken,
        {
          authorizationCode: parsedBody.authorizationCode,
          name: parsedBody.name,
          nonce: parsedBody.nonce,
          telemetry: loginMetadata(request, server, deps.config),
        },
      );

      setSessionCookie(cookie, deps.config, result.sessionToken);

      return {
        session: buildSessionPayload(deps.config, result.sessionToken),
        user: result.user,
      };
    })
    .get("/session", async ({ cookie, request }) => {
      const token = deps.authGuard.readSessionToken({
        cookie,
        headers: request.headers,
      });
      const user = await deps.authService.getAuthenticatedUser(token);

      return {
        authenticated: Boolean(user),
        user,
      };
    })
    .get("/providers", async ({ cookie, request, set, server }) => {
      deps.rateLimiter.enforce("account", request, set, server);

      const user = await deps.authGuard.require({
        cookie,
        headers: request.headers,
      });

      return {
        providers: await deps.authService.getProviderOverview(user.id),
      };
    })
    .post("/logout", async ({ cookie, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);
      enforceTrustedBrowserOrigin(request, deps.config);
      clearSessionCookie(cookie, deps.config);

      return {
        success: true,
      };
    })
    .post("/logout-all", async ({ cookie, request, set, server }) => {
      deps.rateLimiter.enforce("auth", request, set, server);
      enforceTrustedBrowserOrigin(request, deps.config);

      const user = await deps.authGuard.require({
        cookie,
        headers: request.headers,
      });

      await deps.authService.logoutAllSessions(user.id);
      clearSessionCookie(cookie, deps.config);

      return {
        success: true,
      };
    });
