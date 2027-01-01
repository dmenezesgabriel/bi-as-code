import { randomBytes } from "node:crypto";
import { connect } from "node:net";

/**
 * One WebSocket handshake aimed at vite's HMR channel, in the shape a client
 * sends it: the headers a browser adds, plus an optional `Origin` and the
 * `?token=` a served client carries.
 */
export interface UpgradeProbe {
  /** `Host` header; a browser sends the origin it loaded the page from. */
  host: string;
  /** `Origin` header; absent from a non-browser client's handshake. */
  origin?: string;
  /** The `?token=` value the server embeds in the client it serves. */
  token?: string;
}

/**
 * The per-process token vite embeds in the `@vite/client` module it serves
 * (`const wsToken = "<base64url>";`). Every HMR handshake that carries an
 * `Origin` must present it as `?token=`.
 *
 * @example
 * readWebSocketToken('const wsToken = "Cvr-Dj7mN7c2";'); // "Cvr-Dj7mN7c2"
 */
export function readWebSocketToken(clientSource: string): string {
  const match = /const wsToken = "([^"]+)"/.exec(clientSource);
  if (match === null) {
    throw new Error(
      // Test failure message text only, never inserted into the DOM.
      // nosemgrep: javascript.lang.security.html-in-template-string
      `@vite/client carries no wsToken; expected \`const wsToken = "<base64url>"\`, got ${JSON.stringify(clientSource.slice(0, 120))}`,
    );
  }
  return match[1]!;
}

/**
 * A fresh 16-byte nonce, base64-encoded, as RFC 6455 §4.1 requires of a
 * client's `Sec-WebSocket-Key`. Generated per handshake rather than a fixed
 * literal: a committed nonce is indistinguishable from a leaked credential to
 * a secret scanner, and a real client never reuses one.
 *
 * @example
 * webSocketKey().length; // 24 — 16 random bytes, base64-encoded
 */
function webSocketKey(): string {
  return randomBytes(16).toString("base64");
}

/**
 * The raw HTTP text of `probe`'s handshake: `GET` with the token as its only
 * query parameter, then the headers in a fixed order. `Origin` appears only
 * when the probe sends one, because a handshake without it takes a different
 * branch on vite's side.
 *
 * @example
 * handshakeText({ host: "localhost:5191" }).startsWith("GET / HTTP/1.1\r\n");
 */
export function handshakeText(probe: UpgradeProbe): string {
  const path = probe.token === undefined ? "/" : `/?token=${probe.token}`;
  const headers = [`Host: ${probe.host}`];
  if (probe.origin !== undefined) headers.push(`Origin: ${probe.origin}`);
  headers.push(
    "Upgrade: websocket",
    "Connection: Upgrade",
    `Sec-WebSocket-Key: ${webSocketKey()}`,
    "Sec-WebSocket-Version: 13",
    "Sec-WebSocket-Protocol: vite-hmr",
  );
  return `GET ${path} HTTP/1.1\r\n${headers.join("\r\n")}\r\n\r\n`;
}

/** The HTTP status line of a handshake response, e.g. `HTTP/1.1 101 Switching Protocols`. */
export function statusLine(responseText: string): string {
  return responseText.split("\r\n")[0] ?? "";
}

/**
 * Sends `probe` to the dev server `serverUrl` advertises and resolves its
 * status line — `HTTP/1.1 101 Switching Protocols` for an accepted upgrade,
 * `400` for a refused one. The socket is dropped as soon as the status line
 * arrives: the frames after it are HMR protocol, not the boundary under test.
 *
 * The address comes from the URL rather than a loopback literal because the
 * name in it is the name the server was told to bind: resolving it again
 * lands on the same address, whichever family `localhost` resolves to on
 * this host.
 *
 * @example
 * await upgradeStatus(new URL("http://localhost:5191/"), { host: "evil.example" });
 * // "HTTP/1.1 400 Bad Request"
 */
export function upgradeStatus(
  serverUrl: URL,
  probe: UpgradeProbe,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(Number(serverUrl.port), serverUrl.hostname);
    socket.setTimeout(5_000, () => {
      socket.destroy();
      reject(new Error(`no handshake response from ${serverUrl.host}`));
    });
    socket.once("connect", () => socket.write(handshakeText(probe)));
    socket.on("data", (chunk) => {
      const response = chunk.toString("latin1");
      if (!response.includes("\r\n")) return;
      socket.destroy();
      resolve(statusLine(response));
    });
    socket.once("error", reject);
  });
}
