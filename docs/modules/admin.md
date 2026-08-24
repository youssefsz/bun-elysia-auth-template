# Admin module

Administrator identities and sessions are separate from application users. Built-in roles are immutable; custom roles use only the fixed permission catalog. Password, status, and role changes invalidate existing sessions.

Every privileged mutation requires a reason and `Idempotency-Key`. Its state change, sanitized audit event, and idempotency record commit in one PostgreSQL transaction. Disabling or demoting the last active Super Admin is rejected under an advisory transaction lock.

Bootstrap runs only when both bootstrap values exist and no administrator exists. The initial account must replace its password before using permissioned routes. After replacement, remove both bootstrap variables.
