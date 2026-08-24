import type { ExternalAuthProviderName } from "@/modules/auth/types";
import { AppError } from "@/core/http/app-error";

export interface ExternalAuthIdentity {
  audience?: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  nonce?: string | null;
  providerUserId: string;
}

export interface VerifyIdentityOptions {
  expectedNonce?: string;
}

export interface AuthIdentityVerifier {
  isEnabled(): boolean;
  provider: ExternalAuthProviderName;
  verify(credential: string, options?: VerifyIdentityOptions): Promise<ExternalAuthIdentity>;
}

export interface AvailableAuthProvider {
  enabled: boolean;
  provider: ExternalAuthProviderName;
}

export class AuthProviderRegistry {
  private readonly verifiers: Map<ExternalAuthProviderName, AuthIdentityVerifier>;

  constructor(verifiers: AuthIdentityVerifier[]) {
    this.verifiers = new Map(
      verifiers.map((verifier) => [verifier.provider, verifier]),
    );
  }

  listAvailableProviders(): AvailableAuthProvider[] {
    return [...this.verifiers.values()].map((verifier) => ({
      enabled: verifier.isEnabled(),
      provider: verifier.provider,
    }));
  }

  async verify(
    provider: ExternalAuthProviderName,
    credential: string,
    options?: VerifyIdentityOptions,
  ): Promise<ExternalAuthIdentity> {
    const verifier = this.verifiers.get(provider);

    if (!verifier) {
      throw new AppError(
        400,
        "UNSUPPORTED_AUTH_PROVIDER",
        `Authentication provider "${provider}" is not supported.`,
      );
    }

    return verifier.verify(credential, options);
  }
}
