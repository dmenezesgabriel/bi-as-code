import { useEffect } from "react";
import {
  navigationWebMcpTools,
  type PageNavigationPort,
} from "./navigation-webmcp-tools";
import { registerWebMcpTools } from "./register-webmcp-tools";
import { getWebMcpContext } from "./webmcp-context";

/**
 * Registers the mounted router's navigation tools for as long as the router
 * lives. Renders nothing and mounts nowhere without WebMCP.
 *
 * @example
 * <WebMcpNavigationTools port={port} />
 */
export function WebMcpNavigationTools({
  port,
}: {
  readonly port: PageNavigationPort;
}): null {
  useEffect(
    () => registerWebMcpTools(getWebMcpContext(), navigationWebMcpTools(port)),
    [port],
  );
  return null;
}
