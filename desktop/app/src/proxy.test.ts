import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { proxy } from "./proxy";

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

function call(headers: Record<string, string>) {
  process.env.MOSAIC_DESKTOP = "1";
  process.env.MOSAIC_LOCAL_ACCESS_TOKEN = "a".repeat(64);
  process.env.PORT = "53060";
  return proxy(new NextRequest("http://127.0.0.1:53060/api/my-day", { headers }));
}
const ok = { host: "127.0.0.1:53060", "x-mosaic-local-token": "a".repeat(64) };

describe("local API proxy", () => {
  it("lets the Mosaic window through", () => {
    expect(call(ok).status).toBe(200);
    expect(call({ ...ok, origin: "http://127.0.0.1:53060" }).status).toBe(200);
  });

  it("refuses other programs, other web pages and rebinding tricks", () => {
    expect(call({ host: "127.0.0.1:53060" }).status).toBe(401);
    expect(call({ ...ok, "x-mosaic-local-token": "b".repeat(64) }).status).toBe(401);
    expect(call({ ...ok, origin: "https://evil.example" }).status).toBe(403);
    expect(call({ ...ok, host: "evil.example:53060" }).status).toBe(403);
    expect(call({ ...ok, host: "127.0.0.1:9999" }).status).toBe(403);
  });

  it("does nothing outside the desktop app", () => {
    process.env.MOSAIC_DESKTOP = "";
    expect(proxy(new NextRequest("http://example.com/api/my-day")).status).toBe(200);
  });
});
