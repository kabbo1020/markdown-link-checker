"use strict";
/**
 * Core logic for markdown-link-checker.
 * Extracts links and images from Markdown text and checks the local
 * ones (relative files and in-page anchors) without any network.
 * External http(s) links are checked only when requested.
 */
const fs = require("node:fs");
const path = require("node:path");

/** Turn a heading into the anchor slug GitHub would generate. */
function slugify(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N} _-]/gu, "")
    .replace(/ /g, "-");
}

/** Collect heading anchors from Markdown, handling duplicates (-1, -2...). */
function collectAnchors(markdown) {
  const anchors = new Set();
  const seen = new Map();
  let inFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const m = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (!m) continue;
    const base = slugify(m[1].replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"));
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  return anchors;
}

/**
 * Extract links: inline [text](target), images ![alt](target),
 * reference definitions [id]: target, and bare <https://...> autolinks.
 * Code fences and inline code spans are ignored.
 * Returns [{ target, line, kind }] with 1-based line numbers.
 */
function extractLinks(markdown) {
  const links = [];
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  lines.forEach((raw, i) => {
    if (/^\s*(```|~~~)/.test(raw)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    const line = raw.replace(/`[^`]*`/g, "");
    const push = (target, kind) => {
      if (target) links.push({ target: target.trim(), line: i + 1, kind });
    };
    let m;
    const inline = /(!?)\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
    while ((m = inline.exec(line))) push(m[2], m[1] ? "image" : "link");
    const refDef = /^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?\s*(?:"[^"]*")?\s*$/;
    if ((m = line.match(refDef))) push(m[1], "reference");
    const auto = /<((?:https?|mailto):[^>\s]+)>/g;
    while ((m = auto.exec(line))) push(m[1], "autolink");
  });
  return links;
}

function classify(target) {
  if (/^https?:\/\//i.test(target)) return "external";
  if (/^(mailto|tel):/i.test(target)) return "ignored";
  if (target.startsWith("#")) return "anchor";
  return "local";
}

/**
 * Check one Markdown file. Returns { file, results } where each result is
 * { target, line, kind, status, detail } and status is one of
 * "ok" | "broken" | "skipped".
 */
function checkFile(file, options = {}) {
  const markdown = fs.readFileSync(file, "utf8");
  const anchors = collectAnchors(markdown);
  const dir = path.dirname(path.resolve(file));
  const results = extractLinks(markdown).map((link) => {
    const type = classify(link.target);
    const base = { ...link };
    if (type === "ignored") {
      return { ...base, status: "skipped", detail: "not checked" };
    }
    if (type === "external") {
      return { ...base, status: "skipped", detail: "external (use --external)" };
    }
    if (type === "anchor") {
      const slug = decodeURIComponent(link.target.slice(1)).toLowerCase();
      return anchors.has(slug)
        ? { ...base, status: "ok", detail: "anchor found" }
        : { ...base, status: "broken", detail: "no such heading in this file" };
    }
    // local file, optionally with #anchor
    const [relPath, hash] = link.target.split("#");
    const resolved = path.resolve(dir, decodeURIComponent(relPath));
    if (!fs.existsSync(resolved)) {
      return { ...base, status: "broken", detail: `file not found: ${relPath}` };
    }
    if (hash && /\.md$/i.test(resolved)) {
      const targetAnchors = collectAnchors(fs.readFileSync(resolved, "utf8"));
      if (!targetAnchors.has(decodeURIComponent(hash).toLowerCase())) {
        return { ...base, status: "broken", detail: `no heading #${hash} in ${relPath}` };
      }
    }
    return { ...base, status: "ok", detail: "file exists" };
  });
  return { file, results };
}

/** Check an external URL with HEAD, falling back to GET. */
async function checkExternal(url, timeoutMs = 8000) {
  const attempt = async (method) => {
    const res = await fetch(url, {
      method,
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "markdown-link-checker" },
    });
    return res.status;
  };
  try {
    let status = await attempt("HEAD");
    if (status === 405 || status === 501) status = await attempt("GET");
    return status < 400
      ? { status: "ok", detail: `HTTP ${status}` }
      : { status: "broken", detail: `HTTP ${status}` };
  } catch (err) {
    return { status: "broken", detail: err.cause?.code || err.name || "request failed" };
  }
}

/** Recursively find .md files under the given paths (files or folders). */
function findMarkdownFiles(inputs) {
  const found = [];
  const walk = (p) => {
    const stat = fs.statSync(p);
    if (stat.isDirectory()) {
      if (path.basename(p) === "node_modules" || path.basename(p).startsWith(".")) return;
      for (const entry of fs.readdirSync(p).sort()) walk(path.join(p, entry));
    } else if (/\.md$/i.test(p)) {
      found.push(p);
    }
  };
  for (const input of inputs) walk(input);
  return found;
}

module.exports = {
  slugify,
  collectAnchors,
  extractLinks,
  classify,
  checkFile,
  checkExternal,
  findMarkdownFiles,
};
