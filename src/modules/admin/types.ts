export const adminPermissions = [
  "users.read", "users.block", "users.sessions.revoke", "billing.read",
  "entitlements.read", "entitlements.manage", "analytics.read", "operations.read",
  "audit.read", "admins.read", "admins.manage", "admins.reset_password",
  "roles.read", "roles.manage",
] as const;
export type AdminPermission = (typeof adminPermissions)[number];

export interface AdminIdentity {
  forcePasswordChange: boolean;
  id: string;
  permissions: AdminPermission[];
  roles: string[];
  username: string;
}

export const immutableAdminRoles: Array<{ name: string; permissions: AdminPermission[] }> = [
  { name: "Super Admin", permissions: [...adminPermissions] },
  { name: "Manager", permissions: ["users.read", "users.block", "users.sessions.revoke", "billing.read", "entitlements.read", "entitlements.manage", "analytics.read", "operations.read", "audit.read"] },
  { name: "Support", permissions: ["users.read", "users.block", "users.sessions.revoke", "entitlements.read"] },
  { name: "Analyst", permissions: ["users.read", "billing.read", "entitlements.read", "analytics.read"] },
  { name: "Billing", permissions: ["billing.read", "entitlements.read", "entitlements.manage"] },
  { name: "Operations", permissions: ["users.read", "operations.read", "audit.read"] },
];

const sensitiveAuditKey = /authorization|cookie|credential|email|password|secret|session|token|webhook/i;
export const sanitizeAuditChanges = (value: unknown, key = "", seen = new WeakSet<object>()): unknown => {
  if (sensitiveAuditKey.test(key)) return "[REDACTED]";
  if (Array.isArray(value)) return value.map((item) => sanitizeAuditChanges(item, key, seen));
  if (value && typeof value === "object") {
    if (seen.has(value)) return "[CIRCULAR]";
    seen.add(value);
    return Object.fromEntries(Object.entries(value).map(([nestedKey, nested]) => [nestedKey, sanitizeAuditChanges(nested, nestedKey, seen)]));
  }
  return value;
};
