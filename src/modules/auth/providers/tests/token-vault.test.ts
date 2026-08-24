import { describe, expect, test } from "bun:test";
import { AppError } from "@/core/http/app-error";
import { createTestConfig } from "@/test/config";
import { TokenVault } from "../token-vault";

describe("TokenVault", () => {
  test("encrypts Apple refresh tokens with versioned randomized AES-GCM ciphertext", async () => {
    const key = Buffer.alloc(32, 7).toString("base64");
    const vault = new TokenVault(createTestConfig({ appleTokenEncryptionKeyBase64: key }));
    const first = await vault.encrypt("refresh-token");
    const second = await vault.encrypt("refresh-token");
    expect(first).toStartWith("v1.");
    expect(first).not.toBe(second);
    expect(await vault.decrypt(first)).toBe("refresh-token");
    const [version, iv, encodedCiphertext] = first.split(".");
    const tamperedCiphertext = Buffer.from(encodedCiphertext!, "base64url");
    tamperedCiphertext[0] ^= 1;
    await expect(vault.decrypt(`${version}.${iv}.${tamperedCiphertext.toString("base64url")}`)).rejects.toBeInstanceOf(AppError);
  });
});
