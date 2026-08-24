import { deprecatedEnvironmentKeys, runtimeEnvironmentKeys } from "../src/config/env";

export const deploymentEnvironmentKeys = [
  "COMPOSE_PROJECT_NAME",
  "PUBLIC_API_HOSTNAME",
] as const;

export const testEnvironmentKeys = [
  "PRODUCTION_DATABASE_HOST",
  "PRODUCTION_DATABASE_NAME",
  "TEST_DATABASE_ADMIN_URL",
  "TEST_DATABASE_ALLOWED_HOSTS",
] as const;

export const internalEnvironmentKeys = [
  "APPLE_CLIENT_ID_TEMP",
  "LIVE_APPLE_TESTS",
  "LIVE_GOOGLE_TESTS",
  "LIVE_REVENUECAT_TESTS",
  "RUN_DATABASE_TESTS",
  "TEST_DATABASE_NAME",
] as const;

export const environmentOwnership = {
  deprecated: new Set<string>(deprecatedEnvironmentKeys),
  deployment: new Set<string>(deploymentEnvironmentKeys),
  internal: new Set<string>(internalEnvironmentKeys),
  runtime: new Set<string>(runtimeEnvironmentKeys),
  test: new Set<string>(testEnvironmentKeys),
};

export const parseExample = (contents: string) =>
  new Map(
    contents
      .split(/\r?\n/)
      .filter((line) => /^[A-Z][A-Z0-9_]*=/.test(line))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)] as const;
      }),
  );
