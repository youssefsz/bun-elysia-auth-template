export interface Logger {
  error(event: string, context: Record<string, unknown>): void;
  info(event: string, context: Record<string, unknown>): void;
  warn(event: string, context: Record<string, unknown>): void;
}

const REDACTED = "[REDACTED]";
const sensitiveKey = /(^|_)(authorization|cookie|credential|email|password|provider[_-]?(subject|user[_-]?id)|refresh[_-]?token|secret|session|signed[_-]?url|token|webhook)(_|$)/i;
const emailValue = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const bearerValue = /\bBearer\s+[A-Za-z0-9._~+/=-]+/i;
const jwtValue = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/;

const normalizeKey = (key: string) =>
  key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replaceAll("-", "_").toLowerCase();

const redactString = (value: string) => {
  if (emailValue.test(value) || bearerValue.test(value) || jwtValue.test(value)) return REDACTED;
  try {
    const url = new URL(value);
    if (url.search || /signed|private|download/i.test(url.pathname)) return REDACTED;
  } catch {
    // Plain strings remain visible unless another rule matches.
  }
  return value;
};

const redactValue = (value: unknown, key?: string, seen = new WeakSet<object>()): unknown => {
  if (key && sensitiveKey.test(normalizeKey(key))) return REDACTED;
  if (value instanceof Error) return { message: redactString(value.message), name: value.name };
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, undefined, seen));
  if (value && typeof value === "object") {
    if (seen.has(value)) return "[CIRCULAR]";
    seen.add(value);
    return Object.fromEntries(
      Object.entries(value).map(([nestedKey, nestedValue]) => [
        nestedKey,
        redactValue(nestedValue, nestedKey, seen),
      ]),
    );
  }
  return value;
};

export const redactLogContext = (context: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(context).map(([key, value]) => [key, redactValue(value, key)]),
  );

const writeLog = (
  level: "ERROR" | "INFO" | "WARN",
  env: string,
  event: string,
  context: Record<string, unknown>,
) => {
  const entry = {
    context: redactLogContext(context),
    env,
    event,
    level,
    timestamp: new Date().toISOString(),
  };
  console.log(JSON.stringify(entry));
};

export const createLogger = (env: string): Logger => ({
  error: (event, context) => writeLog("ERROR", env, event, context),
  info: (event, context) => writeLog("INFO", env, event, context),
  warn: (event, context) => writeLog("WARN", env, event, context),
});
