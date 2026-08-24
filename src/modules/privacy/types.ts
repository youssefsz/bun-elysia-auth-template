export interface AccountExportComposer {
  sections(userId: string): Promise<Record<string, unknown>>;
}

export interface AccountDeletionCoordinator {
  delete(userId: string, confirmEmail: string): Promise<{
    accountReference: string;
    cleanupQueued: number;
    success: true;
  }>;
}

export interface ExportContributor {
  contribute(userId: string): Promise<unknown>;
  key: string;
  version: number;
}
