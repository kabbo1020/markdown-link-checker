#!/usr/bin/env node
"use strict";
const { checkFile, checkExternal, findMarkdownFiles } = require("./checker");

function usage() {
  console.log(`markdown-link-checker - find broken links in your Markdown docs

Usage:
  markdown-link-checker [options] <file-or-folder> [...]

Options:
  --external   also check http(s) links over the network (slower)
  --json       print a JSON report instead of text
  -h, --help   show this help

By default it checks, offline:
  - relative links and images point to files that exist
  - #anchor links match a real heading (GitHub-style slugs)
  - links like other.md#section match a heading in that file

Exit code is 1 when any broken link is found, so it fits CI.
Example: markdown-link-checker docs/ README.md`);
}

async function main(argv) {
  const args = argv.slice(2);
  if (args.includes("-h") || args.includes("--help") || args.length === 0) {
    usage();
    return args.length === 0 ? 1 : 0;
  }
  const external = args.includes("--external");
  const asJson = args.includes("--json");
  const inputs = args.filter((a) => !a.startsWith("-"));

  let files;
  try {
    files = findMarkdownFiles(inputs);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    return 1;
  }
  if (files.length === 0) {
    console.error("No Markdown (.md) files found.");
    return 1;
  }

  const reports = [];
  for (const file of files) {
    const report = checkFile(file);
    if (external) {
      for (const r of report.results) {
        if (r.detail.startsWith("external")) {
          Object.assign(r, await checkExternal(r.target));
        }
      }
    }
    reports.push(report);
  }

  const all = reports.flatMap((r) => r.results);
  const broken = all.filter((r) => r.status === "broken");
  const ok = all.filter((r) => r.status === "ok");
  const skipped = all.filter((r) => r.status === "skipped");

  if (asJson) {
    console.log(JSON.stringify({ reports, summary: {
      files: files.length, links: all.length,
      ok: ok.length, broken: broken.length, skipped: skipped.length,
    } }, null, 2));
  } else {
    for (const report of reports) {
      for (const r of report.results) {
        if (r.status === "broken") {
          console.log(`${report.file}:${r.line}  BROKEN  ${r.target}  (${r.detail})`);
        }
      }
    }
    console.log(
      `Checked ${all.length} links in ${files.length} file(s): ` +
      `${ok.length} ok, ${broken.length} broken, ${skipped.length} skipped`);
  }
  return broken.length > 0 ? 1 : 0;
}

if (require.main === module) {
  main(process.argv).then((code) => process.exit(code));
}
module.exports = { main };
