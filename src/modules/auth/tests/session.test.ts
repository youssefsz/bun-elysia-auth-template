import { describe, expect, it } from "bun:test";
import { SessionService } from "../session";

const userId = "019535d9-3df7-79fb-b466-fa907fa17f9e";

describe("SessionService", () => {
  it("signs and verifies session tokens", async () => {
    const service = new SessionService({
      sessionIssuer: "mobile-backend-starter-test",
      sessionSecret: "super-secret",
      sessionTtlSeconds: 3600,
    });

    const token = await service.sign({
      accountStatus: "active",
      blockedUntil: null,
      createdAt: new Date(),
      email: "user@example.invalid",
      emailVerified: true,
      id: userId,
      name: "User",
      sessionVersion: 1,
      updatedAt: new Date(),
    });
    const payload = await service.verify(token);

    expect(payload.email).toBe("user@example.invalid");
    expect(payload.userId).toBe(userId);
    expect(payload.sessionVersion).toBe(1);
    expect(payload.issuedAt).toBeInstanceOf(Date);
    expect(payload.expiresAt).toBeInstanceOf(Date);
  });
});
