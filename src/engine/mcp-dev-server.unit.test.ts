/* eslint-disable sonarjs/no-hardcoded-ip -- loopback refusal is tested against the non-loopback addresses a LAN, link-local or IPv4-mapped peer carries */
import { describe, expect, it } from "vitest";
import { isAllowedMcpRequest } from "./mcp-dev-server.js";

function probe(
  host: string | undefined,
  remoteAddress: string | undefined,
  origin?: string,
) {
  const headers: Record<string, string> = {};
  if (host !== undefined) headers.host = host;
  if (origin !== undefined) headers.origin = origin;
  return { headers, socket: { remoteAddress } };
}

describe("isAllowedMcpRequest", () => {
  it.each([
    ["localhost:5175", "127.0.0.1"],
    ["127.0.0.1:5175", "127.0.0.1"],
    ["127.0.0.2:5175", "127.0.0.1"],
    ["[::1]:5175", "::1"],
    ["LOCALHOST", "::ffff:127.0.0.1"],
  ])(
    "allows a loopback Host %s from remote address %s",
    (host, remoteAddress) => {
      expect(isAllowedMcpRequest(probe(host, remoteAddress))).toBe(true);
    },
  );

  it.each(["http://localhost:5175", "https://evil.example", "null"])(
    "refuses an Origin header %s even when socket and Host are loopback",
    (origin) => {
      expect(
        isAllowedMcpRequest(probe("localhost:5175", "127.0.0.1", origin)),
      ).toBe(false);
    },
  );

  it.each([
    ["a non-loopback hostname", "evil.example"],
    ["a loopback-prefixed hostname", "localhost.evil.example"],
    ["a non-loopback IPv4 address", "192.168.1.5"],
    ["a malformed port", "localhost:notaport"],
    ["a missing Host header", undefined],
  ])("refuses %s", (_label, host) => {
    expect(isAllowedMcpRequest(probe(host, "127.0.0.1"))).toBe(false);
  });

  it.each([
    ["a non-loopback IPv4 address", "10.0.0.5"],
    ["a non-loopback IPv6 address", "fe80::1"],
    ["a mapped non-loopback IPv4 address", "::ffff:192.168.1.2"],
    ["a missing remote address", undefined],
  ])("refuses %s", (_label, remoteAddress) => {
    expect(isAllowedMcpRequest(probe("localhost:5175", remoteAddress))).toBe(
      false,
    );
  });
});
