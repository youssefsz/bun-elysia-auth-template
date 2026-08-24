import { routeManifest } from "./route-manifest";

const paths: Record<string, Record<string, unknown>> = {};
for (const route of routeManifest) {
  paths[route.path] ??= {};
  const parameters = [...route.path.matchAll(/\{([^}]+)\}/g)].map((match) => ({ in: "path", name: match[1], required: true, schema: { type: "string", format: "uuid" } }));
  const adminProtected = route.path.startsWith("/api/v1/admin/") && route.path !== "/api/v1/admin/auth/login";
  const userProtected = route.path.startsWith("/api/v1/account") || route.path.startsWith("/api/v1/subscriptions") || route.path === "/api/v1/auth/providers" || route.path === "/api/v1/auth/logout-all";
  paths[route.path]![route.method] = {
    operationId: `${route.feature}_${route.method}_${route.path.replaceAll(/[^a-zA-Z0-9]+/g, "_").replaceAll(/^_|_$/g, "")}`,
    parameters,
    responses: {
      "200": { description: "Successful response", content: { "application/json": { schema: { type: "object", additionalProperties: true }, example: {} } } },
      "400": { $ref: "#/components/responses/Error" },
      "401": { $ref: "#/components/responses/Error" },
      "403": { $ref: "#/components/responses/Error" },
    },
    security: adminProtected
      ? [{ adminSessionCookie: [] }, { bearerSession: [] }]
      : userProtected
        ? [{ userSessionCookie: [] }, { bearerSession: [] }]
        : [],
    summary: route.summary,
    tags: [route.feature],
  };
}

const document = {
  openapi: "3.1.0",
  info: { title: "Mobile Backend Starter API", version: "1.0.0", description: "Reusable Bun and Elysia API for mobile applications. Optional routes exist only when their module is enabled.", license: { name: "MIT", identifier: "MIT" } },
  servers: [{ url: "https://{hostname}", variables: { hostname: { default: "api.example.invalid", description: "Configured public API hostname" } } }],
  paths,
  components: {
    responses: { Error: { description: "Structured error response", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorEnvelope" } } } } },
    schemas: { ErrorEnvelope: { type: "object", required: ["error"], properties: { error: { type: "object", required: ["code", "message", "requestId"], properties: { code: { type: "string" }, message: { type: "string" }, requestId: { type: "string" }, fieldErrors: { type: "array", items: { type: "object" } } } } } } },
    securitySchemes: {
      adminSessionCookie: { type: "apiKey", in: "cookie", name: "mobile_backend_starter_admin_session" },
      bearerSession: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      userSessionCookie: { type: "apiKey", in: "cookie", name: "mobile_backend_starter_session" },
    },
  },
};

await Bun.write(new URL("../docs/api/openapi.yaml", import.meta.url), `${JSON.stringify(document, null, 2)}\n`);
