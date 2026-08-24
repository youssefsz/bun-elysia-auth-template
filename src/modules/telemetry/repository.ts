import { eq } from "drizzle-orm";
import type { AppDatabase } from "@/core/database/client";
import { telemetryEventsTable, telemetryInstallationLinksTable } from "@/db/schema";
import type { TelemetryEventInput } from "./types";

export interface TelemetryRepository {
  insert(event: TelemetryEventInput): Promise<boolean>;
  linkInstallation(installationId: string, userId: string): Promise<void>;
}

export class DrizzleTelemetryRepository implements TelemetryRepository {
  constructor(private readonly db: AppDatabase) {}
  async insert(event: TelemetryEventInput) {
    const rows = await this.db.insert(telemetryEventsTable).values({
      context: event.context,
      eventId: event.eventId,
      eventName: event.eventName,
      installationId: event.installationId,
      occurredAt: event.occurredAt,
      properties: event.properties,
      userId: event.userId,
    }).onConflictDoNothing().returning({ eventId: telemetryEventsTable.eventId });
    return rows.length > 0;
  }
  async linkInstallation(installationId: string, userId: string) {
    await this.db.insert(telemetryInstallationLinksTable).values({ installationId, userId }).onConflictDoNothing();
    await this.db.update(telemetryEventsTable).set({ userId }).where(eq(telemetryEventsTable.installationId, installationId));
  }
}

export class InMemoryTelemetryRepository implements TelemetryRepository {
  private readonly events = new Map<string, TelemetryEventInput>();
  async insert(event: TelemetryEventInput) { if (this.events.has(event.eventId)) return false; this.events.set(event.eventId, event); return true; }
  async linkInstallation(installationId: string, userId: string) { for (const [id, event] of this.events) if (event.installationId === installationId) this.events.set(id, { ...event, userId }); }
}
