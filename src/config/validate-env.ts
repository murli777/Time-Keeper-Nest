const REQUIRED_SETTINGS = [
  "MONGODB_URI",
  "ACCESS_TOKEN_SECRET",
  "REFRESH_TOKEN_SECRET",
  "ACCESS_TOKEN_LIFETIME",
  "REFRESH_TOKEN_LIFETIME",
];
const SECRETS = ["ACCESS_TOKEN_SECRET", "REFRESH_TOKEN_SECRET"];
const LIFETIMES = ["ACCESS_TOKEN_LIFETIME", "REFRESH_TOKEN_LIFETIME"];

const MIN_SECRET_LENGTH = 32;
// A whole number followed by a unit: s(econds), m(inutes), h(ours) or d(ays).
const LIFETIME_FORMAT = /^[1-9]\d*[smhd]$/;

// Runs once at startup. If a setting is wrong, the app stops with a clear message.
// The messages name the setting but never print its value, because it may be secret.
export function validateEnv(env: Record<string, unknown>) {
  const problems: string[] = [];

  for (const name of REQUIRED_SETTINGS) {
    if (!env[name]) problems.push(`${name} is missing.`);
  }

  for (const name of SECRETS) {
    const value = env[name];
    if (value && String(value).length < MIN_SECRET_LENGTH)
      problems.push(
        `${name} must be at least ${MIN_SECRET_LENGTH} characters long.`,
      );
  }

  if (
    env.ACCESS_TOKEN_SECRET &&
    env.ACCESS_TOKEN_SECRET === env.REFRESH_TOKEN_SECRET
  )
    problems.push(
      "ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET must be different.",
    );

  for (const name of LIFETIMES) {
    const value = env[name];
    if (value && !LIFETIME_FORMAT.test(String(value)))
      problems.push(`${name} needs a number and a unit, such as 15m or 14d.`);
  }

  if (problems.length > 0)
    throw new Error(`Check your .env file:\n- ${problems.join("\n- ")}`);

  return env;
}
