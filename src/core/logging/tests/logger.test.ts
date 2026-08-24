import { describe, expect, test } from "bun:test";
import { redactLogContext } from "../logger";

describe("structured log redaction", () => {
  test("recursively removes credentials, identifiers, emails, and sensitive URLs", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(redactLogContext({
      authorization: "Bearer secret-placeholder",
      nested: { email: "person@example.invalid", providerUserId: "provider-subject-placeholder", url: "https://api.example.invalid/action?token=secret" },
      safe: "visible",
      cycle,
    })).toEqual({ authorization: "[REDACTED]", nested: { email: "[REDACTED]", providerUserId: "[REDACTED]", url: "[REDACTED]" }, safe: "visible", cycle: { self: "[CIRCULAR]" } });
  });
});
