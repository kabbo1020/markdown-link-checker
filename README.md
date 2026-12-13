# Markdown Link Checker

Find broken links in your Markdown documentation before your readers do.
Point it at a file or a whole folder: it checks that relative links and
images point to files that exist, and that `#anchor` links match real
headings - including links into another file like `guide.md#install`.
It works offline by default and has zero dependencies.

## Who it helps

Anyone who writes README files, project docs, a blog in Markdown, or
notes with links between files. Renaming a file or a heading silently
breaks links; this tool catches that in one command, and its exit code
makes it easy to run in CI on every push.

## Features

- Checks inline links `[text](page.md)`, images `![alt](pic.png)`,
  reference definitions and `<https://...>` autolinks
- Verifies local files exist (relative to the Markdown file)
- Verifies `#heading` anchors using GitHub-style slugs, including
  duplicate headings (`#intro`, `#intro-1`) and non-English headings
- Verifies cross-file anchors like `docs/guide.md#install-steps`
- Ignores links inside code blocks and inline code
- Walks folders recursively, skipping `node_modules` and hidden folders
- Optional `--external` mode checks http(s) links over the network
- `--json` report for scripts; exit code 1 when anything is broken
- Node.js 18+, no packages to install

## Usage

```bash
node src/cli.js README.md
node src/cli.js docs/ README.md
node src/cli.js --external docs/      # also check web links (slower)
node src/cli.js --json docs/          # machine-readable report
```

Example output:

```text
docs/intro.md:12  BROKEN  ../images/diagram.png  (file not found: ../images/diagram.png)
README.md:30  BROKEN  #instalation  (no such heading in this file)
Checked 48 links in 6 file(s): 44 ok, 2 broken, 2 skipped
```

External links are reported as "skipped" unless `--external` is given,
so the default run is fast and works with no internet.

## Use in CI

```yaml
- run: node src/cli.js docs/ README.md
```

The step fails when a broken link is found.

## Tests

```bash
npm test
```

## License

MIT - see [LICENSE](LICENSE).
