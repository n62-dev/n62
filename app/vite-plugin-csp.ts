// SPDX-License-Identifier: GPL-3.0-or-later
// A204: the built page carries a Content-Security-Policy that lets it load and send nothing outside its own origin, and
// run no script but its own files and the inline scripts of index.html (by their SHA-256). A meta policy covers only what
// comes after it, so it goes right after the charset. It covers the page: the engine worker takes its policy from its own
// response headers, which neither the static host nor Capacitor sets. The dev server gets none.
// Styles allow 'unsafe-inline': MathLive and Svelte write style attributes.
import { createHash } from "node:crypto";
import type { Plugin } from "vite";

/** The text of every inline script of `html` (module or not; one in a comment is none), as the browser reads it: LF only. */
function inlineScriptTexts(html: string): string[] {
  return Array.from(html.matchAll(/<!--[\s\S]*?-->|<script\b([^>]*)>([\s\S]*?)<\/script>/gi))
    .filter((m) => m[2] !== undefined && !/\bsrc\s*=/i.test(m[1] ?? ""))
    .map((m) => (m[2] as string).replace(/\r\n?/g, "\n"));
}

export function policyFor(html: string): string {
  const hashes = inlineScriptTexts(html).map((text) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`);
  return [
    "default-src 'self'",
    ["script-src 'self' 'wasm-unsafe-eval'", ...hashes].join(" "),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");
}

export function withPolicy(html: string): string {
  const charset = /<meta charset=[^>]*>/i;
  if (!charset.test(html)) throw new Error("csp: index.html has no <meta charset>");
  return html.replace(charset, (m) => `${m}\n    <meta http-equiv="Content-Security-Policy" content="${policyFor(html)}" />`);
}

/** Last of the plugins that rewrite index.html (vite.config.ts), so the hashes are of the final inline scripts. */
export function cspPlugin(): Plugin {
  return { name: "n62-csp", apply: "build", transformIndexHtml: { order: "post", handler: withPolicy } };
}
