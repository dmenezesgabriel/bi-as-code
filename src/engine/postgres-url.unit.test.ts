import { describe, expect, it } from "vitest";
import { isPostgresUrl, redactUrlUserinfo } from "./postgres-url.js";

describe("isPostgresUrl", () => {
  it("accepts absolute postgres and postgresql urls with host and database", () => {
    expect(isPostgresUrl("postgres://postgres:biac@127.0.0.1:5432/w")).toBe(
      true,
    );
    expect(isPostgresUrl("postgresql://db.example.com/sales")).toBe(true);
  });

  it("rejects urls without a host, a database path or the postgres scheme", () => {
    expect(isPostgresUrl("postgres:///w")).toBe(false);
    expect(isPostgresUrl("postgres://host")).toBe(false);
    expect(isPostgresUrl("postgres://host/")).toBe(false);
    expect(isPostgresUrl("https://host/w")).toBe(false);
    expect(isPostgresUrl("not a url")).toBe(false);
  });
});

describe("redactUrlUserinfo", () => {
  it("replaces user info with a marker for any url scheme in text", () => {
    expect(redactUrlUserinfo("postgres://user:pass@host:5432/db")).toBe(
      "postgres://<redacted>@host:5432/db",
    );
    expect(redactUrlUserinfo("postgresql://analyst@host/db")).toBe(
      "postgresql://<redacted>@host/db",
    );
    expect(redactUrlUserinfo("https://user:pass@host/db")).toBe(
      "https://<redacted>@host/db",
    );
  });

  it("redacts every url user info in displayed text", () => {
    expect(
      redactUrlUserinfo(
        "postgres://a:b@first.example/w and postgresql://c:d@second.example/w",
      ),
    ).toBe(
      "postgres://<redacted>@first.example/w and postgresql://<redacted>@second.example/w",
    );
  });

  it("leaves text without url user info unchanged", () => {
    expect(redactUrlUserinfo("postgres://host/db")).toBe("postgres://host/db");
    expect(redactUrlUserinfo("postgres://host/db?email=a@b")).toBe(
      "postgres://host/db?email=a@b",
    );
    expect(redactUrlUserinfo("not a url")).toBe("not a url");
  });
});
