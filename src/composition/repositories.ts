import { sql } from "drizzle-orm";
import { createDrizzleAccountRepositories, createInMemoryAccountRepositories, createMemoryAccountStores, type AccountRepositorySet } from "@/modules/account/repository";
import { createDrizzleAuthRepositories, createInMemoryAuthRepositories, createMemoryAuthStores, type AuthRepositorySet } from "@/modules/auth/repository";
import type { Logger } from "@/core/logging/logger";
import type { AppDatabase } from "@/core/database/client";

export type RepositorySet = AuthRepositorySet & AccountRepositorySet;

export interface RepositoryUnitOfWork {
  execute<T>(
    operation: (repositories: RepositorySet) => Promise<T>,
    options?: { isolationLevel?: "read committed" | "serializable"; lockKey?: string },
  ): Promise<T>;
}

export const createDrizzleRepositorySet = (db: AppDatabase): RepositorySet => ({
  ...createDrizzleAccountRepositories(db),
  ...createDrizzleAuthRepositories(db),
});

const retryableCodes = new Set(["23505", "40001", "40P01"]);
const errorCode = (error: unknown) => {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current && typeof current === "object"; depth += 1) {
    if ("code" in current && current.code) return String(current.code);
    current = "cause" in current ? current.cause : undefined;
  }
  return undefined;
};

const retryDelay = (attempt: number) =>
  new Promise((resolve) => setTimeout(resolve, Math.max(1, Math.floor(Math.random() * Math.min(2 ** attempt * 2, 64)))));

export const createRepositories = (db: AppDatabase | null, logger: Logger) => {
  if (db) {
    const repositories = createDrizzleRepositorySet(db);
    const unitOfWork: RepositoryUnitOfWork = {
      async execute<T>(operation: (repositories: RepositorySet) => Promise<T>, options?: { isolationLevel?: "read committed" | "serializable"; lockKey?: string }) {
        for (let attempt = 1; attempt <= 5; attempt += 1) {
          try {
            return await db.transaction(async (transaction) => {
              if (options?.lockKey) {
                await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${options.lockKey}, 0))`);
              }
              return operation(createDrizzleRepositorySet(transaction as unknown as AppDatabase));
            }, { isolationLevel: options?.isolationLevel ?? "serializable" });
          } catch (error) {
            const code = errorCode(error);
            if (!code || !retryableCodes.has(code) || attempt === 5) throw error;
            logger.warn("database.transaction_retry", { attempt, code });
            await retryDelay(attempt);
          }
        }
        throw new Error("Database transaction retry limit exceeded.");
      },
    };
    return { ...repositories, unitOfWork };
  }

  logger.warn("database.memory_adapter_enabled", {});
  const accountStores = createMemoryAccountStores();
  const authStores = createMemoryAuthStores();
  const repositories: RepositorySet = { ...createInMemoryAccountRepositories(accountStores), ...createInMemoryAuthRepositories(authStores) };
  const stores: Array<Map<string, unknown>> = [
    accountStores.users as Map<string, unknown>,
    authStores.deliveries as Map<string, unknown>,
    authStores.localCredentials as Map<string, unknown>,
    authStores.passwordResets as Map<string, unknown>,
    authStores.providers as Map<string, unknown>,
    authStores.verifications as Map<string, unknown>,
  ];
  let tail: Promise<void> = Promise.resolve();
  const unitOfWork: RepositoryUnitOfWork = {
    async execute<T>(operation: (repositories: RepositorySet) => Promise<T>) {
      const previous = tail;
      let release = () => {};
      tail = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      const snapshots = stores.map((store) => [...store.entries()]);
      try { return await operation(repositories); }
      catch (error) {
        stores.forEach((store, index) => {
          store.clear();
          for (const [key, value] of snapshots[index]!) store.set(key, value);
        });
        throw error;
      } finally { release(); }
    },
  };
  return { ...repositories, unitOfWork };
};
