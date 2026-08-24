export type AnalyticsGroup = "users" | "activity" | "authentication" | "onboarding" | "subscriptions" | "operations" | "retention";
export type AnalyticsAvailability = "available" | "awaiting_coverage" | "unavailable";

export interface AnalyticsReadout {
  data?: Array<{ date: string; metrics: Record<string, number | null> }>;
  reason?: string;
  state: AnalyticsAvailability;
}
