import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { AppConfig } from "@/config/env";
import type {
  AuthIdentityVerifier,
  ExternalAuthIdentity,
  VerifyIdentityOptions,
} from "./auth-provider-registry";
import { AppError } from "@/core/http/app-error";

const APPLE_JWKS = createRemoteJWKSet(
  new URL("https://appleid.apple.com/auth/keys"),
);

const APPLE_ISSUER = "https://appleid.apple.com";

export class AppleTokenVerifier implements AuthIdentityVerifier {
  readonly provider = "apple" as const;

  constructor(
    private readonly config: AppConfig,
    private readonly keySet: JWTVerifyGetKey = APPLE_JWKS,
  ) {}

  isEnabled() {
    return this.config.appleClientIds.length > 0;
  }

  async verify(
    idToken: string,
    options: VerifyIdentityOptions = {},
  ): Promise<ExternalAuthIdentity> {
    if (!this.isEnabled()) {
      throw new AppError(
        503,
        "APPLE_AUTH_NOT_CONFIGURED",
        "Apple authentication is not configured.",
      );
    }

    try {
      const { payload } = await jwtVerify(idToken, this.keySet, {
        audience: this.config.appleClientIds,
        issuer: APPLE_ISSUER,
      });

      const subject = payload.sub;
      const audience = Array.isArray(payload.aud)
        ? payload.aud.find((value) => this.config.appleClientIds.includes(value))
        : payload.aud;
      const email = typeof payload.email === "string" ? payload.email : null;
      const emailVerified =
        payload.email_verified === true || payload.email_verified === "true";
      const nonce = typeof payload.nonce === "string" ? payload.nonce : null;

      if (!subject || !email) {
        throw new AppError(
          401,
          "INVALID_APPLE_TOKEN",
          "The Apple token is missing required claims.",
        );
      }

      if (options.expectedNonce) {
        const expectedNonceHash = createHash("sha256")
          .update(options.expectedNonce)
          .digest("hex");
        if (nonce !== expectedNonceHash) {
          throw new AppError(
            401,
            "INVALID_APPLE_NONCE",
            "The Apple token nonce did not match the authorization request.",
          );
        }
      }

      return {
        audience,
        email,
        emailVerified,
        name: null,
        nonce,
        providerUserId: subject,
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError(
        401,
        "INVALID_APPLE_TOKEN",
        "Apple sign-in token verification failed.",
      );
    }
  }
}
