"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  slugify, collectAnchors, extractLinks, classify, checkFile, findMarkdownFiles,
} = require("../src/checker");

test("slugify follows GitHub heading rules", () => {
  assert.equal(slugify("Hello, World!"), "hello-world");
  assert.equal(slugify("Setup & Install"), "setup--install");
  assert.equal(slugify("বাংলা শিরোনাম"), "বাংলা-শিরোনাম");
});

test("collectAnchors handles duplicates and ignores code fences", () => {
  const md = "# Intro\n\n## Intro\n\n```\n# Not A Heading\n```\n";
  const anchors = collectAnchors(md);
  assert.ok(anchors.has("intro"));
  assert.ok(anchors.has("intro-1"));
  assert.ok(!anchors.has("not-a-heading"));
});

test("extractLinks finds inline, image, reference and autolinks", () => {
  const md = [
    "See [guide](docs/guide.md) and ![logo](img/logo.png).",
    "A [titled link](page.md \"Title\") and <https://example.com>.",
    "[ref]: https://example.org/docs",
    "Inline code `[not a link](nope.md)` is ignored.",
  ].join("\n");
  const targets = extractLinks(md).map((l) => l.target);
  assert.deepEqual(targets, [
    "docs/guide.md", "img/logo.png", "page.md",
    "https://example.com", "https://example.org/docs",
  ]);
});

test("classify sorts link types", () => {
  assert.equal(classify("https://example.com"), "external");
  assert.equal(classify("mailto:a@b.com"), "ignored");
  assert.equal(classify("#section"), "anchor");
  assert.equal(classify("docs/page.md"), "local");
});

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mlc-"));
  fs.mkdirSync(path.join(dir, "docs"));
  fs.writeFileSync(path.join(dir, "docs", "guide.md"), "# Guide\n\n## Install Steps\n");
  fs.writeFileSync(path.join(dir, "pic.png"), "fake");
  return dir;
}

test("checkFile passes good local, image and anchor links", () => {
  const dir = fixture();
  const file = path.join(dir, "README.md");
  fs.writeFileSync(file, [
    "# Project", "",
    "[guide](docs/guide.md#install-steps)",
    "![pic](pic.png)",
    "[top](#project)",
    "[site](https://example.com)",
  ].join("\n"));
  const { results } = checkFile(file);
  assert.deepEqual(results.map((r) => r.status),
    ["ok", "ok", "ok", "skipped"]);
});

test("checkFile reports missing file, bad anchor and bad cross-file anchor", () => {
  const dir = fixture();
  const file = path.join(dir, "README.md");
  fs.writeFileSync(file, [
    "# Project", "",
    "[gone](docs/missing.md)",
    "[bad](#no-such-heading)",
    "[cross](docs/guide.md#nope)",
  ].join("\n"));
  const { results } = checkFile(file);
  assert.deepEqual(results.map((r) => r.status),
    ["broken", "broken", "broken"]);
  assert.equal(results[0].line, 3);
});

test("findMarkdownFiles walks folders and skips node_modules", () => {
  const dir = fixture();
  fs.mkdirSync(path.join(dir, "node_modules"));
  fs.writeFileSync(path.join(dir, "node_modules", "x.md"), "# x");
  fs.writeFileSync(path.join(dir, "README.md"), "# r");
  const found = findMarkdownFiles([dir]).map((f) => path.basename(f)).sort();
  assert.deepEqual(found, ["README.md", "guide.md"]);
});
