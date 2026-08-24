import type { AppConfig } from "@/config/env";
import { loadConfig } from "@/config/env";

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  ...loadConfig(),
  adminBootstrapPassword: undefined,
  adminBootstrapUsername: undefined,
  adminEnabled: false,
  analyticsEnabled: false,
  appleClientIds: [],
  appleKeyId: undefined,
  applePrivateKeyBase64: undefined,
  appleTeamId: undefined,
  appleTokenEncryptionKeyBase64: undefined,
  databaseUrl: undefined,
  envName: "test",
  isProduction: false,
  revenueCatEnabled: false,
  telemetryEnabled: false,
  ...overrides,
});
