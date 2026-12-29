import { describe, expect, it } from "vitest";
import {
  handshakeText,
  readWebSocketToken,
  statusLine,
  type UpgradeProbe,
} from "./ws-upgrade.js";

describe("readWebSocketToken", () => {
  it("reads the token vite embeds in the client it serves", () => {
    const source =
      'const socketHost = "localhost:5191";\nconst wsToken = "Cvr-Dj7mN7c2";\n';

    expect(readWebSocketToken(source)).toBe("Cvr-Dj7mN7c2");
  });

  it("refuses a module without a token, naming the shape it expected", () => {
    expect(() => readWebSocketToken("export const client = {};\n")).toThrow(
      'carries no wsToken; expected `const wsToken = "<base64url>"`, got "export const client = {};\\n"',
    );
  });
});

describe("handshakeText", () => {
  const loopback: UpgradeProbe = { host: "localhost:5191" };

  it("opens a GET on the HMR path with the headers a browser sends", () => {
    const lines = handshakeText(loopback).split("\r\n");

    expect(lines[0]).toBe("GET / HTTP/1.1");
    expect(lines).toEqual(
      expect.arrayContaining([
        "Host: localhost:5191",
        "Upgrade: websocket",
        "Connection: Upgrade",
        "Sec-WebSocket-Version: 13",
        "Sec-WebSocket-Protocol: vite-hmr",
      ]),
    );
    expect(handshakeText(loopback).endsWith("\r\n\r\n")).toBe(true);
  });

  it("keeps the header names and their order, whatever the key is", () => {
    const headers = handshakeText(loopback).split("\r\n").slice(1, -2);

    expect(headers.map((line) => line.split(":")[0])).toEqual([
      "Host",
      "Upgrade",
      "Connection",
      "Sec-WebSocket-Key",
      "Sec-WebSocket-Version",
      "Sec-WebSocket-Protocol",
    ]);
  });

  it("sends a fresh 16-byte nonce as Sec-WebSocket-Key", () => {
    const first = handshakeText(loopback);
    const second = handshakeText(loopback);

    expect(first).toMatch(/^Sec-WebSocket-Key: [A-Za-z0-9+/]{22}==$/m);
    expect(second).not.toBe(first);
  });

  it("carries the token as the only query parameter", () => {
    const lines = handshakeText({ ...loopback, token: "abc123" }).split("\r\n");

    expect(lines[0]).toBe("GET /?token=abc123 HTTP/1.1");
  });

  it("sends an Origin only when the probe names one", () => {
    const withOrigin = handshakeText({
      ...loopback,
      origin: "http://evil.example",
    });
    const without = handshakeText(loopback);

    expect(withOrigin).toContain("\r\nOrigin: http://evil.example\r\n");
    expect(without).not.toContain("Origin:");
  });
});

describe("statusLine", () => {
  it("reads the first line of a handshake response", () => {
    const response =
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n\r\n";

    expect(statusLine(response)).toBe("HTTP/1.1 101 Switching Protocols");
  });
});
