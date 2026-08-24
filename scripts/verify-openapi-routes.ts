import { createApp } from "../src/app";
import { loadConfig } from "../src/config/env";
import { routeManifest } from "./route-manifest";

const config = {
  ...loadConfig(),
  adminBootstrapPassword: undefined,
  adminBootstrapUsername: undefined,
  adminEnabled: true,
  analyticsEnabled: true,
  appleKeyId: undefined,
  applePrivateKeyBase64: undefined,
  appleTeamId: undefined,
  appleTokenEncryptionKeyBase64: undefined,
  databaseUrl: "postgres://starter:starter@127.0.0.1:1/mobile_backend_starter_route_inventory",
  envName: "test" as const,
  isProduction: false,
  revenueCatAllowedAppIds: ["app.placeholder.invalid"],
  revenueCatAllowedProductIds: ["product.placeholder.invalid"],
  revenueCatEnabled: true,
  revenueCatEntitlementLookupKey: "premium-placeholder",
  revenueCatPrimaryAppId: "app.placeholder.invalid",
  revenueCatProjectId: "project-placeholder",
  revenueCatRestV2Key: "placeholder",
  revenueCatWebhookAuthorization: "placeholder",
  revenueCatWebhookHmacSecret: "hmac-placeholder-value",
  telemetryEnabled: true,
};
const instance = createApp({ config, initializeServices: false, startWorkers: false });
const normalize = (path: string) => path.replaceAll(/:([A-Za-z0-9_]+)/g, "{$1}").replace(/\/$/, "") || "/";
const actual = new Set(instance.app.routes.map((route) => `${route.method.toLowerCase()} ${normalize(route.path)}`));
const expected = new Set(routeManifest.map((route) => `${route.method} ${route.path}`));
const documented = JSON.parse(await Bun.file(new URL("../docs/api/openapi.yaml", import.meta.url)).text()) as { paths: Record<string, Record<string, unknown>> };
const documentedRoutes = new Set(Object.entries(documented.paths).flatMap(([path, operations]) => Object.keys(operations).map((method) => `${method} ${path}`)));
const difference = (left: Set<string>, right: Set<string>) => [...left].filter((value) => !right.has(value)).sort();
const unexpected = difference(actual, expected);
const missing = difference(expected, actual);
const undocumented = difference(expected, documentedRoutes);
const stale = difference(documentedRoutes, expected);
const incompleteResponses = Object.entries(documented.paths).flatMap(([path, operations]) => Object.entries(operations).flatMap(([method, operation]) => {
  const response = (operation as { responses?: Record<string, { content?: Record<string, { example?: unknown; schema?: unknown }> }> }).responses?.["200"]?.content?.["application/json"];
  return response?.schema && "example" in response ? [] : [`${method} ${path}`];
}));
if (unexpected.length || missing.length || undocumented.length || stale.length || incompleteResponses.length) {
  throw new Error(JSON.stringify({ incompleteResponses, missing, stale, undocumented, unexpected }, null, 2));
}
await instance.database.sql?.end({ timeout: 1 });
console.log(`Verified ${expected.size} application routes against OpenAPI.`);
