import { describe, expect, test } from "bun:test";
import { createTestConfig } from "@/test/config";
import { InMemoryTelemetryRepository } from "../repository";
import type { TelemetryRepository } from "../repository";
import { TelemetryService } from "../service";
import type { TelemetryEventInput } from "../types";

describe("TelemetryService", () => {
  test("partially accepts strict events, deduplicates IDs, and rejects personal data", async () => {
    const service = new TelemetryService(new InMemoryTelemetryRepository(), createTestConfig({ telemetryEnabled: true }));
    const installationId = crypto.randomUUID();
    const valid = { id: crypto.randomUUID(), name: "app_opened", occurredAt: new Date().toISOString(), properties: {} };
    const privateData = { id: crypto.randomUUID(), name: "app_opened", occurredAt: new Date().toISOString(), properties: { email: "person@example.invalid" } };
    const first = await service.ingest({ installationId, events: [valid, privateData] }, null);
    expect(first).toEqual({ accepted: 1, duplicates: 0, received: 2, rejected: [{ code: "invalid_event", index: 1 }] });
    const duplicate = await service.ingest({ installationId, events: [valid] }, "user-placeholder");
    expect(duplicate.duplicates).toBe(1);
  });

  test("rejects old and future events with indexed safe codes", async () => {
    const service = new TelemetryService(new InMemoryTelemetryRepository(), createTestConfig({ telemetryEnabled: true, telemetryEventMaxAgeSeconds: 60 }));
    const event = (occurredAt: string) => ({ id: crypto.randomUUID(), name: "app_opened", occurredAt, properties: {} });
    const result = await service.ingest({ installationId: crypto.randomUUID(), events: [event(new Date(Date.now() - 61_000).toISOString()), event(new Date(Date.now() + 301_000).toISOString())] }, null);
    expect(result.rejected).toEqual([{ code: "event_too_old", index: 0 }, { code: "event_in_future", index: 1 }]);
  });

  test("links earlier anonymous installation events after authentication", async () => {
    const events = new Map<string, TelemetryEventInput>();
    const repository: TelemetryRepository = {
      async insert(event) { if (events.has(event.eventId)) return false; events.set(event.eventId, event); return true; },
      async linkInstallation(installationId, userId) {
        for (const [id, event] of events) if (event.installationId === installationId) events.set(id, { ...event, userId });
      },
    };
    const service = new TelemetryService(repository, createTestConfig({ telemetryEnabled: true }));
    const installationId = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    await service.ingest({ installationId, events: [{ id: eventId, name: "app_opened", occurredAt: new Date().toISOString(), properties: {} }] }, null);
    expect(events.get(eventId)?.userId).toBeNull();
    await service.ingest({ installationId, events: [] }, "linked-user-placeholder");
    expect(events.get(eventId)?.userId).toBe("linked-user-placeholder");
  });
});
