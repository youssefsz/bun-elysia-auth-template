import { describe, expect, test } from "bun:test";
import { adminPermissions, immutableAdminRoles, sanitizeAuditChanges } from "../types";

describe("admin contracts", () => {
  test("keeps the fixed permission catalog and generic immutable roles", () => {
    expect(adminPermissions).toEqual([
      "users.read", "users.block", "users.sessions.revoke", "billing.read",
      "entitlements.read", "entitlements.manage", "analytics.read", "operations.read",
      "audit.read", "admins.read", "admins.manage", "admins.reset_password",
      "roles.read", "roles.manage",
    ]);
    expect(immutableAdminRoles.map((role) => role.name)).toEqual(["Super Admin", "Manager", "Support", "Analyst", "Billing", "Operations"]);
  });

  test("redacts nested sensitive audit changes", () => {
    expect(sanitizeAuditChanges({ password: "secret", safe: { status: "active", token: "secret" } })).toEqual({ password: "[REDACTED]", safe: { status: "active", token: "[REDACTED]" } });
  });
});
