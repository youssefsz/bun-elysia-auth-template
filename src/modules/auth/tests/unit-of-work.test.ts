import { describe, expect, test } from "bun:test";
import { createRepositories } from "@/composition/repositories";

const logger = { error() {}, info() {}, warn() {} };

describe("memory unit of work", () => {
  test("rolls every repository back when an operation fails", async () => {
    const repositories = createRepositories(null, logger);
    const user = await repositories.userRepository.create({ email: "rollback@example.invalid", emailVerified: true, name: "Rollback" });
    await expect(repositories.unitOfWork.execute(async (transaction) => {
      await transaction.authProviderRepository.create({ provider: "google", providerUserId: "provider-placeholder", userId: user.id });
      await transaction.userRepository.delete(user.id);
      throw new Error("rollback");
    })).rejects.toThrow("rollback");
    expect(await repositories.userRepository.findById(user.id)).not.toBeNull();
    expect(await repositories.authProviderRepository.listByUserId(user.id)).toEqual([]);
  });
});
