import { describe, expect, test } from "bun:test";
import { createApp } from "@/app";
import { createTestConfig } from "./config";

const describeDatabase = Bun.env.RUN_DATABASE_TESTS === "true" ? describe : describe.skip;
const databaseUrl = Bun.env.DATABASE_URL;

describeDatabase("isolated PostgreSQL database contracts", () => {
  test("rolls transactions back and enforces optimistic account updates", async () => {
    const instance = createApp({ config: createTestConfig({ databaseUrl }), initializeServices: false, startWorkers: false });
    try {
      const email = `database-${crypto.randomUUID()}@example.invalid`;
      let rolledBackId = "";
      await expect(instance.repositories.unitOfWork.execute(async (repositories) => {
        const user = await repositories.userRepository.create({ email, emailVerified: true, name: "Rollback" });
        rolledBackId = user.id;
        throw new Error("rollback-placeholder");
      })).rejects.toThrow("rollback-placeholder");
      expect(await instance.repositories.userRepository.findById(rolledBackId)).toBeNull();

      const user = await instance.repositories.userRepository.create({ email: `optimistic-${crypto.randomUUID()}@example.invalid`, emailVerified: true, name: "Initial" });
      const [first, second] = await Promise.all([
        instance.repositories.userRepository.update(user.id, { expectedUpdatedAt: user.updatedAt, name: "First" }),
        instance.repositories.userRepository.update(user.id, { expectedUpdatedAt: user.updatedAt, name: "Second" }),
      ]);
      expect([first, second].filter(Boolean)).toHaveLength(1);
    } finally {
      await instance.database.sql?.end({ timeout: 5 });
    }
  });

  test("enforces admin bootstrap, permissions, lockout, idempotency, audit, and last-Super-Admin rules", async () => {
    const config = createTestConfig({
      adminBootstrapPassword: "initial-password-placeholder",
      adminBootstrapUsername: "bootstrap-admin",
      adminEnabled: true,
      databaseUrl,
    });
    const instance = createApp({
      config,
      initializeServices: false,
      startWorkers: false,
    });
    const concurrent = createApp({ config, initializeServices: false, startWorkers: false });
    try {
      await Promise.all([instance.adminService!.initialize(), concurrent.adminService!.initialize()]);
      expect(await instance.adminService!.listAdmins()).toHaveLength(1);

      const initial = await instance.adminService!.login("bootstrap-admin", "initial-password-placeholder");
      expect(initial.identity?.forcePasswordChange).toBe(true);
      await expect(instance.adminService!.require(initial.token, "users.read")).rejects.toMatchObject({ code: "ADMIN_PASSWORD_CHANGE_REQUIRED" });
      await instance.adminService!.changePassword(initial.identity!, "initial-password-placeholder", "replacement-password-placeholder");
      const authenticated = await instance.adminService!.login("bootstrap-admin", "replacement-password-placeholder");
      expect(authenticated.identity?.forcePasswordChange).toBe(false);

      const supportRole = (await instance.adminService!.listRoles()).find((role) => role.name === "Support")!;
      const idempotencyKey = `create-support-${crypto.randomUUID()}`;
      const input = { password: "support-password-placeholder", reason: "Database contract", roleIds: [supportRole.id], username: `support-${crypto.randomUUID()}` };
      const created = await instance.adminService!.createAdmin(authenticated.identity!, input, idempotencyKey);
      expect(await instance.adminService!.createAdmin(authenticated.identity!, input, idempotencyKey)).toEqual(created);
      await expect(instance.adminService!.createAdmin(authenticated.identity!, { ...input, username: `${input.username}-conflict` }, idempotencyKey)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
      expect((await instance.adminService!.listAudit()).filter((event) => event.idempotencyKey === idempotencyKey)).toHaveLength(1);

      const supportInitial = await instance.adminService!.login(input.username, input.password);
      await instance.adminService!.changePassword(supportInitial.identity!, input.password, "support-replacement-placeholder");
      const support = await instance.adminService!.login(input.username, "support-replacement-placeholder");
      expect((await instance.adminService!.require(support.token, "users.read")).id).toBe(created.id);
      await expect(instance.adminService!.require(support.token, "admins.manage")).rejects.toMatchObject({ code: "ADMIN_PERMISSION_DENIED" });
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await expect(instance.adminService!.login(input.username, "incorrect-password-placeholder")).rejects.toMatchObject({ code: "INVALID_ADMIN_CREDENTIALS" });
      }
      await expect(instance.adminService!.login(input.username, "support-replacement-placeholder")).rejects.toMatchObject({ code: "INVALID_ADMIN_CREDENTIALS" });

      await expect(instance.adminService!.setAdminStatus(authenticated.identity!, authenticated.identity!.id, "disabled", "Safety contract", `last-super-${crypto.randomUUID()}`)).rejects.toMatchObject({ code: "LAST_SUPER_ADMIN" });
    } finally {
      await Promise.all([
        instance.database.sql?.end({ timeout: 5 }),
        concurrent.database.sql?.end({ timeout: 5 }),
      ]);
    }
  });

  test("reconciles persisted telemetry into daily analytics", async () => {
    const instance = createApp({
      config: createTestConfig({ adminEnabled: true, analyticsEnabled: true, databaseUrl, telemetryEnabled: true }),
      initializeServices: false,
      startWorkers: false,
    });
    try {
      const user = await instance.repositories.userRepository.create({
        email: `analytics-${crypto.randomUUID()}@example.invalid`,
        emailVerified: true,
        name: "Analytics contract",
      });
      const installationId = crypto.randomUUID();
      const now = new Date();
      const result = await instance.telemetryService!.ingest({
        events: [
          { id: crypto.randomUUID(), name: "onboarding_started", occurredAt: now.toISOString(), properties: {} },
          { id: crypto.randomUUID(), name: "onboarding_completed", occurredAt: now.toISOString(), properties: { durationMs: 42_000 } },
        ],
        installationId,
      }, user.id);
      expect(result.accepted).toBe(2);
      expect(await instance.analyticsWorker!.runOnce(now)).toBe(true);
      const readout = await instance.analyticsService!.read("onboarding");
      expect(readout.state).toBe("available");
      expect(readout.data?.[readout.data.length - 1]?.metrics).toMatchObject({
        averageCompletionDurationMs: 42_000,
        completed: 1,
        started: 1,
      });
    } finally {
      await instance.database.sql?.end({ timeout: 5 });
    }
  });

  test("commits local deletion while unavailable integrations retry", async () => {
    const instance = createApp({
      config: createTestConfig({ databaseUrl }),
      initializeServices: false,
      startWorkers: false,
    });
    try {
      instance.deletionCoordinator.registerIntegration({
        async cleanup() { throw new Error("provider_unavailable"); },
        key: `unavailable-${crypto.randomUUID()}`,
        async prepare() { return { credential: "encrypted-placeholder", payload: { providerReference: "opaque-placeholder" } }; },
      });
      const email = `deletion-${crypto.randomUUID()}@example.invalid`;
      const user = await instance.repositories.userRepository.create({ email, emailVerified: true, name: "Deletion contract" });
      const deleted = await instance.accountService.deleteAccount(user.id, email);
      expect(deleted).toMatchObject({ cleanupQueued: 1, success: true });
      expect(await instance.repositories.userRepository.findById(user.id)).toBeNull();
      expect(await instance.accountDeletionCleanupWorker.processNext()).toBe(true);
      expect(await instance.repositories.userRepository.findById(user.id)).toBeNull();
    } finally {
      await instance.database.sql?.end({ timeout: 5 });
    }
  });
});
