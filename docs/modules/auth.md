# Authentication module

The public auth wire contract supports local email/password, verification, password reset, Google, Apple, session restoration, provider overview, logout, and logout-all. Cookie and bearer sessions share the same signed token format.

Google and Apple audiences must match exact configured client IDs. Apple server credentials form an all-or-none group. When present, Apple sign-in also requires a raw nonce and authorization code, validates the exchanged token's subject and audience, encrypts refresh tokens with versioned AES-256-GCM ciphertext, and replaces stored refresh tokens on later sign-ins.

Account deletion queues the encrypted Apple refresh credential before removing provider links. Local deletion commits independently of Apple's availability; a durable cleanup worker decrypts and revokes the token with capped retries.
