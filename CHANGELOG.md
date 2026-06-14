# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] — 2026-06-14

Initial standalone release. Extracted from the `aikb` monorepo at
`libs/bibliography-search/`.

### Added
- Standalone `package.json` with scoped name `@wjx/bibliography-search`, MIT license, repository metadata, and npm-publishing shape.
- `MIGRATION.md` describing the move from the in-tree workspace copy.
- Unit/e2e test script split: `pnpm test:unit` excludes e2e, `pnpm test:e2e` runs them.
- `type-check` script (`tsc --noEmit`).

### Notes
- No source code changes vs. the in-tree version. All files in `src/` are moved verbatim. Internal import paths remain relative (`./*.js`) and require no consumer updates beyond renaming the package on disk.
- **Known issue (to be fixed in 1.0.1)**: Date range filters are encoded as `YYYY:YYYY[dp]`, but PubMed's URL convention uses `YYYY/YYYY[dp]` (slash, not colon). Searches with `filter: ['2020:2024']` may return empty results. See [MIGRATION.md](./MIGRATION.md) for a workaround.
- **Typo preserved for back-compat**: The exported type `RetrivalStrategy` is misspelled (should be `RetrievalStrategy`). Renaming is reserved for a v2.0.0 breaking release.

[1.0.0]: https://github.com/wjx/bibliography-search/releases/tag/v1.0.0
