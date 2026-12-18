import { readFileSync } from "node:fs";

/**
 * The Content-Security-Policy line the Deploy on AWS guide tells operators to
 * send, read from the guide so a drifted policy fails the browser tests that
 * apply it.
 *
 * @example
 * process.env.BIAC_RESPONSE_HEADERS = documentedPolicyHeader();
 */
export function documentedPolicyHeader(): string {
  const guide = readFileSync(
    new URL("../../docs/pages/ship/deploy-on-aws.md", import.meta.url),
    "utf8",
  );
  const line = /```http\n(Content-Security-Policy: [^\n]+)\n```/.exec(
    guide,
  )?.[1];
  if (!line) {
    throw new Error(
      "deploy-on-aws.md must hold a Content-Security-Policy line in an ```http fence",
    );
  }
  return line;
}
