import type { AppConfig } from "@/config/env";
import { AppError } from "@/core/http/app-error";

const VERSION = "v1";
const encode = (value: Uint8Array) => Buffer.from(value).toString("base64url");
const decode = (value: string) => new Uint8Array(Buffer.from(value, "base64url"));

export class TokenVault {
  private readonly keyBytes?: Uint8Array;

  constructor(config: AppConfig) {
    if (config.appleTokenEncryptionKeyBase64) {
      this.keyBytes = new Uint8Array(Buffer.from(config.appleTokenEncryptionKeyBase64, "base64"));
    }
  }

  isConfigured() {
    return this.keyBytes?.byteLength === 32;
  }

  async encrypt(value: string) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { iv, name: "AES-GCM" },
      await this.importKey(),
      new TextEncoder().encode(value),
    );
    return `${VERSION}.${encode(iv)}.${encode(new Uint8Array(ciphertext))}`;
  }

  async decrypt(value: string) {
    const [version, iv, ciphertext] = value.split(".");
    if (version !== VERSION || !iv || !ciphertext) {
      throw new AppError(500, "INVALID_STORED_CREDENTIAL", "The stored provider credential is invalid.");
    }
    try {
      const plaintext = await crypto.subtle.decrypt(
        { iv: decode(iv), name: "AES-GCM" },
        await this.importKey(),
        decode(ciphertext),
      );
      return new TextDecoder().decode(plaintext);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(500, "STORED_CREDENTIAL_DECRYPTION_FAILED", "The stored provider credential could not be decrypted.");
    }
  }

  private async importKey() {
    if (!this.keyBytes || this.keyBytes.byteLength !== 32) {
      throw new AppError(503, "APPLE_TOKEN_ENCRYPTION_NOT_CONFIGURED", "Apple token encryption is not configured.");
    }
    return crypto.subtle.importKey("raw", this.keyBytes as BufferSource, "AES-GCM", false, ["decrypt", "encrypt"]);
  }
}
