import { createApp } from "./app";

const {
  accountDeletionCleanupWorker,
  analyticsWorker,
  app,
  config,
  database,
  logger,
  ready,
  revenueCatRepairWorker,
  revenueCatWebhookWorker,
} = createApp();

await ready;

app.listen({
  hostname: config.serverHost,
  maxRequestBodySize: config.maxRequestBodySizeBytes,
  port: config.port,
});

logger.info("server.started", {
  env: config.envName,
  host: app.server?.hostname ?? "0.0.0.0",
  port: app.server?.port ?? config.port,
});

let shuttingDown = false;
const shutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("server.stopping", { signal });
  const workerStops = [
    accountDeletionCleanupWorker.stop(),
    analyticsWorker?.stop(),
    revenueCatRepairWorker?.stop(),
    revenueCatWebhookWorker?.stop(),
  ];
  await app.stop();
  await Promise.all(workerStops);
  await database.sql?.end({ timeout: 5 });
  logger.info("server.stopped", { signal });
};

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
