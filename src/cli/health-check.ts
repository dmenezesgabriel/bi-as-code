import type { Connect } from "vite";

const HEALTH_BODY = "ok";

/** Path portion of a request URL, before any query or fragment. */
function pathnameOf(url: string | undefined): string {
  return (url ?? "/").split("#", 1)[0]?.split("?", 1)[0] ?? "/";
}

/**
 * Answers the unauthenticated load-balancer health check at `<base>health`
 * for GET and HEAD only; every other request passes through to the auth and
 * static middlewares. `base` is the normalised deploy prefix (leading and
 * trailing `/`), so the default base serves `/health`.
 *
 * @example
 * server.middlewares.use(healthCheckMiddleware("/sales/"));
 */
export function healthCheckMiddleware(
  base: string,
): Connect.NextHandleFunction {
  const healthPath = `${base}health`;
  return (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (pathnameOf(req.url) !== healthPath) return next();
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(req.method === "HEAD" ? undefined : HEALTH_BODY);
  };
}
