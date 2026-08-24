import { describe, expect, test } from "bun:test";
import { createApp } from "@/app";
import { createTestConfig } from "@/test/config";
import { AuthProviderRegistry, type AuthIdentityVerifier } from "../providers/auth-provider-registry";

const google: AuthIdentityVerifier = {
  isEnabled: () => true,
  provider: "google",
  async verify() { return { audience: "client-placeholder", email: "blocked@example.invalid", emailVerified: true, name: "Blocked", providerUserId: "subject-placeholder" }; },
};

describe("blocked accounts", () => {
  test("rejects new provider login and restoration of an existing session", async () => {
    const instance = createApp({ authProviderRegistry: new AuthProviderRegistry([google]), config: createTestConfig(), startWorkers: false });
    const signedIn = await instance.authService.signInWithProvider("google", "credential-placeholder");
    await instance.repositories.userRepository.update(signedIn.user.id, { accountStatus: "blocked", expectedUpdatedAt: signedIn.user.updatedAt });
    await expect(instance.authService.signInWithProvider("google", "credential-placeholder")).rejects.toMatchObject({ code: "ACCOUNT_BLOCKED" });
    await expect(instance.authService.getAuthenticatedUser(signedIn.sessionToken)).rejects.toMatchObject({ code: "ACCOUNT_BLOCKED" });
  });
});
