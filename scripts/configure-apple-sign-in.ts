const argumentIndex = Bun.argv.indexOf("--client-id");
const clientId = argumentIndex >= 0 ? Bun.argv[argumentIndex + 1] : Bun.env.APPLE_CLIENT_ID_TEMP;
if (!clientId?.trim()) {
  throw new Error("Pass --client-id <Apple App ID or Services ID>, or set the temporary APPLE_CLIENT_ID_TEMP variable.");
}
if (!/^[A-Za-z0-9.-]+$/.test(clientId)) throw new Error("The Apple client ID contains invalid characters.");

console.log(`Add ${clientId} to APPLE_CLIENT_IDS. Configure the same value in Apple Developer, then provide the all-or-none APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY_BASE64, and APPLE_TOKEN_ENCRYPTION_KEY_BASE64 group for authorization-code exchange and revocation.`);
