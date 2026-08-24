import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { AppDatabase } from "@/core/database/client";
import { createUuidV7 } from "@/core/ids";
import { adminAccountRolesTable, adminAccountsTable, adminAuditEventsTable, adminIdempotencyKeysTable, adminRolesTable, adminSessionsTable, deletionReceiptsTable, entitlementGrantsTable, revenueCatCustomersTable, usersTable } from "@/db/schema";
import type { AdminIdentity, AdminPermission } from "./types";
import { immutableAdminRoles, sanitizeAuditChanges } from "./types";

const hash = async (value: string) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))).toString("hex");
const token = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

export class AdminRepository {
  constructor(private readonly db: AppDatabase) {}

  async initialize(bootstrap?: { password: string; username: string }) {
    for (const role of immutableAdminRoles) {
      await this.db.insert(adminRolesTable).values({ id: createUuidV7(), immutable: true, ...role }).onConflictDoUpdate({ target: adminRolesTable.name, set: { immutable: true, permissions: role.permissions, updatedAt: new Date() } });
    }
    if (!bootstrap) return;
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('mobile_backend_starter_admin_bootstrap', 0))`);
      const [{ total }] = await tx.select({ total: count() }).from(adminAccountsTable);
      if (Number(total) > 0) return;
      const [role] = await tx.select().from(adminRolesTable).where(eq(adminRolesTable.name, "Super Admin")).limit(1);
      if (!role) throw new Error("SUPER_ADMIN_ROLE_MISSING");
      const id = createUuidV7();
      await tx.insert(adminAccountsTable).values({ id, passwordHash: await Bun.password.hash(bootstrap.password, { algorithm: "argon2id" }), username: bootstrap.username.toLowerCase() });
      await tx.insert(adminAccountRolesTable).values({ adminId: id, roleId: role.id });
    });
  }

  async login(username: string, password: string, idleSeconds: number, absoluteSeconds: number) {
    const account = await this.db.query.adminAccountsTable.findFirst({ where: eq(adminAccountsTable.username, username.toLowerCase()) });
    const now = new Date();
    if (!account || account.status !== "active" || (account.lockedUntil && account.lockedUntil > now)) return null;
    if (!await Bun.password.verify(password, account.passwordHash)) {
      const failures = account.failedLoginCount + 1;
      await this.db.update(adminAccountsTable).set({ failedLoginCount: failures, lockedUntil: failures >= 5 ? new Date(now.getTime() + 15 * 60_000) : null }).where(eq(adminAccountsTable.id, account.id));
      return null;
    }
    await this.db.update(adminAccountsTable).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(adminAccountsTable.id, account.id));
    const rawToken = token();
    await this.db.insert(adminSessionsTable).values({
      absoluteExpiresAt: new Date(now.getTime() + absoluteSeconds * 1_000),
      adminId: account.id,
      id: createUuidV7(),
      idleExpiresAt: new Date(now.getTime() + idleSeconds * 1_000),
      roleVersion: account.roleVersion,
      sessionVersion: account.sessionVersion,
      tokenHash: await hash(rawToken),
    });
    return { identity: await this.identity(account.id), token: rawToken };
  }

  async authenticate(rawToken: string, idleSeconds: number) {
    const session = await this.db.query.adminSessionsTable.findFirst({ where: eq(adminSessionsTable.tokenHash, await hash(rawToken)) });
    const now = new Date();
    if (!session || session.idleExpiresAt <= now || session.absoluteExpiresAt <= now) return null;
    const account = await this.db.query.adminAccountsTable.findFirst({ where: eq(adminAccountsTable.id, session.adminId) });
    if (!account || account.status !== "active" || account.sessionVersion !== session.sessionVersion || account.roleVersion !== session.roleVersion) return null;
    await this.db.update(adminSessionsTable).set({ idleExpiresAt: new Date(Math.min(now.getTime() + idleSeconds * 1_000, session.absoluteExpiresAt.getTime())), lastSeenAt: now }).where(eq(adminSessionsTable.id, session.id));
    return this.identity(account.id);
  }

  async logout(rawToken: string) { await this.db.delete(adminSessionsTable).where(eq(adminSessionsTable.tokenHash, await hash(rawToken))); }
  async logoutAll(adminId: string) { await this.db.delete(adminSessionsTable).where(eq(adminSessionsTable.adminId, adminId)); }

  async changePassword(adminId: string, currentPassword: string, newPassword: string) {
    const account = await this.db.query.adminAccountsTable.findFirst({ where: eq(adminAccountsTable.id, adminId) });
    if (!account || !await Bun.password.verify(currentPassword, account.passwordHash)) throw new Error("INVALID_ADMIN_CREDENTIALS");
    await this.db.transaction(async (tx) => {
      await tx.update(adminAccountsTable).set({ forcePasswordChange: false, passwordHash: await Bun.password.hash(newPassword, { algorithm: "argon2id" }), sessionVersion: sql`${adminAccountsTable.sessionVersion} + 1`, updatedAt: new Date() }).where(eq(adminAccountsTable.id, adminId));
      await tx.delete(adminSessionsTable).where(eq(adminSessionsTable.adminId, adminId));
    });
  }

  async identity(adminId: string): Promise<AdminIdentity | null> {
    const account = await this.db.query.adminAccountsTable.findFirst({ where: eq(adminAccountsTable.id, adminId) });
    if (!account) return null;
    const roles = await this.db.select({ name: adminRolesTable.name, permissions: adminRolesTable.permissions }).from(adminAccountRolesTable).innerJoin(adminRolesTable, eq(adminAccountRolesTable.roleId, adminRolesTable.id)).where(eq(adminAccountRolesTable.adminId, adminId));
    return {
      forcePasswordChange: account.forcePasswordChange,
      id: account.id,
      permissions: [...new Set(roles.flatMap((role) => role.permissions))] as AdminPermission[],
      roles: roles.map((role) => role.name),
      username: account.username,
    };
  }

  async listUsers(search?: string) {
    const where = search ? or(ilike(usersTable.email, `%${search}%`), ilike(usersTable.name, `%${search}%`)) : undefined;
    return this.db.select({ accountStatus: usersTable.accountStatus, blockedUntil: usersTable.blockedUntil, createdAt: usersTable.createdAt, email: usersTable.email, id: usersTable.id, name: usersTable.name, updatedAt: usersTable.updatedAt }).from(usersTable).where(where).orderBy(desc(usersTable.createdAt)).limit(100);
  }

  async privileged<T extends Record<string, unknown>>(input: { action: string; adminId: string; changes: Record<string, unknown>; idempotencyKey: string; reason: string; requestHash: string; targetId: string; targetType: string }, operation: (tx: Parameters<Parameters<AppDatabase["transaction"]>[0]>[0]) => Promise<T>) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`admin-idempotency:${input.adminId}:${input.idempotencyKey}`}, 0))`);
      const existing = await tx.query.adminIdempotencyKeysTable.findFirst({ where: and(eq(adminIdempotencyKeysTable.adminId, input.adminId), eq(adminIdempotencyKeysTable.key, input.idempotencyKey)) });
      if (existing) {
        if (existing.requestHash !== input.requestHash) throw new Error("IDEMPOTENCY_CONFLICT");
        return existing.response as T;
      }
      const response = await operation(tx);
      await tx.insert(adminAuditEventsTable).values({ action: input.action, actorAdminId: input.adminId, changes: sanitizeAuditChanges(input.changes) as Record<string, unknown>, id: createUuidV7(), idempotencyKey: input.idempotencyKey, reason: input.reason, targetId: input.targetId, targetType: input.targetType });
      await tx.insert(adminIdempotencyKeysTable).values({ adminId: input.adminId, key: input.idempotencyKey, requestHash: input.requestHash, response });
      return response;
    });
  }

  blockUser(input: { adminId: string; blocked: boolean; idempotencyKey: string; reason: string; requestHash: string; userId: string }) {
    return this.privileged({ action: input.blocked ? "user.blocked" : "user.unblocked", adminId: input.adminId, changes: { accountStatus: input.blocked ? "blocked" : "active" }, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.userId, targetType: "user" }, async (tx) => {
      const [user] = await tx.update(usersTable).set({ accountStatus: input.blocked ? "blocked" : "active", blockedAt: input.blocked ? new Date() : null, blockedBy: input.blocked ? input.adminId : null, blockedUntil: null, blockReason: input.blocked ? input.reason : null, sessionVersion: sql`${usersTable.sessionVersion} + 1`, updatedAt: new Date() }).where(eq(usersTable.id, input.userId)).returning({ id: usersTable.id });
      return { success: Boolean(user) };
    });
  }

  revokeUserSessions(input: { adminId: string; idempotencyKey: string; reason: string; requestHash: string; userId: string }) {
    return this.privileged({ action: "user.sessions_revoked", adminId: input.adminId, changes: {}, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.userId, targetType: "user" }, async (tx) => {
      const [user] = await tx.update(usersTable).set({ sessionVersion: sql`${usersTable.sessionVersion} + 1`, updatedAt: new Date() }).where(eq(usersTable.id, input.userId)).returning({ id: usersTable.id });
      return { success: Boolean(user) };
    });
  }

  listAudit() { return this.db.select().from(adminAuditEventsTable).orderBy(desc(adminAuditEventsTable.createdAt)).limit(200); }
  listDeletionReceipts() { return this.db.select().from(deletionReceiptsTable).orderBy(desc(deletionReceiptsTable.requestedAt)).limit(200); }
  listRoles() { return this.db.select().from(adminRolesTable).orderBy(asc(adminRolesTable.name)); }
  listAdmins() { return this.db.select({ createdAt: adminAccountsTable.createdAt, forcePasswordChange: adminAccountsTable.forcePasswordChange, id: adminAccountsTable.id, status: adminAccountsTable.status, username: adminAccountsTable.username }).from(adminAccountsTable).orderBy(asc(adminAccountsTable.username)); }

  async activeSuperAdminCount() {
    const [{ total }] = await this.db.select({ total: count() }).from(adminAccountsTable).innerJoin(adminAccountRolesTable, eq(adminAccountsTable.id, adminAccountRolesTable.adminId)).innerJoin(adminRolesTable, eq(adminAccountRolesTable.roleId, adminRolesTable.id)).where(and(eq(adminAccountsTable.status, "active"), eq(adminRolesTable.name, "Super Admin")));
    return Number(total);
  }

  async createAdmin(input: { adminId: string; idempotencyKey: string; password: string; reason: string; requestHash: string; roleIds: string[]; username: string }) {
    const passwordHash = await Bun.password.hash(input.password, { algorithm: "argon2id" });
    const id = createUuidV7();
    return this.privileged({ action: "admin.created", adminId: input.adminId, changes: { roleIds: input.roleIds, username: input.username.toLowerCase() }, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: id, targetType: "admin_account" }, async (tx) => {
      const roles = await tx.select({ id: adminRolesTable.id }).from(adminRolesTable).where(inArray(adminRolesTable.id, [...new Set(input.roleIds)]));
      if (roles.length !== new Set(input.roleIds).size) throw new Error("ADMIN_ROLE_INVALID");
      await tx.insert(adminAccountsTable).values({ id, passwordHash, username: input.username.toLowerCase() });
      await tx.insert(adminAccountRolesTable).values(roles.map((role) => ({ adminId: id, roleId: role.id })));
      return { id, username: input.username.toLowerCase() };
    });
  }

  setAdminStatus(input: { actorAdminId: string; adminId: string; idempotencyKey: string; reason: string; requestHash: string; status: "active" | "disabled" }) {
    return this.privileged({ action: input.status === "active" ? "admin.reactivated" : "admin.disabled", adminId: input.actorAdminId, changes: { status: input.status }, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.adminId, targetType: "admin_account" }, async (tx) => {
      const target = await tx.query.adminAccountsTable.findFirst({ where: eq(adminAccountsTable.id, input.adminId) });
      if (!target) throw new Error("ADMIN_NOT_FOUND");
      if (input.status === "disabled" && target.status === "active") {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('mobile_backend_starter_last_super_admin', 0))`);
        const superRole = await tx.query.adminRolesTable.findFirst({ where: eq(adminRolesTable.name, "Super Admin") });
        const assigned = superRole ? await tx.query.adminAccountRolesTable.findFirst({ where: and(eq(adminAccountRolesTable.adminId, input.adminId), eq(adminAccountRolesTable.roleId, superRole.id)) }) : null;
        if (assigned) {
          const [{ total }] = await tx.select({ total: count() }).from(adminAccountsTable).innerJoin(adminAccountRolesTable, eq(adminAccountsTable.id, adminAccountRolesTable.adminId)).where(and(eq(adminAccountsTable.status, "active"), eq(adminAccountRolesTable.roleId, superRole!.id)));
          if (Number(total) <= 1) throw new Error("LAST_SUPER_ADMIN");
        }
      }
      await tx.update(adminAccountsTable).set({ sessionVersion: sql`${adminAccountsTable.sessionVersion} + 1`, status: input.status, updatedAt: new Date() }).where(eq(adminAccountsTable.id, input.adminId));
      await tx.delete(adminSessionsTable).where(eq(adminSessionsTable.adminId, input.adminId));
      return { adminId: input.adminId, status: input.status };
    });
  }

  async resetAdminPassword(input: { actorAdminId: string; adminId: string; idempotencyKey: string; password: string; reason: string; requestHash: string }) {
    const passwordHash = await Bun.password.hash(input.password, { algorithm: "argon2id" });
    return this.privileged({ action: "admin.password_reset", adminId: input.actorAdminId, changes: { forcePasswordChange: true }, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.adminId, targetType: "admin_account" }, async (tx) => {
      const rows = await tx.update(adminAccountsTable).set({ forcePasswordChange: true, passwordHash, sessionVersion: sql`${adminAccountsTable.sessionVersion} + 1`, updatedAt: new Date() }).where(eq(adminAccountsTable.id, input.adminId)).returning({ id: adminAccountsTable.id });
      if (!rows[0]) throw new Error("ADMIN_NOT_FOUND");
      await tx.delete(adminSessionsTable).where(eq(adminSessionsTable.adminId, input.adminId));
      return { adminId: input.adminId, passwordReset: true };
    });
  }

  assignAdminRoles(input: { actorAdminId: string; adminId: string; idempotencyKey: string; reason: string; requestHash: string; roleIds: string[] }) {
    const roleIds = [...new Set(input.roleIds)];
    return this.privileged({ action: "admin.roles_updated", adminId: input.actorAdminId, changes: { roleIds }, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.adminId, targetType: "admin_account" }, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('mobile_backend_starter_last_super_admin', 0))`);
      const target = await tx.query.adminAccountsTable.findFirst({ where: eq(adminAccountsTable.id, input.adminId) });
      if (!target) throw new Error("ADMIN_NOT_FOUND");
      const roles = await tx.select({ id: adminRolesTable.id, name: adminRolesTable.name }).from(adminRolesTable).where(inArray(adminRolesTable.id, roleIds));
      if (roles.length !== roleIds.length) throw new Error("ADMIN_ROLE_INVALID");
      const superRole = await tx.query.adminRolesTable.findFirst({ where: eq(adminRolesTable.name, "Super Admin") });
      if (target.status === "active" && superRole) {
        const currentlySuper = await tx.query.adminAccountRolesTable.findFirst({ where: and(eq(adminAccountRolesTable.adminId, input.adminId), eq(adminAccountRolesTable.roleId, superRole.id)) });
        if (currentlySuper && !roleIds.includes(superRole.id)) {
          const [{ total }] = await tx.select({ total: count() }).from(adminAccountsTable).innerJoin(adminAccountRolesTable, eq(adminAccountsTable.id, adminAccountRolesTable.adminId)).where(and(eq(adminAccountsTable.status, "active"), eq(adminAccountRolesTable.roleId, superRole.id)));
          if (Number(total) <= 1) throw new Error("LAST_SUPER_ADMIN");
        }
      }
      await tx.delete(adminAccountRolesTable).where(eq(adminAccountRolesTable.adminId, input.adminId));
      await tx.insert(adminAccountRolesTable).values(roleIds.map((roleId) => ({ adminId: input.adminId, roleId })));
      await tx.update(adminAccountsTable).set({ roleVersion: sql`${adminAccountsTable.roleVersion} + 1`, sessionVersion: sql`${adminAccountsTable.sessionVersion} + 1`, updatedAt: new Date() }).where(eq(adminAccountsTable.id, input.adminId));
      await tx.delete(adminSessionsTable).where(eq(adminSessionsTable.adminId, input.adminId));
      return { adminId: input.adminId, roleIds };
    });
  }

  listAdminSessions(adminId: string) { return this.db.select({ absoluteExpiresAt: adminSessionsTable.absoluteExpiresAt, createdAt: adminSessionsTable.createdAt, id: adminSessionsTable.id, idleExpiresAt: adminSessionsTable.idleExpiresAt, lastSeenAt: adminSessionsTable.lastSeenAt }).from(adminSessionsTable).where(eq(adminSessionsTable.adminId, adminId)).orderBy(desc(adminSessionsTable.createdAt)).limit(100); }

  revokeAdminSessions(input: { actorAdminId: string; adminId: string; idempotencyKey: string; reason: string; requestHash: string; sessionId?: string }) {
    return this.privileged({ action: input.sessionId ? "admin.session_revoked" : "admin.sessions_revoked", adminId: input.actorAdminId, changes: input.sessionId ? { sessionId: input.sessionId } : {}, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.adminId, targetType: "admin_account" }, async (tx) => {
      const condition = input.sessionId ? and(eq(adminSessionsTable.adminId, input.adminId), eq(adminSessionsTable.id, input.sessionId)) : eq(adminSessionsTable.adminId, input.adminId);
      const rows = await tx.delete(adminSessionsTable).where(condition).returning({ id: adminSessionsTable.id });
      return { adminId: input.adminId, revokedCount: rows.length };
    });
  }

  createRole(input: { adminId: string; idempotencyKey: string; name: string; permissions: AdminPermission[]; reason: string; requestHash: string }) {
    const id = createUuidV7();
    return this.privileged({ action: "role.created", adminId: input.adminId, changes: { name: input.name, permissions: input.permissions }, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: id, targetType: "admin_role" }, async (tx) => {
      await tx.insert(adminRolesTable).values({ id, immutable: false, name: input.name, permissions: input.permissions });
      return { id, immutable: false, name: input.name, permissions: input.permissions };
    });
  }

  updateRole(input: { adminId: string; idempotencyKey: string; name: string; permissions: AdminPermission[]; reason: string; requestHash: string; roleId: string }) {
    return this.privileged({ action: "role.updated", adminId: input.adminId, changes: { name: input.name, permissions: input.permissions }, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.roleId, targetType: "admin_role" }, async (tx) => {
      const role = await tx.query.adminRolesTable.findFirst({ where: eq(adminRolesTable.id, input.roleId) });
      if (!role) throw new Error("ROLE_NOT_FOUND");
      if (role.immutable) throw new Error("ROLE_IMMUTABLE");
      await tx.update(adminRolesTable).set({ name: input.name, permissions: input.permissions, updatedAt: new Date() }).where(eq(adminRolesTable.id, input.roleId));
      const admins = await tx.select({ id: adminAccountsTable.id }).from(adminAccountsTable).innerJoin(adminAccountRolesTable, eq(adminAccountsTable.id, adminAccountRolesTable.adminId)).where(eq(adminAccountRolesTable.roleId, input.roleId));
      if (admins.length) {
        await tx.update(adminAccountsTable).set({ roleVersion: sql`${adminAccountsTable.roleVersion} + 1`, sessionVersion: sql`${adminAccountsTable.sessionVersion} + 1` }).where(inArray(adminAccountsTable.id, admins.map((admin) => admin.id)));
        await tx.delete(adminSessionsTable).where(inArray(adminSessionsTable.adminId, admins.map((admin) => admin.id)));
      }
      return { id: input.roleId, immutable: false, name: input.name, permissions: input.permissions };
    });
  }

  deleteRole(input: { adminId: string; idempotencyKey: string; reason: string; requestHash: string; roleId: string }) {
    return this.privileged({ action: "role.deleted", adminId: input.adminId, changes: {}, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.roleId, targetType: "admin_role" }, async (tx) => {
      const role = await tx.query.adminRolesTable.findFirst({ where: eq(adminRolesTable.id, input.roleId) });
      if (!role) throw new Error("ROLE_NOT_FOUND");
      if (role.immutable) throw new Error("ROLE_IMMUTABLE");
      const assigned = await tx.query.adminAccountRolesTable.findFirst({ where: eq(adminAccountRolesTable.roleId, input.roleId) });
      if (assigned) throw new Error("ROLE_IN_USE");
      await tx.delete(adminRolesTable).where(eq(adminRolesTable.id, input.roleId));
      return { deleted: true, roleId: input.roleId };
    });
  }

  grantEntitlement(input: { adminId: string; expiresAt: Date | null; idempotencyKey: string; reason: string; requestHash: string; userId: string }) {
    const grantId = createUuidV7();
    return this.privileged({ action: "entitlement.granted", adminId: input.adminId, changes: { expiresAt: input.expiresAt?.toISOString() ?? null }, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.userId, targetType: "user" }, async (tx) => {
      const customer = await tx.query.revenueCatCustomersTable.findFirst({ where: eq(revenueCatCustomersTable.userId, input.userId) });
      if (!customer) throw new Error("BILLING_CUSTOMER_NOT_FOUND");
      await tx.insert(entitlementGrantsTable).values({ adminId: input.adminId, customerId: customer.customerId, expiresAt: input.expiresAt, id: grantId, reason: input.reason });
      return { grantId, userId: input.userId };
    });
  }

  revokeEntitlement(input: { adminId: string; grantId: string; idempotencyKey: string; reason: string; requestHash: string }) {
    return this.privileged({ action: "entitlement.revoked", adminId: input.adminId, changes: { grantId: input.grantId }, idempotencyKey: input.idempotencyKey, reason: input.reason, requestHash: input.requestHash, targetId: input.grantId, targetType: "entitlement_grant" }, async (tx) => {
      const rows = await tx.update(entitlementGrantsTable).set({ active: false, revokedAt: new Date() }).where(and(eq(entitlementGrantsTable.id, input.grantId), eq(entitlementGrantsTable.active, true))).returning({ id: entitlementGrantsTable.id });
      return { grantId: input.grantId, revoked: rows.length > 0 };
    });
  }
}
