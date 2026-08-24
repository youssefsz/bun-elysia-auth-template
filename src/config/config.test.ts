import { describe, expect, test } from "bun:test";
import { deprecatedEnvironmentKeys, loadConfig, runtimeEnvironmentKeys, validateConfig } from "./env";
import { deploymentEnvironmentKeys, environmentOwnership, parseExample, testEnvironmentKeys } from "../../scripts/config-inventory";
import { generateConfigurationReference } from "../../scripts/generate-config-reference";

const root = new URL("../../", import.meta.url);
const withEnvironment = <T>(values: Record<string, string | undefined>, operation: () => T) => {
  const before = Object.fromEntries(Object.keys(values).map((key) => [key, Bun.env[key]]));
  try {
    for (const [key, value] of Object.entries(values)) value === undefined ? delete Bun.env[key] : Bun.env[key] = value;
    return operation();
  } finally {
    for (const [key, value] of Object.entries(before)) value === undefined ? delete Bun.env[key] : Bun.env[key] = value;
  }
};

describe("configuration", () => {
  test("rejects production defaults and partial Apple credentials", () => {
    withEnvironment({ DATABASE_URL: undefined, NODE_ENV: "production", SESSION_SECRET: undefined }, () => {
      expect(() => validateConfig(loadConfig())).toThrow("DATABASE_URL");
    });
    withEnvironment({ APPLE_KEY_ID: "key", APPLE_TEAM_ID: undefined, NODE_ENV: "test" }, () => {
      expect(() => validateConfig(loadConfig())).toThrow("all-or-none");
    });
  });

  test("checks optional module dependencies", () => {
    withEnvironment({ ADMIN_ENABLED: "false", ANALYTICS_ENABLED: "true", NODE_ENV: "test" }, () => {
      expect(() => validateConfig(loadConfig())).toThrow("ANALYTICS_ENABLED");
    });
    withEnvironment({ DATABASE_URL: undefined, NODE_ENV: "test", REVENUECAT_ENABLED: "true" }, () => {
      expect(() => validateConfig(loadConfig())).toThrow("DATABASE_URL");
    });
    withEnvironment({ ADMIN_ENABLED: "false", ANALYTICS_ENABLED: "false", NODE_ENV: "test", REVENUECAT_ENABLED: "false", TELEMETRY_ENABLED: "false" }, () => {
      expect(validateConfig(loadConfig()).envName).toBe("test");
    });
  });

  test("validates every optional-module flag combination", () => {
    for (let mask = 0; mask < 16; mask += 1) {
      const adminEnabled = Boolean(mask & 1);
      const revenueCatEnabled = Boolean(mask & 2);
      const telemetryEnabled = Boolean(mask & 4);
      const analyticsEnabled = Boolean(mask & 8);
      const config = {
        ...loadConfig(),
        adminEnabled,
        analyticsEnabled,
        databaseUrl: adminEnabled || revenueCatEnabled ? "postgres://starter:starter@localhost/mobile_backend_starter_test" : undefined,
        envName: "test" as const,
        isProduction: false,
        revenueCatAllowedAppIds: [],
        revenueCatAllowedProductIds: revenueCatEnabled ? ["product-placeholder"] : [],
        revenueCatEnabled,
        revenueCatEntitlementLookupKey: revenueCatEnabled ? "premium-placeholder" : undefined,
        revenueCatPrimaryAppId: revenueCatEnabled ? "app-placeholder" : undefined,
        revenueCatProjectId: revenueCatEnabled ? "project-placeholder" : undefined,
        revenueCatRestV2Key: revenueCatEnabled ? "rest-placeholder" : undefined,
        revenueCatWebhookAuthorization: revenueCatEnabled ? "Bearer webhook-placeholder" : undefined,
        revenueCatWebhookHmacSecret: revenueCatEnabled ? "hmac-placeholder-value" : undefined,
        telemetryEnabled,
      };
      if (analyticsEnabled && !adminEnabled) expect(() => validateConfig(config), `mask ${mask}`).toThrow("ANALYTICS_ENABLED");
      else expect(() => validateConfig(config), `mask ${mask}`).not.toThrow();
    }
  });

  test("keeps examples, ownership, source access, and generated reference synchronized", async () => {
    const runtimeExample = parseExample(await Bun.file(new URL(".env.example", root)).text());
    const testExample = parseExample(await Bun.file(new URL(".env.test.example", root)).text());
    const deployment = new Set<string>(deploymentEnvironmentKeys);
    const runtimeKeys = new Set<string>(runtimeEnvironmentKeys);
    expect(new Set([...runtimeExample.keys()].filter((key) => !deployment.has(key)))).toEqual(runtimeKeys);
    expect(new Set([...runtimeExample.keys()].filter((key) => deployment.has(key)))).toEqual(deployment);
    expect(new Set([...testExample.keys()].filter((key) => key !== "NODE_ENV"))).toEqual(new Set<string>(testEnvironmentKeys));
    expect(testExample.get("NODE_ENV")).toBe("test");

    const sourceFiles = [...new Bun.Glob("{src,scripts}/**/*.ts").scanSync({ cwd: new URL(".", root).pathname })];
    const accessed = new Set<string>();
    for (const path of sourceFiles) {
      const source = await Bun.file(new URL(path, root)).text();
      for (const match of source.matchAll(/Bun\.env\.([A-Z][A-Z0-9_]*)/g)) accessed.add(match[1]!);
    }
    for (const key of accessed) {
      const owners = Object.entries(environmentOwnership).filter(([, keys]) => keys.has(key)).map(([owner]) => owner);
      expect(owners.length, `${key} has no configuration category`).toBeGreaterThan(0);
      expect(owners, `${key} has duplicate owners`).toHaveLength(1);
    }
    expect(new Set<string>(deprecatedEnvironmentKeys)).toEqual(environmentOwnership.deprecated);

    const forbiddenExamples = /example\.com|@example\.|\b(sk_|pk_|prod_|entitlement_)[A-Za-z0-9]/i;
    expect(await Bun.file(new URL(".env.example", root)).text()).not.toMatch(forbiddenExamples);
    expect(await Bun.file(new URL("docs/configuration.md", root)).text()).toBe(await generateConfigurationReference());
  });
});
