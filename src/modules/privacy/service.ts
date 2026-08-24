import { createHmac } from "node:crypto";
import type { AppConfig } from "@/config/env";
import type { RepositorySet, RepositoryUnitOfWork } from "@/composition/repositories";
import type { AppDatabase } from "@/core/database/client";
import type { UserRepository } from "@/modules/account/types";
import { sql } from "drizzle-orm";
import { AppError } from "@/core/http/app-error";
import type { Logger } from "@/core/logging/logger";
import { PollingLoop } from "@/core/workers/polling-loop";
import { DrizzlePrivacyRepository, type CleanupJob, type PrivacyRepository } from "./repository";
import type { AccountDeletionCoordinator, AccountExportComposer, ExportContributor } from "./types";

export class AccountExportRegistry implements AccountExportComposer {
  private readonly contributors = new Map<string, ExportContributor>();
  register(contributor: ExportContributor) {
    if (this.contributors.has(contributor.key)) throw new Error(`Duplicate export contributor: ${contributor.key}`);
    this.contributors.set(contributor.key, contributor);
    return () => this.contributors.delete(contributor.key);
  }
  async sections(userId: string) {
    return Object.fromEntries(await Promise.all([...this.contributors.values()].map(async (contributor) => [contributor.key, { data: await contributor.contribute(userId), version: contributor.version }])));
  }
}

export interface CleanupIntegration {
  cleanup(job: CleanupJob): Promise<void>;
  key: string;
  prepare(userId: string): Promise<{ credential: string | null; payload: Record<string, unknown> } | null>;
}

export class DeletionCoordinator implements AccountDeletionCoordinator {
  private readonly integrations = new Map<string, CleanupIntegration>();
  constructor(private readonly deps: {
    config: AppConfig;
    database: AppDatabase | null;
    privacyRepository: PrivacyRepository;
    repositoriesForDatabase(database: AppDatabase): RepositorySet;
    unitOfWork: RepositoryUnitOfWork;
    userRepository: UserRepository;
  }) {}
  registerIntegration(integration: CleanupIntegration) {
    if (this.integrations.has(integration.key)) throw new Error(`Duplicate cleanup integration: ${integration.key}`);
    this.integrations.set(integration.key, integration);
    return () => this.integrations.delete(integration.key);
  }
  integration(key: string) { return this.integrations.get(key); }
  accountReference(userId: string) {
    return createHmac("sha256", this.deps.config.privacyReferenceHmacSecret).update(userId).digest("hex");
  }
  async delete(userId: string, confirmEmail: string) {
    const user = await this.deps.userRepository.findById(userId);
    if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    if (user.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) {
      throw new AppError(400, "EMAIL_CONFIRMATION_MISMATCH", "Confirmation email does not match the current account.");
    }
    const accountReference = this.accountReference(userId);
    const prepared = (await Promise.all([...this.integrations.values()].map(async (integration) => ({ integration, prepared: await integration.prepare(userId) })))).filter((item) => item.prepared !== null);
    const deleteLocal = async (repositories: RepositorySet) => {
      await repositories.authEmailDeliveryRepository.deleteByEmail(user.email);
      await repositories.emailVerificationTokenRepository.deleteByUserId(userId);
      await repositories.localAuthCredentialRepository.deleteByUserId(userId);
      await repositories.passwordResetTokenRepository.deleteByUserId(userId);
      await repositories.authProviderRepository.deleteByUserId(userId);
      if (!await repositories.userRepository.delete(userId)) throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    };
    const requestedAt = new Date();
    if (this.deps.database) {
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        try {
          await this.deps.database.transaction(async (transaction) => {
            await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`account-delete:${userId}`}, 0))`);
            const privacyRepository = new DrizzlePrivacyRepository(transaction as unknown as AppDatabase);
            for (const item of prepared) await privacyRepository.enqueueCleanup({ accountReference, credential: item.prepared!.credential, integrationKey: item.integration.key, payload: item.prepared!.payload });
            await deleteLocal(this.deps.repositoriesForDatabase(transaction as unknown as AppDatabase));
            await privacyRepository.recordDeletionReceipt(accountReference, requestedAt, prepared.map((item) => item.integration.key));
          }, { isolationLevel: "serializable" });
          break;
        } catch (error) {
          const code = error && typeof error === "object" && "code" in error ? String(error.code) : undefined;
          if (!code || !["23505", "40001", "40P01"].includes(code) || attempt === 5) throw error;
          await new Promise((resolve) => setTimeout(resolve, attempt * 5));
        }
      }
    } else {
      const queuedIds: string[] = [];
      try {
        for (const item of prepared) queuedIds.push(await this.deps.privacyRepository.enqueueCleanup({ accountReference, credential: item.prepared!.credential, integrationKey: item.integration.key, payload: item.prepared!.payload }));
        await this.deps.unitOfWork.execute(deleteLocal, { isolationLevel: "serializable", lockKey: `account-delete:${userId}` });
        await this.deps.privacyRepository.recordDeletionReceipt(accountReference, requestedAt, prepared.map((item) => item.integration.key));
      } catch (error) {
        await this.deps.privacyRepository.deleteCleanup(queuedIds);
        throw error;
      }
    }
    return { accountReference, cleanupQueued: prepared.length, success: true as const };
  }
}

export class AccountDeletionCleanupWorker {
  private readonly loop: PollingLoop;
  constructor(private readonly coordinator: DeletionCoordinator, private readonly repository: PrivacyRepository, private readonly logger: Logger) {
    this.loop = new PollingLoop(
      async () => await this.processNext() ? 0 : 1_000,
      (error) => this.logger.error("privacy.cleanup_worker_failed", { code: error instanceof Error ? error.name : "unknown" }),
    );
  }
  start() { this.loop.start(); }
  isRunning() { return this.loop.isRunning(); }
  stop() { return this.loop.stop(); }
  wake() { this.loop.wake(); }
  async processNext(now = new Date()) {
    const job = await this.repository.claimCleanup(now, 60, 10);
    if (!job) return false;
    const integration = this.coordinator.integration(job.integrationKey);
    try {
      if (!integration) throw new Error("cleanup_handler_not_registered");
      await integration.cleanup(job);
      await this.repository.completeCleanup(job.id);
    } catch (error) {
      const state = await this.repository.failCleanup(job.id, now, 10, error instanceof Error ? error.name : "unknown");
      this.logger.error("privacy.cleanup_failed", { integrationKey: job.integrationKey, jobId: job.id, state });
    }
    return true;
  }
}

export class LoginHistoryService {
  constructor(private readonly repository: PrivacyRepository, private readonly config: AppConfig) {}
  private hash(value: string) { return createHmac("sha256", this.config.privacyReferenceHmacSecret).update(value).digest("hex"); }
  async record(input: { client?: string; ipAddress?: string; outcome: string; provider: string; userId?: string }) {
    await this.repository.recordLogin({
      accountReference: this.hash(input.userId ?? "anonymous"),
      client: input.client?.slice(0, 120) ?? null,
      ipHash: input.ipAddress ? this.hash(input.ipAddress) : null,
      outcome: input.outcome.slice(0, 64),
      provider: input.provider.slice(0, 32),
      userId: input.userId ?? null,
    });
  }
}
