import { test } from "node:test";
import assert from "node:assert/strict";
import { isCafeMotoDemoEnabled } from "../../lib/cafe-moto-demo-config";

const ORIGINAL_ENV = { ...process.env };

function setEnv(values: Record<string, string | undefined>) {
  for (const key of ["CAFE_MOTO_DEMO_ENABLED", "DEMO_AUTOLOGIN", "NODE_ENV"]) {
    const value = values[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

test.afterEach(() => {
  for (const key of ["CAFE_MOTO_DEMO_ENABLED", "DEMO_AUTOLOGIN", "NODE_ENV"]) {
    const value = ORIGINAL_ENV[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("Cafe Moto demo entry is disabled by default", () => {
  setEnv({ NODE_ENV: "production" });
  assert.equal(isCafeMotoDemoEnabled(), false);
});

test("local demo autologin works outside production only", () => {
  setEnv({ DEMO_AUTOLOGIN: "1", NODE_ENV: "development" });
  assert.equal(isCafeMotoDemoEnabled(), true);

  setEnv({ DEMO_AUTOLOGIN: "1", NODE_ENV: "production" });
  assert.equal(isCafeMotoDemoEnabled(), false);
});

test("dedicated public demo flag works in production", () => {
  setEnv({ CAFE_MOTO_DEMO_ENABLED: "1", NODE_ENV: "production" });
  assert.equal(isCafeMotoDemoEnabled(), true);
});
