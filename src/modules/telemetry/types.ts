export const telemetryEventNames = [
  "app_opened",
  "onboarding_started",
  "onboarding_step_viewed",
  "onboarding_step_completed",
  "onboarding_completed",
  "paywall_viewed",
  "paywall_dismissed",
] as const;

export type TelemetryEventName = (typeof telemetryEventNames)[number];
export const paywallContexts = ["onboarding", "settings", "feature_gate", "other"] as const;

export interface TelemetryEventInput {
  context: string | null;
  eventId: string;
  eventName: TelemetryEventName;
  installationId: string;
  occurredAt: Date;
  properties: Record<string, string | number | boolean | null>;
  userId: string | null;
}
