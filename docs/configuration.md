# Configuration reference

This table is generated from `.env.example`. Comments in that file define units, accepted values, and conditional requirements.

| Variable | Contract |
| --- | --- |
| `NODE_ENV` | Default/example: `development` |
| `APP_NAME` | Default/example: `Mobile Backend Starter` |
| `SERVICE_NAME` | Default/example: `mobile-backend-starter` |
| `SERVER_HOST` | Default/example: `0.0.0.0` |
| `PORT` | Default/example: `3000` |
| `APP_PUBLIC_URL` | Default/example: `http://localhost:3000` |
| `FRONTEND_PUBLIC_URL` | Default/example: `http://localhost:5173` |
| `DATABASE_URL` | Default/example: `postgres://postgres:postgres@localhost:5432/mobile_backend_starter_dev` |
| `DATABASE_POOL_MAX` | Default/example: `5` |
| `DATABASE_POOL_IDLE_TIMEOUT_SECONDS` | Default/example: `20` |
| `SESSION_SECRET` | Default/example: `dev-session-secret-change-me-before-production` |
| `SESSION_ISSUER` | Default/example: `mobile-backend-starter` |
| `SESSION_COOKIE_NAME` | Default/example: `mobile_backend_starter_session` |
| `SESSION_COOKIE_SAME_SITE` | Default/example: `lax` |
| `SESSION_TTL_SECONDS` | Default/example: `604800` |
| `CORS_ORIGINS` | Default/example: `http://localhost:5173,http://localhost:3000` |
| `TRUST_PROXY_HEADERS` | Default/example: `false` |
| `MAX_REQUEST_BODY_SIZE_BYTES` | Default/example: `262144` |
| `PRIVACY_REFERENCE_HMAC_SECRET` | Default/example: `dev-privacy-secret-change-me-before-production` |
| `RESEND_API_KEY` | Required when its feature is enabled, or optional. |
| `RESEND_FROM_EMAIL` | Required when its feature is enabled, or optional. |
| `RESEND_FROM_NAME` | Default/example: `Mobile Backend Starter` |
| `EMAIL_VERIFICATION_FRONTEND_PATH` | Default/example: `/verify-email` |
| `PASSWORD_RESET_FRONTEND_PATH` | Default/example: `/reset-password` |
| `EMAIL_VERIFICATION_TTL_SECONDS` | Default/example: `86400` |
| `PASSWORD_RESET_TTL_SECONDS` | Default/example: `3600` |
| `AUTH_EMAIL_RESEND_COOLDOWN_SECONDS` | Default/example: `60` |
| `AUTH_EMAIL_MAX_PER_HOUR` | Default/example: `5` |
| `AUTH_EMAIL_MAX_PER_DAY` | Default/example: `10` |
| `EMAIL_VERIFICATION_SUBJECT` | Default/example: `Verify your email` |
| `PASSWORD_RESET_SUBJECT` | Default/example: `Reset your password` |
| `APP_EMAIL_ACCENT_COLOR` | Default/example: `#2563eb` |
| `APP_EMAIL_SUPPORT_COPY` | Default/example: `Contact the support team if you did not request this email.` |
| `GOOGLE_CLIENT_IDS` | Required when its feature is enabled, or optional. |
| `APPLE_CLIENT_IDS` | Required when its feature is enabled, or optional. |
| `APPLE_TEAM_ID` | Required when its feature is enabled, or optional. |
| `APPLE_KEY_ID` | Required when its feature is enabled, or optional. |
| `APPLE_PRIVATE_KEY_BASE64` | Required when its feature is enabled, or optional. |
| `APPLE_TOKEN_ENCRYPTION_KEY_BASE64` | Required when its feature is enabled, or optional. |
| `ADMIN_ENABLED` | Default/example: `false` |
| `REVENUECAT_ENABLED` | Default/example: `false` |
| `TELEMETRY_ENABLED` | Default/example: `false` |
| `ANALYTICS_ENABLED` | Default/example: `false` |
| `RATE_LIMIT_AUTH_PER_MINUTE` | Default/example: `10` |
| `RATE_LIMIT_AUTH_EMAIL_PER_MINUTE` | Default/example: `5` |
| `RATE_LIMIT_ACCOUNT_PER_MINUTE` | Default/example: `60` |
| `RATE_LIMIT_ADMIN_PER_MINUTE` | Default/example: `120` |
| `RATE_LIMIT_TELEMETRY_PER_MINUTE` | Default/example: `60` |
| `RATE_LIMIT_WEBHOOK_PER_MINUTE` | Default/example: `300` |
| `ADMIN_BOOTSTRAP_USERNAME` | Required when its feature is enabled, or optional. |
| `ADMIN_BOOTSTRAP_PASSWORD` | Required when its feature is enabled, or optional. |
| `ADMIN_SESSION_COOKIE_NAME` | Default/example: `mobile_backend_starter_admin_session` |
| `ADMIN_SESSION_IDLE_TTL_SECONDS` | Default/example: `1800` |
| `ADMIN_SESSION_ABSOLUTE_TTL_SECONDS` | Default/example: `28800` |
| `REVENUECAT_API_BASE_URL` | Default/example: `https://api.revenuecat.com/v2` |
| `REVENUECAT_REST_V2_KEY` | Required when its feature is enabled, or optional. |
| `REVENUECAT_PROJECT_ID` | Required when its feature is enabled, or optional. |
| `REVENUECAT_PRIMARY_APP_ID` | Required when its feature is enabled, or optional. |
| `REVENUECAT_ALLOWED_APP_IDS` | Required when its feature is enabled, or optional. |
| `REVENUECAT_ENTITLEMENT_LOOKUP_KEY` | Required when its feature is enabled, or optional. |
| `REVENUECAT_ALLOWED_PRODUCT_IDS` | Required when its feature is enabled, or optional. |
| `REVENUECAT_MONTHLY_PRODUCT_IDS` | Required when its feature is enabled, or optional. |
| `REVENUECAT_ANNUAL_PRODUCT_IDS` | Required when its feature is enabled, or optional. |
| `REVENUECAT_MONTHLY_LIST_PRICE_USD` | Required when its feature is enabled, or optional. |
| `REVENUECAT_ANNUAL_LIST_PRICE_USD` | Required when its feature is enabled, or optional. |
| `REVENUECAT_EXPECTED_ENVIRONMENT` | Default/example: `SANDBOX` |
| `REVENUECAT_REQUEST_TIMEOUT_MS` | Default/example: `5000` |
| `REVENUECAT_REQUEST_MAX_ATTEMPTS` | Default/example: `3` |
| `REVENUECAT_ENTITLEMENT_MAX_AGE_SECONDS` | Default/example: `86400` |
| `REVENUECAT_WEBHOOK_AUTHORIZATION` | Required when its feature is enabled, or optional. |
| `REVENUECAT_WEBHOOK_HMAC_SECRET` | Required when its feature is enabled, or optional. |
| `REVENUECAT_WEBHOOK_MAX_BODY_BYTES` | Default/example: `262144` |
| `REVENUECAT_WEBHOOK_REPLAY_WINDOW_SECONDS` | Default/example: `300` |
| `REVENUECAT_WEBHOOK_PROCESSING_TIMEOUT_SECONDS` | Default/example: `30` |
| `REVENUECAT_WEBHOOK_MAX_ATTEMPTS` | Default/example: `8` |
| `REVENUECAT_REPAIR_INTERVAL_SECONDS` | Default/example: `3600` |
| `REVENUECAT_REPAIR_BATCH_SIZE` | Default/example: `100` |
| `TELEMETRY_MAX_BATCH_EVENTS` | Default/example: `100` |
| `TELEMETRY_MAX_BATCH_BYTES` | Default/example: `262144` |
| `TELEMETRY_EVENT_MAX_AGE_SECONDS` | Default/example: `604800` |
| `ANALYTICS_LEASE_SECONDS` | Default/example: `60` |
| `ANALYTICS_REFRESH_INTERVAL_SECONDS` | Default/example: `300` |
| `ANALYTICS_CORRECTION_WINDOW_DAYS` | Default/example: `7` |
| `COMPOSE_PROJECT_NAME` | Default/example: `mobile-backend-starter` |
| `PUBLIC_API_HOSTNAME` | Default/example: `api.example.invalid` |
