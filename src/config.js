// Validates required environment configuration at startup. Fails fast with
// a clear error instead of silently running authentication with a missing
// or insecure secret.

const MIN_JWT_SECRET_LENGTH = 16;

// Common placeholder/weak values people accidentally leave in place or
// paste from examples (including our own .env.example placeholder).
const INSECURE_JWT_SECRETS = new Set([
  'secret',
  'changeme',
  'change-this-to-a-long-random-string',
  'your-secret-key',
  'password',
  '12345678',
  'jwt-secret',
  'test',
]);

function validateConfig(env = process.env) {
  const errors = [];
  const secret = env.JWT_SECRET;

  if (!secret || !secret.trim()) {
    errors.push('JWT_SECRET is missing or empty. Set it in your .env file.');
  } else if (secret.trim().length < MIN_JWT_SECRET_LENGTH) {
    errors.push(
      `JWT_SECRET is too short (${secret.trim().length} chars). Use at least ${MIN_JWT_SECRET_LENGTH} random characters.`
    );
  } else if (INSECURE_JWT_SECRETS.has(secret.trim().toLowerCase())) {
    errors.push('JWT_SECRET is a known placeholder/weak value. Replace it with a real random secret.');
  }

  if (errors.length > 0) {
    const message = ['Refusing to start: invalid configuration.', ...errors.map((e) => ` - ${e}`)].join('\n');
    throw new Error(message);
  }
}

module.exports = { validateConfig };
