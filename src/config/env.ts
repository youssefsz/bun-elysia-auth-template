const DEFAULT_DEVELOPMENT_SESSION_SECRET =
  "dev-session-secret-change-me-before-production";
const DEFAULT_DEVELOPMENT_PRIVACY_SECRET =
  "dev-privacy-secret-change-me-before-production";
const MINIMUM_PRODUCTION_SECRET_LENGTH = 32;

const booleanValue = (name: string, value: string | undefined, fallback: boolean) => {
  if (value === undefined || value.trim() === "") return fallback;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  throw new Error(`${name} must be true or false.`);
};

const integerValue = (
  name: string,
  value: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
) => {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${name} must be a whole number between ${minimum} and ${maximum}.`);
  }
  return parsed;
};

const optionalMoney = (name: string, value: string | undefined) => {
  if (!value?.trim()) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100_000) {
    throw new Error(`${name} must be between 0 and 100000.`);
  }
  return Math.round(parsed * 100) / 100;
};

const csvValue = (value: string | undefined) =>
  value
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean) ?? [];

const optionalValue = (value: string | undefined) => value?.trim() || undefined;

const urlValue = (name: string, value: string | undefined, fallback?: string) => {
  const candidate = optionalValue(value) ?? fallback;
  if (!candidate) return undefined;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
    parsed.hash = "";
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
    return parsed.toString().replace(/\/$/, "");
  } catch {
    throw new Error(`${name} must be a valid HTTP or HTTPS URL.`);
  }
};

const sameSiteValue = (value: string | undefined) => {
  const normalized = value?.trim().toLowerCase() || "lax";
  if (normalized === "lax" || normalized === "strict" || normalized === "none") return normalized;
  throw new Error("SESSION_COOKIE_SAME_SITE must be lax, strict, or none.");
};

const environmentValue = (value: string | undefined) => {
  const normalized = value?.trim().toUpperCase() || "SANDBOX";
  if (normalized === "SANDBOX" || normalized === "PRODUCTION") return normalized;
  throw new Error("REVENUECAT_EXPECTED_ENVIRONMENT must be SANDBOX or PRODUCTION.");
};

export interface AppConfig {
  adminBootstrapPassword?: string;
  adminBootstrapUsername?: string;
  adminEnabled: boolean;
  adminSessionAbsoluteTtlSeconds: number;
  adminSessionCookieName: string;
  adminSessionIdleTtlSeconds: number;
  allowedCorsOrigins: string[];
  analyticsCorrectionWindowDays: number;
  analyticsEnabled: boolean;
  analyticsLeaseSeconds: number;
  analyticsRefreshIntervalSeconds: number;
  appEmailAccentColor: string;
  appEmailSupportCopy: string;
  appName: string;
  appPublicUrl?: string;
  appleClientIds: string[];
  appleKeyId?: string;
  applePrivateKeyBase64?: string;
  appleTeamId?: string;
  appleTokenEncryptionKeyBase64?: string;
  authEmailMaxPerDay: number;
  authEmailMaxPerHour: number;
  authEmailResendCooldownSeconds: number;
  databasePoolIdleTimeoutSeconds: number;
  databasePoolMax: number;
  databaseUrl?: string;
  emailVerificationFrontendPath: string;
  emailVerificationSubject: string;
  emailVerificationTtlSeconds: number;
  envName: "development" | "production" | "test";
  frontendPublicUrl?: string;
  googleClientIds: string[];
  isProduction: boolean;
  maxRequestBodySizeBytes: number;
  passwordResetFrontendPath: string;
  passwordResetSubject: string;
  passwordResetTtlSeconds: number;
  port: number;
  privacyReferenceHmacSecret: string;
  rateLimitAccountPerMinute: number;
  rateLimitAdminPerMinute: number;
  rateLimitAuthEmailPerMinute: number;
  rateLimitAuthPerMinute: number;
  rateLimitTelemetryPerMinute: number;
  rateLimitWebhookPerMinute: number;
  resendApiKey?: string;
  resendFromEmail?: string;
  resendFromName: string;
  revenueCatAllowedAppIds: string[];
  revenueCatAllowedProductIds: string[];
  revenueCatAnnualListPriceUsd?: number;
  revenueCatAnnualProductIds: string[];
  revenueCatApiBaseUrl: string;
  revenueCatEnabled: boolean;
  revenueCatEntitlementMaxAgeSeconds: number;
  revenueCatEntitlementLookupKey?: string;
  revenueCatExpectedEnvironment: "SANDBOX" | "PRODUCTION";
  revenueCatMonthlyListPriceUsd?: number;
  revenueCatMonthlyProductIds: string[];
  revenueCatPrimaryAppId?: string;
  revenueCatProjectId?: string;
  revenueCatRepairBatchSize: number;
  revenueCatRepairIntervalSeconds: number;
  revenueCatRequestMaxAttempts: number;
  revenueCatRequestTimeoutMs: number;
  revenueCatRestV2Key?: string;
  revenueCatWebhookAuthorization?: string;
  revenueCatWebhookHmacSecret?: string;
  revenueCatWebhookMaxAttempts: number;
  revenueCatWebhookMaxBodyBytes: number;
  revenueCatWebhookProcessingTimeoutSeconds: number;
  revenueCatWebhookReplayWindowSeconds: number;
  serverHost: string;
  serviceName: string;
  sessionCookieName: string;
  sessionCookieSameSite: "lax" | "strict" | "none";
  sessionIssuer: string;
  sessionSecret: string;
  sessionTtlSeconds: number;
  telemetryEnabled: boolean;
  telemetryEventMaxAgeSeconds: number;
  telemetryMaxBatchBytes: number;
  telemetryMaxBatchEvents: number;
  trustProxyHeaders: boolean;
}

export const runtimeEnvironmentKeys = [
  "ADMIN_BOOTSTRAP_PASSWORD", "ADMIN_BOOTSTRAP_USERNAME", "ADMIN_ENABLED",
  "ADMIN_SESSION_ABSOLUTE_TTL_SECONDS", "ADMIN_SESSION_COOKIE_NAME",
  "ADMIN_SESSION_IDLE_TTL_SECONDS", "ANALYTICS_CORRECTION_WINDOW_DAYS",
  "ANALYTICS_ENABLED", "ANALYTICS_LEASE_SECONDS", "ANALYTICS_REFRESH_INTERVAL_SECONDS",
  "APP_EMAIL_ACCENT_COLOR", "APP_EMAIL_SUPPORT_COPY", "APP_NAME", "APP_PUBLIC_URL",
  "APPLE_CLIENT_IDS", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY_BASE64", "APPLE_TEAM_ID",
  "APPLE_TOKEN_ENCRYPTION_KEY_BASE64", "AUTH_EMAIL_MAX_PER_DAY", "AUTH_EMAIL_MAX_PER_HOUR",
  "AUTH_EMAIL_RESEND_COOLDOWN_SECONDS", "CORS_ORIGINS", "DATABASE_POOL_IDLE_TIMEOUT_SECONDS",
  "DATABASE_POOL_MAX", "DATABASE_URL", "EMAIL_VERIFICATION_FRONTEND_PATH",
  "EMAIL_VERIFICATION_SUBJECT", "EMAIL_VERIFICATION_TTL_SECONDS", "FRONTEND_PUBLIC_URL",
  "GOOGLE_CLIENT_IDS", "MAX_REQUEST_BODY_SIZE_BYTES", "NODE_ENV",
  "PASSWORD_RESET_FRONTEND_PATH", "PASSWORD_RESET_SUBJECT", "PASSWORD_RESET_TTL_SECONDS",
  "PORT", "PRIVACY_REFERENCE_HMAC_SECRET", "RATE_LIMIT_ACCOUNT_PER_MINUTE",
  "RATE_LIMIT_ADMIN_PER_MINUTE", "RATE_LIMIT_AUTH_EMAIL_PER_MINUTE",
  "RATE_LIMIT_AUTH_PER_MINUTE", "RATE_LIMIT_TELEMETRY_PER_MINUTE",
  "RATE_LIMIT_WEBHOOK_PER_MINUTE", "RESEND_API_KEY", "RESEND_FROM_EMAIL",
  "RESEND_FROM_NAME", "REVENUECAT_ALLOWED_APP_IDS", "REVENUECAT_ALLOWED_PRODUCT_IDS",
  "REVENUECAT_ANNUAL_LIST_PRICE_USD", "REVENUECAT_ANNUAL_PRODUCT_IDS",
  "REVENUECAT_API_BASE_URL", "REVENUECAT_ENABLED", "REVENUECAT_ENTITLEMENT_LOOKUP_KEY",
  "REVENUECAT_ENTITLEMENT_MAX_AGE_SECONDS",
  "REVENUECAT_EXPECTED_ENVIRONMENT", "REVENUECAT_MONTHLY_LIST_PRICE_USD",
  "REVENUECAT_MONTHLY_PRODUCT_IDS", "REVENUECAT_PRIMARY_APP_ID", "REVENUECAT_PROJECT_ID",
  "REVENUECAT_REPAIR_BATCH_SIZE", "REVENUECAT_REPAIR_INTERVAL_SECONDS",
  "REVENUECAT_REQUEST_MAX_ATTEMPTS", "REVENUECAT_REQUEST_TIMEOUT_MS",
  "REVENUECAT_REST_V2_KEY", "REVENUECAT_WEBHOOK_AUTHORIZATION",
  "REVENUECAT_WEBHOOK_HMAC_SECRET", "REVENUECAT_WEBHOOK_MAX_ATTEMPTS",
  "REVENUECAT_WEBHOOK_MAX_BODY_BYTES", "REVENUECAT_WEBHOOK_PROCESSING_TIMEOUT_SECONDS",
  "REVENUECAT_WEBHOOK_REPLAY_WINDOW_SECONDS", "SERVER_HOST", "SERVICE_NAME",
  "SESSION_COOKIE_NAME", "SESSION_COOKIE_SAME_SITE", "SESSION_ISSUER", "SESSION_SECRET",
  "SESSION_TTL_SECONDS", "TELEMETRY_ENABLED", "TELEMETRY_EVENT_MAX_AGE_SECONDS",
  "TELEMETRY_MAX_BATCH_BYTES", "TELEMETRY_MAX_BATCH_EVENTS", "TRUST_PROXY_HEADERS",
] as const;

export const deprecatedEnvironmentKeys = [
  "APPLE_CLIENT_ID", "EMAIL_VERIFICATION_MAX_PER_DAY", "EMAIL_VERIFICATION_MAX_PER_HOUR",
  "EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS", "GOOGLE_CLIENT_ID",
  "RATE_LIMIT_VERIFICATION_EMAIL_PER_MINUTE",
] as const;

export const loadConfig = (): AppConfig => {
  const envName = (Bun.env.NODE_ENV?.trim() || "development") as AppConfig["envName"];
  if (!["development", "production", "test"].includes(envName)) {
    throw new Error("NODE_ENV must be development, test, or production.");
  }
  const isProduction = envName === "production";
  const corsOrigins = csvValue(Bun.env.CORS_ORIGINS);

  return {
    adminBootstrapPassword: optionalValue(Bun.env.ADMIN_BOOTSTRAP_PASSWORD),
    adminBootstrapUsername: optionalValue(Bun.env.ADMIN_BOOTSTRAP_USERNAME),
    adminEnabled: booleanValue("ADMIN_ENABLED", Bun.env.ADMIN_ENABLED, false),
    adminSessionAbsoluteTtlSeconds: integerValue("ADMIN_SESSION_ABSOLUTE_TTL_SECONDS", Bun.env.ADMIN_SESSION_ABSOLUTE_TTL_SECONDS, 28_800, 900, 604_800),
    adminSessionCookieName: optionalValue(Bun.env.ADMIN_SESSION_COOKIE_NAME) ?? "mobile_backend_starter_admin_session",
    adminSessionIdleTtlSeconds: integerValue("ADMIN_SESSION_IDLE_TTL_SECONDS", Bun.env.ADMIN_SESSION_IDLE_TTL_SECONDS, 1_800, 300, 86_400),
    allowedCorsOrigins: corsOrigins.length > 0 ? corsOrigins : isProduction ? [] : ["http://localhost:3000", "http://localhost:5173"],
    analyticsCorrectionWindowDays: integerValue("ANALYTICS_CORRECTION_WINDOW_DAYS", Bun.env.ANALYTICS_CORRECTION_WINDOW_DAYS, 7, 1, 90),
    analyticsEnabled: booleanValue("ANALYTICS_ENABLED", Bun.env.ANALYTICS_ENABLED, false),
    analyticsLeaseSeconds: integerValue("ANALYTICS_LEASE_SECONDS", Bun.env.ANALYTICS_LEASE_SECONDS, 60, 10, 900),
    analyticsRefreshIntervalSeconds: integerValue("ANALYTICS_REFRESH_INTERVAL_SECONDS", Bun.env.ANALYTICS_REFRESH_INTERVAL_SECONDS, 300, 30, 86_400),
    appEmailAccentColor: optionalValue(Bun.env.APP_EMAIL_ACCENT_COLOR) ?? "#2563eb",
    appEmailSupportCopy: optionalValue(Bun.env.APP_EMAIL_SUPPORT_COPY) ?? "Contact the support team if you did not request this email.",
    appName: optionalValue(Bun.env.APP_NAME) ?? "Mobile Backend Starter",
    appPublicUrl: urlValue("APP_PUBLIC_URL", Bun.env.APP_PUBLIC_URL),
    appleClientIds: csvValue(Bun.env.APPLE_CLIENT_IDS ?? Bun.env.APPLE_CLIENT_ID),
    appleKeyId: optionalValue(Bun.env.APPLE_KEY_ID),
    applePrivateKeyBase64: optionalValue(Bun.env.APPLE_PRIVATE_KEY_BASE64),
    appleTeamId: optionalValue(Bun.env.APPLE_TEAM_ID),
    appleTokenEncryptionKeyBase64: optionalValue(Bun.env.APPLE_TOKEN_ENCRYPTION_KEY_BASE64),
    authEmailMaxPerDay: integerValue("AUTH_EMAIL_MAX_PER_DAY", Bun.env.AUTH_EMAIL_MAX_PER_DAY ?? Bun.env.EMAIL_VERIFICATION_MAX_PER_DAY, 10, 1, 1_000),
    authEmailMaxPerHour: integerValue("AUTH_EMAIL_MAX_PER_HOUR", Bun.env.AUTH_EMAIL_MAX_PER_HOUR ?? Bun.env.EMAIL_VERIFICATION_MAX_PER_HOUR, 5, 1, 1_000),
    authEmailResendCooldownSeconds: integerValue("AUTH_EMAIL_RESEND_COOLDOWN_SECONDS", Bun.env.AUTH_EMAIL_RESEND_COOLDOWN_SECONDS ?? Bun.env.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS, 60, 1, 86_400),
    databasePoolIdleTimeoutSeconds: integerValue("DATABASE_POOL_IDLE_TIMEOUT_SECONDS", Bun.env.DATABASE_POOL_IDLE_TIMEOUT_SECONDS, 20, 1, 300),
    databasePoolMax: integerValue("DATABASE_POOL_MAX", Bun.env.DATABASE_POOL_MAX, 5, 1, 100),
    databaseUrl: optionalValue(Bun.env.DATABASE_URL),
    emailVerificationFrontendPath: optionalValue(Bun.env.EMAIL_VERIFICATION_FRONTEND_PATH) ?? "/verify-email",
    emailVerificationSubject: optionalValue(Bun.env.EMAIL_VERIFICATION_SUBJECT) ?? "Verify your email",
    emailVerificationTtlSeconds: integerValue("EMAIL_VERIFICATION_TTL_SECONDS", Bun.env.EMAIL_VERIFICATION_TTL_SECONDS, 86_400, 300, 604_800),
    envName,
    frontendPublicUrl: urlValue("FRONTEND_PUBLIC_URL", Bun.env.FRONTEND_PUBLIC_URL),
    googleClientIds: csvValue(Bun.env.GOOGLE_CLIENT_IDS ?? Bun.env.GOOGLE_CLIENT_ID),
    isProduction,
    maxRequestBodySizeBytes: integerValue("MAX_REQUEST_BODY_SIZE_BYTES", Bun.env.MAX_REQUEST_BODY_SIZE_BYTES, 262_144, 1_024, 10_485_760),
    passwordResetFrontendPath: optionalValue(Bun.env.PASSWORD_RESET_FRONTEND_PATH) ?? "/reset-password",
    passwordResetSubject: optionalValue(Bun.env.PASSWORD_RESET_SUBJECT) ?? "Reset your password",
    passwordResetTtlSeconds: integerValue("PASSWORD_RESET_TTL_SECONDS", Bun.env.PASSWORD_RESET_TTL_SECONDS, 3_600, 300, 86_400),
    port: integerValue("PORT", Bun.env.PORT, 3000, 1, 65_535),
    privacyReferenceHmacSecret: optionalValue(Bun.env.PRIVACY_REFERENCE_HMAC_SECRET) ?? DEFAULT_DEVELOPMENT_PRIVACY_SECRET,
    rateLimitAccountPerMinute: integerValue("RATE_LIMIT_ACCOUNT_PER_MINUTE", Bun.env.RATE_LIMIT_ACCOUNT_PER_MINUTE, 60, 1, 100_000),
    rateLimitAdminPerMinute: integerValue("RATE_LIMIT_ADMIN_PER_MINUTE", Bun.env.RATE_LIMIT_ADMIN_PER_MINUTE, 120, 1, 100_000),
    rateLimitAuthEmailPerMinute: integerValue("RATE_LIMIT_AUTH_EMAIL_PER_MINUTE", Bun.env.RATE_LIMIT_AUTH_EMAIL_PER_MINUTE ?? Bun.env.RATE_LIMIT_VERIFICATION_EMAIL_PER_MINUTE, 5, 1, 100_000),
    rateLimitAuthPerMinute: integerValue("RATE_LIMIT_AUTH_PER_MINUTE", Bun.env.RATE_LIMIT_AUTH_PER_MINUTE, 10, 1, 100_000),
    rateLimitTelemetryPerMinute: integerValue("RATE_LIMIT_TELEMETRY_PER_MINUTE", Bun.env.RATE_LIMIT_TELEMETRY_PER_MINUTE, 60, 1, 100_000),
    rateLimitWebhookPerMinute: integerValue("RATE_LIMIT_WEBHOOK_PER_MINUTE", Bun.env.RATE_LIMIT_WEBHOOK_PER_MINUTE, 300, 1, 100_000),
    resendApiKey: optionalValue(Bun.env.RESEND_API_KEY),
    resendFromEmail: optionalValue(Bun.env.RESEND_FROM_EMAIL),
    resendFromName: optionalValue(Bun.env.RESEND_FROM_NAME) ?? "Mobile Backend Starter",
    revenueCatAllowedAppIds: csvValue(Bun.env.REVENUECAT_ALLOWED_APP_IDS),
    revenueCatAllowedProductIds: csvValue(Bun.env.REVENUECAT_ALLOWED_PRODUCT_IDS),
    revenueCatAnnualListPriceUsd: optionalMoney("REVENUECAT_ANNUAL_LIST_PRICE_USD", Bun.env.REVENUECAT_ANNUAL_LIST_PRICE_USD),
    revenueCatAnnualProductIds: csvValue(Bun.env.REVENUECAT_ANNUAL_PRODUCT_IDS),
    revenueCatApiBaseUrl: urlValue("REVENUECAT_API_BASE_URL", Bun.env.REVENUECAT_API_BASE_URL, "https://api.revenuecat.com/v2")!,
    revenueCatEnabled: booleanValue("REVENUECAT_ENABLED", Bun.env.REVENUECAT_ENABLED, false),
    revenueCatEntitlementMaxAgeSeconds: integerValue("REVENUECAT_ENTITLEMENT_MAX_AGE_SECONDS", Bun.env.REVENUECAT_ENTITLEMENT_MAX_AGE_SECONDS, 86_400, 60, 2_592_000),
    revenueCatEntitlementLookupKey: optionalValue(Bun.env.REVENUECAT_ENTITLEMENT_LOOKUP_KEY),
    revenueCatExpectedEnvironment: environmentValue(Bun.env.REVENUECAT_EXPECTED_ENVIRONMENT),
    revenueCatMonthlyListPriceUsd: optionalMoney("REVENUECAT_MONTHLY_LIST_PRICE_USD", Bun.env.REVENUECAT_MONTHLY_LIST_PRICE_USD),
    revenueCatMonthlyProductIds: csvValue(Bun.env.REVENUECAT_MONTHLY_PRODUCT_IDS),
    revenueCatPrimaryAppId: optionalValue(Bun.env.REVENUECAT_PRIMARY_APP_ID),
    revenueCatProjectId: optionalValue(Bun.env.REVENUECAT_PROJECT_ID),
    revenueCatRepairBatchSize: integerValue("REVENUECAT_REPAIR_BATCH_SIZE", Bun.env.REVENUECAT_REPAIR_BATCH_SIZE, 100, 1, 10_000),
    revenueCatRepairIntervalSeconds: integerValue("REVENUECAT_REPAIR_INTERVAL_SECONDS", Bun.env.REVENUECAT_REPAIR_INTERVAL_SECONDS, 3_600, 30, 604_800),
    revenueCatRequestMaxAttempts: integerValue("REVENUECAT_REQUEST_MAX_ATTEMPTS", Bun.env.REVENUECAT_REQUEST_MAX_ATTEMPTS, 3, 1, 10),
    revenueCatRequestTimeoutMs: integerValue("REVENUECAT_REQUEST_TIMEOUT_MS", Bun.env.REVENUECAT_REQUEST_TIMEOUT_MS, 5_000, 100, 120_000),
    revenueCatRestV2Key: optionalValue(Bun.env.REVENUECAT_REST_V2_KEY),
    revenueCatWebhookAuthorization: optionalValue(Bun.env.REVENUECAT_WEBHOOK_AUTHORIZATION),
    revenueCatWebhookHmacSecret: optionalValue(Bun.env.REVENUECAT_WEBHOOK_HMAC_SECRET),
    revenueCatWebhookMaxAttempts: integerValue("REVENUECAT_WEBHOOK_MAX_ATTEMPTS", Bun.env.REVENUECAT_WEBHOOK_MAX_ATTEMPTS, 8, 1, 100),
    revenueCatWebhookMaxBodyBytes: integerValue("REVENUECAT_WEBHOOK_MAX_BODY_BYTES", Bun.env.REVENUECAT_WEBHOOK_MAX_BODY_BYTES, 262_144, 1_024, 10_485_760),
    revenueCatWebhookProcessingTimeoutSeconds: integerValue("REVENUECAT_WEBHOOK_PROCESSING_TIMEOUT_SECONDS", Bun.env.REVENUECAT_WEBHOOK_PROCESSING_TIMEOUT_SECONDS, 30, 1, 600),
    revenueCatWebhookReplayWindowSeconds: integerValue("REVENUECAT_WEBHOOK_REPLAY_WINDOW_SECONDS", Bun.env.REVENUECAT_WEBHOOK_REPLAY_WINDOW_SECONDS, 300, 30, 3_600),
    serverHost: optionalValue(Bun.env.SERVER_HOST) ?? "0.0.0.0",
    serviceName: optionalValue(Bun.env.SERVICE_NAME) ?? "mobile-backend-starter",
    sessionCookieName: optionalValue(Bun.env.SESSION_COOKIE_NAME) ?? "mobile_backend_starter_session",
    sessionCookieSameSite: sameSiteValue(Bun.env.SESSION_COOKIE_SAME_SITE),
    sessionIssuer: optionalValue(Bun.env.SESSION_ISSUER) ?? "mobile-backend-starter",
    sessionSecret: optionalValue(Bun.env.SESSION_SECRET) ?? DEFAULT_DEVELOPMENT_SESSION_SECRET,
    sessionTtlSeconds: integerValue("SESSION_TTL_SECONDS", Bun.env.SESSION_TTL_SECONDS, 604_800, 300, 31_536_000),
    telemetryEnabled: booleanValue("TELEMETRY_ENABLED", Bun.env.TELEMETRY_ENABLED, false),
    telemetryEventMaxAgeSeconds: integerValue("TELEMETRY_EVENT_MAX_AGE_SECONDS", Bun.env.TELEMETRY_EVENT_MAX_AGE_SECONDS, 604_800, 60, 2_592_000),
    telemetryMaxBatchBytes: integerValue("TELEMETRY_MAX_BATCH_BYTES", Bun.env.TELEMETRY_MAX_BATCH_BYTES, 262_144, 1_024, 1_048_576),
    telemetryMaxBatchEvents: integerValue("TELEMETRY_MAX_BATCH_EVENTS", Bun.env.TELEMETRY_MAX_BATCH_EVENTS, 100, 1, 100),
    trustProxyHeaders: booleanValue("TRUST_PROXY_HEADERS", Bun.env.TRUST_PROXY_HEADERS, false),
  };
};

const requireConfigured = (config: AppConfig, names: Array<keyof AppConfig>, context: string) => {
  const missing = names.filter((name) => {
    const value = config[name];
    return value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
  });
  if (missing.length > 0) throw new Error(`${context} requires ${missing.join(", ")}.`);
};

export const hasAppleServerCredentials = (config: AppConfig) =>
  Boolean(config.appleTeamId && config.appleKeyId && config.applePrivateKeyBase64 &&
    config.appleTokenEncryptionKeyBase64 && config.appleClientIds.length > 0);

export const validateConfig = (config: AppConfig) => {
  if (config.allowedCorsOrigins.includes("*")) {
    throw new Error("CORS_ORIGINS must list exact origins. Wildcards are not allowed.");
  }
  for (const origin of config.allowedCorsOrigins) {
    try {
      const parsed = new URL(origin);
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin.replace(/\/$/, "")) throw new Error();
    } catch { throw new Error("CORS_ORIGINS must contain exact HTTP or HTTPS origins without paths."); }
  }
  const appleGroup = [config.appleTeamId, config.appleKeyId, config.applePrivateKeyBase64, config.appleTokenEncryptionKeyBase64];
  const appleConfiguredCount = appleGroup.filter(Boolean).length;
  if (appleConfiguredCount !== 0 && appleConfiguredCount !== appleGroup.length) {
    throw new Error("Apple server credentials are an all-or-none configuration group.");
  }
  if (appleConfiguredCount > 0 && config.appleClientIds.length === 0) {
    throw new Error("APPLE_CLIENT_IDS is required with Apple server credentials.");
  }
  if (config.applePrivateKeyBase64) {
    const privateKey = Buffer.from(config.applePrivateKeyBase64, "base64").toString("utf8");
    if (!privateKey.includes("-----BEGIN PRIVATE KEY-----") || !privateKey.includes("-----END PRIVATE KEY-----")) {
      throw new Error("APPLE_PRIVATE_KEY_BASE64 must encode a PKCS#8 private key.");
    }
  }
  if (config.appleTokenEncryptionKeyBase64 && Buffer.from(config.appleTokenEncryptionKeyBase64, "base64").byteLength !== 32) {
    throw new Error("APPLE_TOKEN_ENCRYPTION_KEY_BASE64 must decode to 32 bytes.");
  }
  if (Boolean(config.adminBootstrapUsername) !== Boolean(config.adminBootstrapPassword)) {
    throw new Error("ADMIN_BOOTSTRAP_USERNAME and ADMIN_BOOTSTRAP_PASSWORD must be set together.");
  }
  if (config.adminBootstrapPassword && config.adminBootstrapPassword.length < 12) throw new Error("ADMIN_BOOTSTRAP_PASSWORD must contain at least 12 characters.");
  if (config.adminEnabled && !config.databaseUrl) throw new Error("ADMIN_ENABLED requires DATABASE_URL.");
  if (config.revenueCatEnabled) {
    if (!config.databaseUrl) throw new Error("REVENUECAT_ENABLED requires DATABASE_URL.");
    requireConfigured(config, ["revenueCatRestV2Key", "revenueCatProjectId", "revenueCatPrimaryAppId", "revenueCatEntitlementLookupKey", "revenueCatAllowedProductIds", "revenueCatWebhookAuthorization", "revenueCatWebhookHmacSecret"], "REVENUECAT_ENABLED");
    if (config.revenueCatWebhookHmacSecret!.length < 16) throw new Error("REVENUECAT_WEBHOOK_HMAC_SECRET must contain at least 16 characters.");
  }
  if (config.analyticsEnabled && !config.adminEnabled) {
    throw new Error("ANALYTICS_ENABLED requires ADMIN_ENABLED=true.");
  }
  if (config.isProduction) {
    if (!config.databaseUrl) throw new Error("DATABASE_URL is required in production.");
    if (config.sessionSecret === DEFAULT_DEVELOPMENT_SESSION_SECRET || config.sessionSecret.length < MINIMUM_PRODUCTION_SECRET_LENGTH) {
      throw new Error(`SESSION_SECRET must contain at least ${MINIMUM_PRODUCTION_SECRET_LENGTH} characters and must not use the development value.`);
    }
    if (config.privacyReferenceHmacSecret === DEFAULT_DEVELOPMENT_PRIVACY_SECRET || config.privacyReferenceHmacSecret.length < MINIMUM_PRODUCTION_SECRET_LENGTH) {
      throw new Error(`PRIVACY_REFERENCE_HMAC_SECRET must contain at least ${MINIMUM_PRODUCTION_SECRET_LENGTH} characters and must not use the development value.`);
    }
    if (config.privacyReferenceHmacSecret === config.sessionSecret) {
      throw new Error("PRIVACY_REFERENCE_HMAC_SECRET must not reuse SESSION_SECRET.");
    }
  }
  return config;
};
