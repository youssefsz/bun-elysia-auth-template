import { importPKCS8, SignJWT } from "jose";
import type { AppConfig } from "@/config/env";
import { hasAppleServerCredentials } from "@/config/env";
import { AppError } from "@/core/http/app-error";

const APPLE_AUDIENCE = "https://appleid.apple.com";
const APPLE_REVOKE_URL = "https://appleid.apple.com/auth/revoke";
const APPLE_TOKEN_URL = "https://appleid.apple.com/auth/token";

export interface AppleTokenExchange {
  idToken: string;
  refreshToken: string;
}

export interface AppleOAuthClientProtocol {
  exchangeAuthorizationCode(code: string, clientId: string): Promise<AppleTokenExchange>;
  isConfigured(): boolean;
  revokeRefreshToken(refreshToken: string, clientId: string): Promise<void>;
}

export class AppleOAuthClient implements AppleOAuthClientProtocol {
  constructor(private readonly config: AppConfig) {}

  isConfigured() {
    return hasAppleServerCredentials(this.config);
  }

  async exchangeAuthorizationCode(code: string, clientId: string) {
    const response = await this.post(APPLE_TOKEN_URL, {
      client_id: clientId,
      client_secret: await this.createClientSecret(clientId),
      code,
      grant_type: "authorization_code",
    });
    if (!response.ok) {
      throw new AppError(401, "INVALID_APPLE_AUTHORIZATION_CODE", "Apple could not validate the authorization code.");
    }
    const body = (await response.json()) as Record<string, unknown>;
    if (typeof body.id_token !== "string" || typeof body.refresh_token !== "string") {
      throw new AppError(502, "INVALID_APPLE_TOKEN_RESPONSE", "Apple returned an incomplete token response.");
    }
    return { idToken: body.id_token, refreshToken: body.refresh_token };
  }

  async revokeRefreshToken(refreshToken: string, clientId: string) {
    const response = await this.post(APPLE_REVOKE_URL, {
      client_id: clientId,
      client_secret: await this.createClientSecret(clientId),
      token: refreshToken,
      token_type_hint: "refresh_token",
    });
    if (!response.ok) {
      throw new AppError(502, "APPLE_TOKEN_REVOCATION_FAILED", "Apple authorization could not be revoked.");
    }
  }

  private async createClientSecret(clientId: string) {
    if (!this.isConfigured() || !this.config.applePrivateKeyBase64 ||
      !this.config.appleKeyId || !this.config.appleTeamId ||
      !this.config.appleClientIds.includes(clientId)) {
      throw new AppError(503, "APPLE_AUTH_NOT_CONFIGURED", "Apple server credentials are not configured for this client ID.");
    }
    try {
      const key = await importPKCS8(
        Buffer.from(this.config.applePrivateKeyBase64, "base64").toString("utf8"),
        "ES256",
      );
      const now = Math.floor(Date.now() / 1_000);
      return new SignJWT({})
        .setProtectedHeader({ alg: "ES256", kid: this.config.appleKeyId })
        .setAudience(APPLE_AUDIENCE)
        .setExpirationTime(now + 300)
        .setIssuedAt(now)
        .setIssuer(this.config.appleTeamId)
        .setSubject(clientId)
        .sign(key);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(503, "INVALID_APPLE_PRIVATE_KEY", "The Apple private key could not sign a client secret.");
    }
  }

  private post(url: string, values: Record<string, string>) {
    return fetch(url, {
      body: new URLSearchParams(values),
      headers: { "content-type": "application/x-www-form-urlencoded" },
      method: "POST",
    });
  }
}
