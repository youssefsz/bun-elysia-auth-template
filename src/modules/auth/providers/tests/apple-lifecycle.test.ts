import { describe, expect, test } from "bun:test";
import { createApp } from "@/app";
import { createTestConfig } from "@/test/config";
import type { AppleOAuthClientProtocol } from "../apple-oauth-client";
import { AuthProviderRegistry, type AuthIdentityVerifier } from "../auth-provider-registry";
import { TokenVault } from "../token-vault";

class FakeAppleOAuthClient implements AppleOAuthClientProtocol {
  exchangeCount = 0;
  revoked: string[] = [];
  failRevocation = false;
  isConfigured() { return true; }
  async exchangeAuthorizationCode() { this.exchangeCount += 1; return { idToken: "exchanged", refreshToken: `refresh-${this.exchangeCount}` }; }
  async revokeRefreshToken(refreshToken: string) { if (this.failRevocation) throw new Error("provider_unavailable"); this.revoked.push(refreshToken); }
}

const verifier = (mismatch = false): AuthIdentityVerifier => ({
  isEnabled: () => true,
  provider: "apple",
  async verify(credential, options) {
    expect(options?.expectedNonce).toBe("raw-nonce");
    return { audience: "client.placeholder.invalid", email: "apple-owner@example.invalid", emailVerified: true, name: null, providerUserId: credential === "exchanged" && mismatch ? "different-subject" : "apple-subject-placeholder" };
  },
});

const config = createTestConfig({
  appleClientIds: ["client.placeholder.invalid"],
  appleKeyId: "key-placeholder",
  applePrivateKeyBase64: Buffer.from("-----BEGIN PRIVATE KEY-----\nplaceholder\n-----END PRIVATE KEY-----").toString("base64"),
  appleTeamId: "team-placeholder",
  appleTokenEncryptionKeyBase64: Buffer.alloc(32, 9).toString("base64"),
});

describe("Apple credential lifecycle", () => {
  test("exchanges codes, validates consistency, encrypts, and replaces refresh tokens", async () => {
    const oauth = new FakeAppleOAuthClient();
    const vault = new TokenVault(config);
    const instance = createApp({ appleOAuthClient: oauth, authProviderRegistry: new AuthProviderRegistry([verifier()]), config, startWorkers: false, tokenVault: vault });
    const profile = { authorizationCode: "authorization-code", nonce: "raw-nonce" };
    const first = await instance.authService.signInWithProvider("apple", "presented", profile);
    const firstLink = await instance.repositories.authProviderRepository.findByUserIdAndProvider(first.user.id, "apple");
    expect(await vault.decrypt(firstLink!.encryptedRefreshToken!)).toBe("refresh-1");
    await instance.authService.signInWithProvider("apple", "presented", profile);
    const replacement = await instance.repositories.authProviderRepository.findByUserIdAndProvider(first.user.id, "apple");
    expect(await vault.decrypt(replacement!.encryptedRefreshToken!)).toBe("refresh-2");
    expect(replacement!.providerClientId).toBe("client.placeholder.invalid");
    const deletion = await instance.accountService.deleteAccount(first.user.id, first.user.email);
    expect(deletion.cleanupQueued).toBe(1);
    expect(await instance.repositories.userRepository.findById(first.user.id)).toBeNull();
    expect(await instance.accountDeletionCleanupWorker.processNext()).toBe(true);
    expect(oauth.revoked).toEqual(["refresh-2"]);
  });

  test("rejects exchanged tokens for a different Apple subject", async () => {
    const instance = createApp({ appleOAuthClient: new FakeAppleOAuthClient(), authProviderRegistry: new AuthProviderRegistry([verifier(true)]), config, startWorkers: false });
    await expect(instance.authService.signInWithProvider("apple", "presented", { authorizationCode: "authorization-code", nonce: "raw-nonce" })).rejects.toMatchObject({ code: "APPLE_TOKEN_EXCHANGE_MISMATCH" });
  });

  test("commits local deletion when Apple revocation is unavailable", async () => {
    const oauth = new FakeAppleOAuthClient();
    oauth.failRevocation = true;
    const instance = createApp({ appleOAuthClient: oauth, authProviderRegistry: new AuthProviderRegistry([verifier()]), config, startWorkers: false });
    const result = await instance.authService.signInWithProvider("apple", "presented", { authorizationCode: "authorization-code", nonce: "raw-nonce" });
    await expect(instance.accountService.deleteAccount(result.user.id, result.user.email)).resolves.toMatchObject({ cleanupQueued: 1, success: true });
    expect(await instance.repositories.userRepository.findById(result.user.id)).toBeNull();
    expect(await instance.accountDeletionCleanupWorker.processNext()).toBe(true);
    expect(oauth.revoked).toEqual([]);
  });
});
