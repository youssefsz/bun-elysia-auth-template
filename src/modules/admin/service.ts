import type { AppConfig } from "@/config/env";
import { AppError } from "@/core/http/app-error";
import type { AdminRepository } from "./repository";
import type { AdminIdentity, AdminPermission } from "./types";

const requestDigest = async (value: unknown) =>
  Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)))).toString("hex");

export class AdminService {
  constructor(private readonly repository: AdminRepository, private readonly config: AppConfig) {}
  initialize() {
    const bootstrap = this.config.adminBootstrapUsername && this.config.adminBootstrapPassword
      ? { password: this.config.adminBootstrapPassword, username: this.config.adminBootstrapUsername }
      : undefined;
    return this.repository.initialize(bootstrap);
  }
  async login(username: string, password: string) {
    const result = await this.repository.login(username, password, this.config.adminSessionIdleTtlSeconds, this.config.adminSessionAbsoluteTtlSeconds);
    if (!result) throw new AppError(401, "INVALID_ADMIN_CREDENTIALS", "Invalid administrator credentials.");
    return result;
  }
  authenticate(token: string) { return this.repository.authenticate(token, this.config.adminSessionIdleTtlSeconds); }
  logout(token: string) { return this.repository.logout(token); }
  async require(token: string | null, permission?: AdminPermission) {
    if (!token) throw new AppError(401, "ADMIN_AUTHENTICATION_REQUIRED", "Administrator authentication is required.");
    const identity = await this.authenticate(token);
    if (!identity) throw new AppError(401, "INVALID_ADMIN_SESSION", "Administrator session is invalid or expired.");
    if (identity.forcePasswordChange && permission) throw new AppError(403, "ADMIN_PASSWORD_CHANGE_REQUIRED", "Replace the initial password before continuing.");
    if (permission && !identity.permissions.includes(permission)) throw new AppError(403, "ADMIN_PERMISSION_DENIED", "Administrator permission is required.");
    return identity;
  }
  async changePassword(identity: AdminIdentity, currentPassword: string, newPassword: string) {
    try { return await this.repository.changePassword(identity.id, currentPassword, newPassword); }
    catch (error) {
      if (error instanceof Error && error.message === "INVALID_ADMIN_CREDENTIALS") throw new AppError(401, "INVALID_ADMIN_CREDENTIALS", "The current administrator password is invalid.");
      throw error;
    }
  }
  listUsers(search?: string) { return this.repository.listUsers(search); }
  listAudit() { return this.repository.listAudit(); }
  listDeletionReceipts() { return this.repository.listDeletionReceipts(); }
  listRoles() { return this.repository.listRoles(); }
  listAdmins() { return this.repository.listAdmins(); }
  async blockUser(identity: AdminIdentity, userId: string, blocked: boolean, reason: string, idempotencyKey: string) {
    try {
      return await this.repository.blockUser({ adminId: identity.id, blocked, idempotencyKey, reason, requestHash: await requestDigest({ blocked, reason, userId }), userId });
    } catch (error) {
      if (error instanceof Error && error.message === "IDEMPOTENCY_CONFLICT") throw new AppError(409, "IDEMPOTENCY_CONFLICT", "The idempotency key was already used for a different request.");
      throw error;
    }
  }
  async revokeUserSessions(identity: AdminIdentity, userId: string, reason: string, idempotencyKey: string) {
    try {
      return await this.repository.revokeUserSessions({ adminId: identity.id, idempotencyKey, reason, requestHash: await requestDigest({ reason, userId }), userId });
    } catch (error) {
      if (error instanceof Error && error.message === "IDEMPOTENCY_CONFLICT") throw new AppError(409, "IDEMPOTENCY_CONFLICT", "The idempotency key was already used for a different request.");
      throw error;
    }
  }

  private async mutation<T>(operation: () => Promise<T>) {
    try { return await operation(); }
    catch (error) {
      const code = error instanceof Error ? error.message : "";
      const failures: Record<string, [number, string]> = {
        ADMIN_NOT_FOUND: [404, "The administrator was not found."],
        ADMIN_ROLE_INVALID: [400, "Every assigned administrator role must exist."],
        BILLING_CUSTOMER_NOT_FOUND: [404, "The user does not have a billing customer."],
        IDEMPOTENCY_CONFLICT: [409, "The idempotency key was already used for a different request."],
        LAST_SUPER_ADMIN: [409, "The last active Super Admin cannot be disabled or demoted."],
        ROLE_IMMUTABLE: [409, "Built-in roles cannot be changed or deleted."],
        ROLE_IN_USE: [409, "A role assigned to an administrator cannot be deleted."],
        ROLE_NOT_FOUND: [404, "The administrator role was not found."],
      };
      const failure = failures[code];
      if (failure) throw new AppError(failure[0], code, failure[1]);
      throw error;
    }
  }

  createAdmin(identity: AdminIdentity, input: { password: string; reason: string; roleIds: string[]; username: string }, idempotencyKey: string) {
    return this.mutation(async () => this.repository.createAdmin({ ...input, adminId: identity.id, idempotencyKey, requestHash: await requestDigest({ password: await requestDigest(input.password), roleIds: input.roleIds, username: input.username }) }));
  }
  setAdminStatus(identity: AdminIdentity, adminId: string, status: "active" | "disabled", reason: string, idempotencyKey: string) {
    return this.mutation(async () => this.repository.setAdminStatus({ actorAdminId: identity.id, adminId, idempotencyKey, reason, requestHash: await requestDigest({ adminId, reason, status }), status }));
  }
  resetAdminPassword(identity: AdminIdentity, adminId: string, password: string, reason: string, idempotencyKey: string) {
    return this.mutation(async () => this.repository.resetAdminPassword({ actorAdminId: identity.id, adminId, idempotencyKey, password, reason, requestHash: await requestDigest({ adminId, password: await requestDigest(password), reason }) }));
  }
  assignAdminRoles(identity: AdminIdentity, adminId: string, roleIds: string[], reason: string, idempotencyKey: string) {
    return this.mutation(async () => this.repository.assignAdminRoles({ actorAdminId: identity.id, adminId, idempotencyKey, reason, requestHash: await requestDigest({ adminId, reason, roleIds: [...roleIds].sort() }), roleIds }));
  }
  listAdminSessions(adminId: string) { return this.repository.listAdminSessions(adminId); }
  revokeAdminSessions(identity: AdminIdentity, adminId: string, reason: string, idempotencyKey: string, sessionId?: string) {
    return this.mutation(async () => this.repository.revokeAdminSessions({ actorAdminId: identity.id, adminId, idempotencyKey, reason, requestHash: await requestDigest({ adminId, reason, sessionId }), sessionId }));
  }
  createRole(identity: AdminIdentity, input: { name: string; permissions: AdminPermission[]; reason: string }, idempotencyKey: string) {
    return this.mutation(async () => this.repository.createRole({ ...input, adminId: identity.id, idempotencyKey, requestHash: await requestDigest(input) }));
  }
  updateRole(identity: AdminIdentity, roleId: string, input: { name: string; permissions: AdminPermission[]; reason: string }, idempotencyKey: string) {
    return this.mutation(async () => this.repository.updateRole({ ...input, adminId: identity.id, idempotencyKey, requestHash: await requestDigest({ ...input, roleId }), roleId }));
  }
  deleteRole(identity: AdminIdentity, roleId: string, reason: string, idempotencyKey: string) {
    return this.mutation(async () => this.repository.deleteRole({ adminId: identity.id, idempotencyKey, reason, requestHash: await requestDigest({ reason, roleId }), roleId }));
  }
  grantEntitlement(identity: AdminIdentity, userId: string, expiresAt: Date | null, reason: string, idempotencyKey: string) {
    return this.mutation(async () => this.repository.grantEntitlement({ adminId: identity.id, expiresAt, idempotencyKey, reason, requestHash: await requestDigest({ expiresAt, reason, userId }), userId }));
  }
  revokeEntitlement(identity: AdminIdentity, grantId: string, reason: string, idempotencyKey: string) {
    return this.mutation(async () => this.repository.revokeEntitlement({ adminId: identity.id, grantId, idempotencyKey, reason, requestHash: await requestDigest({ grantId, reason }) }));
  }
}
