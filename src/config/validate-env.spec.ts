import { validateEnv } from "./validate-env.js";

const goodEnv = {
  MONGODB_URI: "mongodb://127.0.0.1:27017/example",
  ACCESS_TOKEN_SECRET: "a".repeat(32),
  REFRESH_TOKEN_SECRET: "b".repeat(32),
  ACCESS_TOKEN_LIFETIME: "15m",
  REFRESH_TOKEN_LIFETIME: "14d",
};

it("accepts good settings", () => {
  expect(validateEnv(goodEnv)).toEqual(goodEnv);
});

it.each([
  ["a missing setting", { MONGODB_URI: "" }, "MONGODB_URI is missing"],
  ["a short secret", { ACCESS_TOKEN_SECRET: "short" }, "at least 32"],
  ["equal secrets", { REFRESH_TOKEN_SECRET: "a".repeat(32) }, "be different"],
  ["no unit", { ACCESS_TOKEN_LIFETIME: "900" }, "number and a unit"],
])("rejects %s", (_name, change, message) => {
  expect(() => validateEnv({ ...goodEnv, ...change })).toThrow(message);
});

it("never prints a secret", () => {
  const env = { ...goodEnv, ACCESS_TOKEN_SECRET: "my-short-secret" };
  expect(() => validateEnv(env)).not.toThrow(/my-short-secret/);
});
