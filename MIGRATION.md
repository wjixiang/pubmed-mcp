# Migration Guide

## From monorepo workspace `bibliography-search` to `@wjx/bibliography-search`

The library was extracted from the `aikb` monorepo (`libs/bibliography-search/`) into a standalone git repository on **2026-06-14**.

### What changed

| Aspect | Old (monorepo) | New (standalone) |
|---|---|---|
| Location | `libs/bibliography-search/` inside `aikb` | `github.com/wjx/bibliography-search` (this repo) |
| npm package name | `bibliography-search` (workspace) | `@wjx/bibliography-search` |
| Version | `0.0.1` (private) | `1.0.0` (publishable) |
| License field | absent | MIT |
| Public API / types | unchanged | unchanged |
| Internal import paths | relative `./*.js` | unchanged |
| Source code | — | unchanged |

### What did **not** change

- The exported class `PubmedService` and all its methods (`searchByPattern`, `getArticleDetail`, `buildUrl`, `loadArticle`, `getTotalPages`, `getArticleProfileList`).
- All exported types (`FieldConstraint`, `RetrivalStrategy`, `PubmedSearchParams`, `ArticleProfile`, `ArticleDetail`, `Author`, `Affiliation`, `Keyword`, `Reference`, `SimilarArticle`, `FullTextSource`).
- The exported utility `renderRetrivalStrategy`.
- Build/test tooling: still `tsup` + `vitest`.

### How to migrate a consumer

1. **Add the new package** to your consumer's `package.json`:
   ```json
   "dependencies": {
     "@wjx/bibliography-search": "^1.0.0"
   }
   ```
2. **Replace import strings**:
   ```diff
   - import { PubmedService } from 'bibliography-search';
   + import { PubmedService } from '@wjx/bibliography-search';
   ```
3. **Remove the old workspace dependency** from your consumer's `package.json` and from `pnpm-workspace.yaml` (if you listed it there).
4. **Re-run `pnpm install`** at your workspace root.
5. **Delete** the in-tree `libs/bibliography-search/` directory from the monorepo (only if you no longer need it — see "Coexistence" below).

### Coexistence (the recommended interim state)

If you cannot migrate all consumers in one step, the two copies can coexist:

- The monorepo's `bibliography-search` package (the in-tree one) remains a valid workspace package and can still be consumed by `agent-lib` via `"bibliography-search": "workspace:*"`.
- The new `@wjx/bibliography-search` is a separate installable package. There is no name collision.

The recommended endgame is: migrate every consumer to the new package, then remove the in-tree `libs/bibliography-search/` directory and run `pnpm install` once more.

### Known issue: date range filter

`PubmedService.searchByPattern` encodes `filter: ['2020:2024']` as `2020:2024[dp]`, but PubMed's URL convention uses `2020/2024[dp]`. Searches with a date range filter may return empty results.

**Workaround until v1.0.1**: pass the date range as part of `term` instead of `filter`:

```ts
// instead of:
pubmed.searchByPattern({ term: 'cancer', filter: ['2020:2024'], ... });

// use:
pubmed.searchByPattern({ term: 'cancer AND 2020/2024[dp]', filter: [], ... });
```

The fix is a one-line change in `src/pubmed/pubmed.service.ts` (replace `:` with `/` in the date filter join) and an updated test assertion.

### Rollback

If anything in this release breaks your consumer and you need to roll back:

1. Pin your consumer back to the in-tree workspace copy: `"bibliography-search": "workspace:*"`.
2. Revert import strings to the bare package name: `from 'bibliography-search'`.
3. The monorepo's `libs/bibliography-search/` directory is still on `master` of the `aikb` monorepo at the commit from which this repo was extracted.
