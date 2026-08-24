import { Elysia } from "elysia";
import { createAccountRoutes } from "@/modules/account/routes";
import { createAuthRoutes } from "@/modules/auth/routes";
import type { AppConfig } from "@/config/env";
import { loadConfig } from "@/config/env";
import { validateConfig } from "@/config/env";
import { AppleTokenVerifier } from "@/modules/auth/providers/apple-token-verifier";
import { AppleOAuthClient, type AppleOAuthClientProtocol } from "@/modules/auth/providers/apple-oauth-client";
import { AuthProviderRegistry } from "@/modules/auth/providers/auth-provider-registry";
import { GoogleTokenVerifier } from "@/modules/auth/providers/google-token-verifier";
import { SessionService } from "@/modules/auth/session";
import { TokenVault } from "@/modules/auth/providers/token-vault";
import { createDatabaseClient } from "@/core/database/client";
import { createDrizzleRepositorySet, createRepositories } from "@/composition/repositories";
import type { TransactionalEmailClient } from "@/modules/auth/email-client";
import { ResendEmailClient } from "@/modules/auth/email-client";
import { AuthGuard } from "@/modules/auth/guard";
import { RequestRateLimiter } from "@/core/http/rate-limiter";
import { AccountService } from "@/modules/account/service";
import { AuthService } from "@/modules/auth/service";
import { AppError } from "@/core/http/app-error";
import { createErrorResponse, mapToAppError, requestPath } from "@/core/http/request";
import type { Logger } from "@/core/logging/logger";
import { createLogger } from "@/core/logging/logger";
import { DrizzleBillingRepository } from "@/modules/billing/repository";
import { RevenueCatRestV2Gateway } from "@/modules/billing/revenuecat-gateway";
import type { RevenueCatGateway } from "@/modules/billing/types";
import { BillingService, RevenueCatRepairWorker, RevenueCatWebhookWorker } from "@/modules/billing/service";
import { createBillingRoutes } from "@/modules/billing/routes";
import { DrizzlePrivacyRepository, InMemoryPrivacyRepository } from "@/modules/privacy/repository";
import { AccountDeletionCleanupWorker, AccountExportRegistry, DeletionCoordinator, LoginHistoryService } from "@/modules/privacy/service";
import { DrizzleTelemetryRepository, InMemoryTelemetryRepository } from "@/modules/telemetry/repository";
import { TelemetryService } from "@/modules/telemetry/service";
import { createTelemetryRoutes } from "@/modules/telemetry/routes";
import { AdminRepository } from "@/modules/admin/repository";
import { AdminService } from "@/modules/admin/service";
import { createAdminRoutes } from "@/modules/admin/routes";
import { AnalyticsRepository } from "@/modules/analytics/repository";
import { AnalyticsService, AnalyticsWorker } from "@/modules/analytics/service";
import { createAnalyticsRoutes } from "@/modules/analytics/routes";

const isPrivateCorsPath = (path: string) =>
  path === "/api" || path.startsWith("/api/");

const isAllowedPrivateOrigin = (origin: string, allowedOrigins: string[]) =>
  allowedOrigins.includes("*") || allowedOrigins.includes(origin);

const setVaryHeader = (
  headers: Record<string, string | number>,
  value: string,
) => {
  const current = headers.vary;

  if (!current) {
    headers.vary = value;
    return;
  }

  const values = String(current)
    .split(",")
    .map((item) => item.trim().toLowerCase());

  if (!values.includes(value.toLowerCase())) {
    headers.vary = `${current}, ${value}`;
  }
};

const applyCorsHeaders = ({
  headers,
  origin,
}: {
  headers: Record<string, string | number>;
  origin: string;
}) => {
  headers["access-control-allow-origin"] = origin;
  headers["access-control-allow-methods"] = "GET, POST, PATCH, DELETE, OPTIONS";
  headers["access-control-allow-credentials"] = "true";

  setVaryHeader(headers, "Origin");
};

const buildPreflightHeaders = ({
  origin,
  requestHeaders,
}: {
  origin: string;
  requestHeaders: string | null;
}) => {
  const headers: Record<string, string> = {};

  applyCorsHeaders({ headers, origin });
  headers["access-control-max-age"] = "300";

  if (requestHeaders) {
    headers["access-control-allow-headers"] = requestHeaders;
    setVaryHeader(headers, "Access-Control-Request-Headers");
  }

  return headers;
};

interface CreateAppOptions {
  authProviderRegistry?: AuthProviderRegistry;
  appleOAuthClient?: AppleOAuthClientProtocol;
  config?: AppConfig;
  emailClient?: TransactionalEmailClient;
  logger?: Logger;
  initializeServices?: boolean;
  revenueCatGateway?: RevenueCatGateway;
  startWorkers?: boolean;
  tokenVault?: TokenVault;
}

export const createApp = (options: CreateAppOptions = {}) => {
  const config = validateConfig(options.config ?? loadConfig());
  const initializeServices = options.initializeServices ?? true;
  const startWorkers = options.startWorkers ?? config.envName !== "test";
  const logger = options.logger ?? createLogger(config.envName);
  const requestTimings = new WeakMap<Request, number>();
  const requestIds = new WeakMap<Request, string>();
  const database = createDatabaseClient(config, logger);
  const repositories = createRepositories(database.db, logger);
  const privacyRepository = database.db
    ? new DrizzlePrivacyRepository(database.db)
    : new InMemoryPrivacyRepository();
  const loginHistory = new LoginHistoryService(privacyRepository, config);
  const emailClient = options.emailClient ?? new ResendEmailClient(config);
  const authProviderRegistry =
    options.authProviderRegistry ??
    new AuthProviderRegistry([
      new GoogleTokenVerifier(config),
      new AppleTokenVerifier(config),
    ]);
  const sessionService = new SessionService(config);
  const appleOAuthClient = options.appleOAuthClient ?? new AppleOAuthClient(config);
  const tokenVault = options.tokenVault ?? new TokenVault(config);
  const authService = new AuthService({
    appleOAuthClient,
    authEmailDeliveryRepository: repositories.authEmailDeliveryRepository,
    authProviderRegistry,
    authProviderRepository: repositories.authProviderRepository,
    config,
    emailClient,
    emailVerificationTokenRepository:
      repositories.emailVerificationTokenRepository,
    localAuthCredentialRepository: repositories.localAuthCredentialRepository,
    logger,
    loginHistory,
    passwordResetTokenRepository: repositories.passwordResetTokenRepository,
    sessionService,
    tokenVault,
    unitOfWork: repositories.unitOfWork,
    userRepository: repositories.userRepository,
  });
  const exportRegistry = new AccountExportRegistry();
  const deletionCoordinator = new DeletionCoordinator({
    config,
    database: database.db,
    privacyRepository,
    repositoriesForDatabase: createDrizzleRepositorySet,
    unitOfWork: repositories.unitOfWork,
    userRepository: repositories.userRepository,
  });
  if (appleOAuthClient.isConfigured()) {
    deletionCoordinator.registerIntegration({
      key: "apple",
      prepare: async (userId) => {
        const provider = await repositories.authProviderRepository.findByUserIdAndProvider(userId, "apple");
        return provider?.encryptedRefreshToken && provider.providerClientId
          ? { credential: provider.encryptedRefreshToken, payload: { clientId: provider.providerClientId } }
          : null;
      },
      cleanup: async (job) => {
        const clientId = typeof job.payload.clientId === "string" ? job.payload.clientId : null;
        if (!job.credential || !clientId) throw new Error("invalid_apple_cleanup_job");
        await appleOAuthClient.revokeRefreshToken(await tokenVault.decrypt(job.credential), clientId);
      },
    });
  }
  const accountService = new AccountService({
    authProviderRepository: repositories.authProviderRepository,
    deletionCoordinator,
    exportRegistry,
    userRepository: repositories.userRepository,
  });
  const authGuard = new AuthGuard(authService, config.sessionCookieName);
  const rateLimiter = new RequestRateLimiter(
    {
      account: { limit: config.rateLimitAccountPerMinute, windowMs: 60_000 },
      admin: { limit: config.rateLimitAdminPerMinute, windowMs: 60_000 },
      auth: { limit: config.rateLimitAuthPerMinute, windowMs: 60_000 },
      authEmail: {
        limit: config.rateLimitAuthEmailPerMinute,
        windowMs: 60_000,
      },
      telemetry: { limit: config.rateLimitTelemetryPerMinute, windowMs: 60_000 },
      webhook: { limit: config.rateLimitWebhookPerMinute, windowMs: 60_000 },
    },
    logger,
    {
      trustProxyHeaders: config.trustProxyHeaders,
    },
  );
  const billingRepository = config.revenueCatEnabled && database.db
    ? new DrizzleBillingRepository(database.db)
    : null;
  const revenueCatGateway = options.revenueCatGateway ?? new RevenueCatRestV2Gateway(config);
  const billingService = billingRepository
    ? new BillingService({ config, gateway: revenueCatGateway, logger, repository: billingRepository })
    : null;
  const revenueCatWebhookWorker = billingService && billingRepository
    ? new RevenueCatWebhookWorker(billingService, billingRepository, config, logger)
    : null;
  const revenueCatRepairWorker = billingService ? new RevenueCatRepairWorker(billingService, config, logger) : null;
  if (billingService && billingRepository) {
    exportRegistry.register({
      contribute: (userId) => billingService.bootstrap(userId),
      key: "subscription",
      version: 1,
    });
    deletionCoordinator.registerIntegration({
      key: "revenuecat",
      prepare: async (userId) => {
        const customerId = await billingRepository.findCustomerByUserId(userId);
        return customerId ? { credential: null, payload: { customerId } } : null;
      },
      cleanup: async (job) => {
        const customerId = typeof job.payload.customerId === "string" ? job.payload.customerId : null;
        if (!customerId) throw new Error("invalid_revenuecat_cleanup_job");
        await billingService.deleteExternalCustomer(customerId);
      },
    });
  }
  exportRegistry.register({
    contribute: async () => ({ enabled: config.adminEnabled }),
    key: "adminStatus",
    version: 1,
  });
  const accountDeletionCleanupWorker = new AccountDeletionCleanupWorker(
    deletionCoordinator,
    privacyRepository,
    logger,
  );
  if (startWorkers && (appleOAuthClient.isConfigured() || config.revenueCatEnabled)) accountDeletionCleanupWorker.start();
  if (startWorkers && revenueCatWebhookWorker) revenueCatWebhookWorker.start();
  if (startWorkers && revenueCatRepairWorker) revenueCatRepairWorker.start();
  const billingRoutes = billingService && revenueCatWebhookWorker
    ? createBillingRoutes({ authGuard, config, rateLimiter, service: billingService, worker: revenueCatWebhookWorker })
    : new Elysia({ name: "billing-disabled" });
  const telemetryRepository = config.telemetryEnabled
    ? database.db ? new DrizzleTelemetryRepository(database.db) : new InMemoryTelemetryRepository()
    : null;
  const telemetryService = telemetryRepository ? new TelemetryService(telemetryRepository, config) : null;
  const telemetryRoutes = telemetryService
    ? createTelemetryRoutes({ authGuard, authService, config, rateLimiter, service: telemetryService })
    : new Elysia({ name: "telemetry-disabled" });
  const adminRepository = config.adminEnabled && database.db ? new AdminRepository(database.db) : null;
  const adminService = adminRepository ? new AdminService(adminRepository, config) : null;
  const ready = adminService && initializeServices ? adminService.initialize() : Promise.resolve();
  const adminRoutes = adminService
    ? createAdminRoutes({ config, rateLimiter, service: adminService })
    : new Elysia({ name: "admin-disabled" });
  const analyticsRepository = config.analyticsEnabled && database.db ? new AnalyticsRepository(database.db, config) : null;
  const analyticsService = analyticsRepository ? new AnalyticsService(analyticsRepository, config) : null;
  const analyticsWorker = analyticsRepository ? new AnalyticsWorker(analyticsRepository, config, logger) : null;
  if (startWorkers && analyticsWorker) analyticsWorker.start();
  const analyticsRoutes = analyticsService && adminService
    ? createAnalyticsRoutes({ adminService, config, service: analyticsService })
    : new Elysia({ name: "analytics-disabled" });

  const app = new Elysia()
    .onRequest(({ request }) => {
      requestTimings.set(request, Date.now());
      requestIds.set(request, request.headers.get("x-request-id")?.slice(0, 128) || crypto.randomUUID());

      const declaredLength = Number(request.headers.get("content-length") ?? 0);
      if (Number.isFinite(declaredLength) && declaredLength > config.maxRequestBodySizeBytes) {
        throw new AppError(413, "REQUEST_BODY_TOO_LARGE", "Request body is too large.");
      }

      const origin = request.headers.get("origin");
      const path = requestPath(request);

      if (!origin || request.method !== "OPTIONS" || !isPrivateCorsPath(path)) {
        return;
      }

      if (!isAllowedPrivateOrigin(origin, config.allowedCorsOrigins)) {
        return new Response(null, {
          status: 403,
        });
      }

      return new Response(null, {
        status: 204,
        headers: buildPreflightHeaders({
          origin,
          requestHeaders: request.headers.get("access-control-request-headers"),
        }),
      });
    })
    .onAfterHandle(({ request, set }) => {
      set.headers["x-request-id"] = requestIds.get(request) ?? crypto.randomUUID();
      const origin = request.headers.get("origin");
      const path = requestPath(request);

      if (
        origin &&
        isPrivateCorsPath(path) &&
        isAllowedPrivateOrigin(origin, config.allowedCorsOrigins)
      ) {
        applyCorsHeaders({
          headers: set.headers,
          origin,
        });
      }

      logger.info("request.completed", {
        durationMs: Date.now() - (requestTimings.get(request) ?? Date.now()),
        method: request.method,
        path: requestPath(request),
        requestId: requestIds.get(request),
        status: set.status ?? 200,
      });
    })
    .onError(({ code, error, request, set }) => {
      const appError = mapToAppError(code, error);
      const origin = request.headers.get("origin");
      const path = requestPath(request);

      logger.error("request.failed", {
        durationMs: Date.now() - (requestTimings.get(request) ?? Date.now()),
        method: request.method,
        path,
        requestId: requestIds.get(request),
        status: appError.status,
        code: appError.code,
        details: appError.details,
      });

      if (
        origin &&
        isPrivateCorsPath(path) &&
        isAllowedPrivateOrigin(origin, config.allowedCorsOrigins)
      ) {
        applyCorsHeaders({
          headers: set.headers,
          origin,
        });
      }

      set.status = appError.status;
      set.headers["x-request-id"] = requestIds.get(request) ?? crypto.randomUUID();

      return createErrorResponse(appError, requestIds.get(request));
    })
    .get("/", () => ({
      service: config.serviceName,
      status: "ok",
      version: "v1",
    }))
    .get("/api", () => ({
      availableVersions: ["/api/v1"],
      status: "ok",
    }))
    .get("/api/v1", () => ({
      modules: {
        account: true,
        admin: config.adminEnabled,
        analytics: config.analyticsEnabled,
        auth: true,
        billing: config.revenueCatEnabled,
        telemetry: config.telemetryEnabled,
      },
      status: "ok",
      version: "v1",
    }))
    .get("/health", () => ({
      status: "ok",
    }))
    .group("/api/v1", (api) =>
      api
        .use(
          createAuthRoutes({
            authGuard,
            authService,
            config,
            rateLimiter,
          }),
        )
        .use(
          createAccountRoutes({
            accountService,
            authGuard,
            config,
            rateLimiter,
          }),
        )
        .use(billingRoutes)
        .use(telemetryRoutes)
        .use(adminRoutes)
        .use(analyticsRoutes),
    );

  return {
    accountService,
    accountDeletionCleanupWorker,
    adminService,
    analyticsService,
    analyticsWorker,
    app,
    authProviderRegistry,
    authService,
    billingService,
    config,
    database,
    deletionCoordinator,
    emailClient,
    exportRegistry,
    logger,
    rateLimiter,
    repositories,
    privacyRepository,
    ready,
    revenueCatWebhookWorker,
    revenueCatRepairWorker,
    sessionService,
    telemetryService,
  };
};

export type AppInstance = ReturnType<typeof createApp>;

export const assertAppError = (error: unknown) =>
  error instanceof AppError ? error : mapToAppError("UNKNOWN", error);
