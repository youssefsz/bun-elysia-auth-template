import type { AuthProviderRepository } from "@/modules/auth/types";
import type { User, UserRepository } from "@/modules/account/types";
import type { AccountDeletionCoordinator, AccountExportComposer } from "@/modules/privacy/types";
import { AppError } from "@/core/http/app-error";

interface AccountServiceDependencies {
  authProviderRepository: AuthProviderRepository;
  deletionCoordinator: AccountDeletionCoordinator;
  exportRegistry: AccountExportComposer;
  userRepository: UserRepository;
}

const mapAccount = (user: User) => ({
  accountStatus: user.accountStatus,
  blockedUntil: user.blockedUntil,
  createdAt: user.createdAt,
  email: user.email,
  emailVerified: user.emailVerified,
  id: user.id,
  name: user.name,
  updatedAt: user.updatedAt,
});

export class AccountService {
  constructor(private readonly deps: AccountServiceDependencies) {}

  async getAccount(userId: string) {
    return mapAccount(await this.getUserOrThrow(userId));
  }

  async updateAccount(userId: string, input: { expectedUpdatedAt: string; name: string }) {
    const expectedUpdatedAt = new Date(input.expectedUpdatedAt);
    const user = await this.deps.userRepository.update(userId, {
      expectedUpdatedAt,
      name: input.name.trim(),
    });
    if (!user) {
      const exists = await this.deps.userRepository.findById(userId);
      if (exists) throw new AppError(409, "ACCOUNT_UPDATE_CONFLICT", "The account changed after it was read.");
      throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    }
    return mapAccount(user);
  }

  async exportAccount(userId: string) {
    const user = await this.getUserOrThrow(userId);
    const providers = await this.deps.authProviderRepository.listByUserId(userId);
    return {
      account: mapAccount(user),
      exportedAt: new Date().toISOString(),
      linkedProviders: providers.map((provider) => ({ connectedAt: provider.createdAt, provider: provider.provider })),
      modules: await this.deps.exportRegistry.sections(userId),
      schemaVersion: 1,
      sessions: { storage: "stateless", tokenDataIncluded: false },
    };
  }

  deleteAccount(userId: string, confirmEmail: string) {
    return this.deps.deletionCoordinator.delete(userId, confirmEmail);
  }

  private async getUserOrThrow(userId: string): Promise<User> {
    const user = await this.deps.userRepository.findById(userId);
    if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    return user;
  }
}
