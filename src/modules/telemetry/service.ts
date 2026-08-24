import type { AppConfig } from "@/config/env";
import type { TelemetryRepository } from "./repository";
import { telemetryBatchSchema, telemetryEventSchema } from "./schemas";
import type { TelemetryEventInput } from "./types";

export class TelemetryService {
  constructor(private readonly repository: TelemetryRepository, private readonly config: AppConfig) {}

  async ingest(body: unknown, userId: string | null) {
    const batch = telemetryBatchSchema.safeParse(body);
    if (!batch.success) return { accepted: 0, duplicates: 0, received: 0, rejected: [{ code: "invalid_batch", index: -1 }] };
    if (batch.data.events.length > this.config.telemetryMaxBatchEvents) {
      return { accepted: 0, duplicates: 0, received: batch.data.events.length, rejected: [{ code: "batch_too_large", index: -1 }] };
    }
    if (userId) await this.repository.linkInstallation(batch.data.installationId, userId);
    let accepted = 0;
    let duplicates = 0;
    const rejected: Array<{ code: string; index: number }> = [];
    const now = Date.now();
    for (const [index, candidate] of batch.data.events.entries()) {
      const parsed = telemetryEventSchema.safeParse(candidate);
      if (!parsed.success) { rejected.push({ code: "invalid_event", index }); continue; }
      const occurredAt = new Date(parsed.data.occurredAt);
      if (occurredAt.getTime() < now - this.config.telemetryEventMaxAgeSeconds * 1_000) { rejected.push({ code: "event_too_old", index }); continue; }
      if (occurredAt.getTime() > now + 5 * 60_000) { rejected.push({ code: "event_in_future", index }); continue; }
      const properties = parsed.data.properties ?? {};
      const context = "context" in properties && typeof properties.context === "string" ? properties.context : null;
      const event: TelemetryEventInput = {
        context,
        eventId: parsed.data.id,
        eventName: parsed.data.name,
        installationId: batch.data.installationId,
        occurredAt,
        properties,
        userId,
      };
      if (await this.repository.insert(event)) accepted += 1; else duplicates += 1;
    }
    return { accepted, duplicates, received: batch.data.events.length, rejected };
  }
}
