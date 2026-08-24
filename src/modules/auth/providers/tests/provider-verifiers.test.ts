import { createHash } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { generateKeyPair, SignJWT } from "jose";
import { createTestConfig } from "@/test/config";
import { AppleTokenVerifier } from "../apple-token-verifier";
import { GoogleTokenVerifier } from "../google-token-verifier";

const sign = async (privateKey: CryptoKey, input: { audience: string; issuer: string; nonce?: string }) =>
  new SignJWT({
    email: "provider-owner@example.invalid",
    email_verified: true,
    ...(input.nonce ? { nonce: input.nonce } : {}),
  })
    .setProtectedHeader({ alg: "ES256", kid: "local-test-key" })
    .setAudience(input.audience)
    .setExpirationTime("5m")
    .setIssuedAt()
    .setIssuer(input.issuer)
    .setSubject("provider-subject-placeholder")
    .sign(privateKey);

describe("provider token verifiers", () => {
  test("accepts only configured Google audiences", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const verifier = new GoogleTokenVerifier(
      createTestConfig({ googleClientIds: ["google-client-placeholder"] }),
      async () => publicKey,
    );
    const valid = await sign(privateKey, { audience: "google-client-placeholder", issuer: "https://accounts.google.com" });
    expect((await verifier.verify(valid)).audience).toBe("google-client-placeholder");
    const rejected = await sign(privateKey, { audience: "different-google-client", issuer: "https://accounts.google.com" });
    await expect(verifier.verify(rejected)).rejects.toMatchObject({ code: "INVALID_GOOGLE_TOKEN" });
  });

  test("compares an Apple token nonce with the SHA-256 hash of the raw nonce", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const verifier = new AppleTokenVerifier(
      createTestConfig({ appleClientIds: ["apple-client-placeholder"] }),
      async () => publicKey,
    );
    const rawNonce = "raw-nonce-placeholder";
    const token = await sign(privateKey, {
      audience: "apple-client-placeholder",
      issuer: "https://appleid.apple.com",
      nonce: createHash("sha256").update(rawNonce).digest("hex"),
    });
    expect((await verifier.verify(token, { expectedNonce: rawNonce })).providerUserId).toBe("provider-subject-placeholder");
    await expect(verifier.verify(token, { expectedNonce: "different-raw-nonce" })).rejects.toMatchObject({ code: "INVALID_APPLE_NONCE" });
  });
});
