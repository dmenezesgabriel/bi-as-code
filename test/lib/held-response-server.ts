import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";

/**
 * An HTTP stand-in that can hold responses open — the server half of a test
 * that needs one request answered never. It owns the lifecycle both stall
 * fakes share: bind an ephemeral port, and on close destroy every held
 * response before draining sockets. A held response left open keeps
 * `close()` pending forever, so that order is not a detail a caller should
 * restate.
 *
 * @example
 * class Hung extends HeldResponseServer {
 *   constructor() {
 *     super((request, response) => {
 *       if (request.url === "/stall") return this.hold(response);
 *       response.end();
 *     });
 *   }
 * }
 * const server = new Hung();
 * const base = await server.listenOn();
 */
export class HeldResponseServer {
  protected readonly server: Server;
  private readonly held: ServerResponse[] = [];

  protected constructor(
    handler: (request: IncomingMessage, response: ServerResponse) => void,
  ) {
    this.server = createServer(handler);
  }

  /** Holds `response` open until `close()`. */
  protected hold(response: ServerResponse): void {
    this.held.push(response);
  }

  /** Binds an ephemeral port; resolves with that origin, without a trailing slash. */
  async listen(): Promise<string> {
    await new Promise<void>((done) => this.server.listen(0, done));
    return `http://localhost:${(this.server.address() as AddressInfo).port}`;
  }

  async close(): Promise<void> {
    for (const response of this.held) response.destroy();
    this.server.closeAllConnections();
    await new Promise<void>((done) => this.server.close(() => done()));
  }
}
