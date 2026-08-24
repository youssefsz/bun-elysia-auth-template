# API conventions

The API base path is `/api/v1`. JSON requests use `Content-Type: application/json`.

Authenticated user routes accept the HTTP-only session cookie or `Authorization: Bearer <session-token>`. Admin sessions use a separate cookie and token namespace. Browser mutations enforce an exact configured `Origin` or same-origin `Referer`.

Every response includes `X-Request-Id`. A caller may provide an identifier up to 128 characters; otherwise the server generates one. Privileged admin mutations require a non-empty `Idempotency-Key` header and a bounded human-readable reason.

Optional module paths exist only while their module flag is enabled. The generated [OpenAPI document](./openapi.yaml) represents the complete route surface with all modules enabled.
