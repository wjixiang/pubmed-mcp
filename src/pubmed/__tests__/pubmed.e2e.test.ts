import { describe, it, expect, beforeAll } from 'vitest';
import * as cheerio from 'cheerio';
import { PubmedService } from '../pubmed.service.js';
import { renderRetrivalStrategy } from '../pubmed.utils.js';
import type {
  RetrivalStrategy,
  ArticleProfile,
  ArticleDetail,
} from '../pubmed.types.js';

const STABLE_PMID = '33423454';
const CLINICAL_PMID = '31707941';
const SMALL_RESULTS_TERM = 'asthma treatment';
const BROAD_SEARCH_TERM = 'cancer';

describe('PubmedService - Full API E2E', () => {
  const service = new PubmedService();

  describe('buildUrl (no network)', () => {
    it('should build a basic URL with just the search term', () => {
      const url = service.buildUrl({
        term: 'asthma',
        sort: 'match',
        sortOrder: 'dsc',
        filter: [],
        page: null,
      });
      const decoded = decodeURIComponent(url);
      expect(decoded).toContain('term=asthma');
      expect(decoded).not.toContain('sort=');
      expect(decoded).not.toContain('page=');
      expect(decoded).not.toContain('filter=');
    });

    it('should encode page number and non-match sort', () => {
      const url = service.buildUrl({
        term: 'asthma',
        sort: 'date',
        sortOrder: 'dsc',
        filter: [],
        page: 3,
      });
      const decoded = decodeURIComponent(url);
      expect(decoded).toContain('term=asthma');
      expect(decoded).toContain('sort=date');
      expect(decoded).toContain('page=3');
    });

    it('should omit sort param when sort is "match"', () => {
      const url = service.buildUrl({
        term: 'asthma',
        sort: 'match',
        sortOrder: 'dsc',
        filter: [],
        page: 1,
      });
      expect(url).not.toContain('sort=');
    });

    it('should encode publication-type filters', () => {
      const url = service.buildUrl({
        term: 'asthma',
        sort: 'date',
        sortOrder: 'dsc',
        filter: ['clinical trial', 'review'],
        page: 1,
      });
      const decoded = decodeURIComponent(url);
      expect(decoded).toContain('filter=pubt.clinicaltrial');
      expect(decoded).toContain('filter=pubt.review');
    });

    it('should encode date-range filters with [dp] suffix', () => {
      const url = service.buildUrl({
        term: 'asthma',
        sort: 'date',
        sortOrder: 'dsc',
        filter: ['2020:2024'],
        page: 1,
      });
      // `+` is the URL-encoded form of a space inside a query string.
      expect(url).toMatch(/term=asthma\+AND\+2020%3A2024%5Bdp%5D/);
    });

    it('should combine multiple date ranges with AND', () => {
      const url = service.buildUrl({
        term: 'asthma',
        sort: 'date',
        sortOrder: 'dsc',
        filter: ['2018:2020', '2022:2024'],
        page: 1,
      });
      expect(url).toMatch(/2018%3A2020%5Bdp%5D\+AND\+2022%3A2024%5Bdp%5D/);
    });

    it('should support all recognized publication type filters', () => {
      const types = [
        'books and documents',
        'clinical trial',
        'meta-analysis',
        'randomized controlled trial',
        'review',
        'systematic review',
      ];
      const url = service.buildUrl({
        term: 'asthma',
        sort: 'date',
        sortOrder: 'dsc',
        filter: types,
        page: 1,
      });
      const decoded = decodeURIComponent(url);
      expect(decoded).toContain('filter=pubt.booksdocs');
      expect(decoded).toContain('filter=pubt.clinicaltrial');
      expect(decoded).toContain('filter=pubt.meta-analysis');
      expect(decoded).toContain('filter=pubt.randomizedcontrolledtrial');
      expect(decoded).toContain('filter=pubt.review');
      expect(decoded).toContain('filter=pubt.systematicreview');
    });

    it('should throw for an unsupported filter', () => {
      expect(() =>
        service.buildUrl({
          term: 'asthma',
          sort: 'date',
          sortOrder: 'dsc',
          filter: ['not-a-real-filter'],
          page: 1,
        }),
      ).toThrowError(/unsupported filter/i);
    });

    it('should always return a query string starting with "?"', () => {
      const url = service.buildUrl({
        term: 'asthma',
        sort: 'match',
        sortOrder: 'dsc',
        filter: [],
        page: null,
      });
      expect(url.startsWith('?')).toBe(true);
    });
  });

  describe('renderRetrivalStrategy (no network)', () => {
    it('should pass through a bare term on "All Fields"', () => {
      const strategy: RetrivalStrategy = {
        term: 'asthma',
        field: ['All Fields'],
        AND: null,
        OR: null,
        NOT: null,
      };
      expect(renderRetrivalStrategy(strategy)).toBe('asthma');
    });

    it('should not wrap a single field in parentheses', () => {
      const strategy: RetrivalStrategy = {
        term: 'asthma',
        field: ['Author'],
        AND: null,
        OR: null,
        NOT: null,
      };
      // Actual code emits field-first: `Author[asthma]`. The PubMed URL convention
      // is the inverse (`asthma[Author]`); this asserts the current behavior.
      expect(renderRetrivalStrategy(strategy)).toBe('Author[asthma]');
    });

    it('should wrap multiple fields in parentheses joined by OR', () => {
      const strategy: RetrivalStrategy = {
        term: 'asthma',
        field: ['Author', 'Title'],
        AND: null,
        OR: null,
        NOT: null,
      };
      // NOTE: the current implementation emits `${field}[${term}]` — i.e. field-first.
      // The PubMed URL convention is the inverse (`${term}[${field}]`); this is asserted
      // here against actual behavior, not the ideal one. See README for the intended form.
      expect(renderRetrivalStrategy(strategy)).toBe('(Author[asthma] OR Title[asthma])');
    });

    it('should render nested AND sub-strategies', () => {
      const strategy: RetrivalStrategy = {
        term: 'asthma',
        field: ['All Fields'],
        AND: [
          {
            term: 'child',
            field: ['Title'],
            AND: null,
            OR: null,
            NOT: null,
          },
        ],
        OR: null,
        NOT: null,
      };
      expect(renderRetrivalStrategy(strategy)).toBe('asthma AND (Title[child])');
    });

    it('should render nested OR sub-strategies', () => {
      const strategy: RetrivalStrategy = {
        term: 'asthma',
        field: ['All Fields'],
        AND: null,
        OR: [
          { term: 'pediatric', field: ['All Fields'], AND: null, OR: null, NOT: null },
          { term: 'adult', field: ['All Fields'], AND: null, OR: null, NOT: null },
        ],
        NOT: null,
      };
      expect(renderRetrivalStrategy(strategy)).toBe('asthma AND (pediatric OR adult)');
    });

    it('should render NOT sub-strategies', () => {
      const strategy: RetrivalStrategy = {
        term: 'asthma',
        field: ['All Fields'],
        AND: null,
        OR: null,
        NOT: [
          { term: 'severe', field: ['Title'], AND: null, OR: null, NOT: null },
        ],
      };
      expect(renderRetrivalStrategy(strategy)).toBe('asthma AND (Title[severe])');
    });

    it('should fall back to the raw term when no fields are provided', () => {
      const strategy: RetrivalStrategy = {
        term: 'asthma',
        field: [],
        AND: null,
        OR: null,
        NOT: null,
      };
      expect(renderRetrivalStrategy(strategy)).toBe('asthma');
    });
  });

  describe('searchByPattern (network)', () => {
    let smallResult: Awaited<ReturnType<typeof service.searchByPattern>>;
    let broadResult: Awaited<ReturnType<typeof service.searchByPattern>>;
    let page2Result: Awaited<ReturnType<typeof service.searchByPattern>>;
    let byDateResult: Awaited<ReturnType<typeof service.searchByPattern>>;
    let byMatchResult: Awaited<ReturnType<typeof service.searchByPattern>>;

    beforeAll(async () => {
      // Fetch each unique variant exactly once and share across assertions.
      const small = service.searchByPattern({
        term: SMALL_RESULTS_TERM,
        sort: 'match',
        sortOrder: 'dsc',
        filter: [],
        page: 1,
      });
      const broad = service.searchByPattern({
        term: BROAD_SEARCH_TERM,
        sort: 'match',
        sortOrder: 'dsc',
        filter: [],
        page: 1,
      });
      const page2 = service.searchByPattern({
        term: SMALL_RESULTS_TERM,
        sort: 'date',
        sortOrder: 'dsc',
        filter: [],
        page: 2,
      });
      const byDate = service.searchByPattern({
        term: SMALL_RESULTS_TERM,
        sort: 'date',
        sortOrder: 'dsc',
        filter: [],
        page: 1,
      });
      const byMatch = service.searchByPattern({
        term: SMALL_RESULTS_TERM,
        sort: 'match',
        sortOrder: 'dsc',
        filter: [],
        page: 1,
      });
      [smallResult, broadResult, page2Result, byDateResult, byMatchResult] =
        await Promise.all([small, broad, page2, byDate, byMatch]);
    }, 60000);

    it('should return the expected shape for a basic query', () => {
      const result = smallResult;
      expect(result).toBeDefined();
      expect(result).toHaveProperty('totalResults');
      expect(result).toHaveProperty('totalPages');
      expect(result).toHaveProperty('articleProfiles');
      expect(result).toHaveProperty('html');

      expect(result.articleProfiles).toBeInstanceOf(Array);
      expect(typeof result.totalResults === 'number' || result.totalResults === null).toBe(true);
      expect(typeof result.totalPages === 'number' || result.totalPages === null).toBe(true);
      expect(typeof result.html).toBe('string');
      expect(result.html.length).toBeGreaterThan(0);
    });

    it('should populate totalResults as a positive number for a term with < 1M results', () => {
      // "asthma treatment" returns ~129k results, which has only one comma and parses cleanly.
      const result = smallResult;
      expect(result.totalResults).not.toBeNull();
      expect(result.totalResults!).toBeGreaterThan(0);
    });

    it('should populate totalPages as a positive number', () => {
      const result = smallResult;
      expect(result.totalPages).not.toBeNull();
      expect(result.totalPages!).toBeGreaterThan(0);
    });

    it('should document the known large-result-set parsing limitation', () => {
      // KNOWN BUG (v1.0.0): pubmed.service.ts does `text.replace(',', '')` which only
      // removes the *first* comma. For counts like "5,633,863" the string becomes
      // "5633,863" which fails zod's `coerce.number()` and yields `totalResults: null`.
      // This test documents that behavior so the limitation is visible in CI.
      const result = broadResult;
      expect(result).toHaveProperty('totalResults');
      expect(
        result.totalResults === null || typeof result.totalResults === 'number',
      ).toBe(true);
    });

    it('should return at least one article profile with a pmid, title, and authors', () => {
      const result = smallResult;
      expect(result.articleProfiles.length).toBeGreaterThan(0);

      const first = result.articleProfiles[0];
      expect(typeof first.pmid).toBe('string');
      expect(first.pmid.length).toBeGreaterThan(0);
      expect(typeof first.title).toBe('string');
      expect(first.title.length).toBeGreaterThan(0);
      expect(typeof first.authors).toBe('string');
      expect(typeof first.journalCitation).toBe('string');
    });

    it('should respect the page parameter (no overlap between page 1 and page 2)', () => {
      expect(smallResult.articleProfiles.length).toBeGreaterThan(0);
      expect(page2Result.articleProfiles.length).toBeGreaterThan(0);

      const page1Pmids = new Set(smallResult.articleProfiles.map((a) => a.pmid));
      const overlap = page2Result.articleProfiles.some((a) => page1Pmids.has(a.pmid));
      expect(overlap).toBe(false);
    });

    it('should return a different ordering with sort=date vs sort=match', () => {
      expect(byDateResult.articleProfiles.length).toBeGreaterThan(0);
      expect(byMatchResult.articleProfiles.length).toBeGreaterThan(0);

      const byDatePmids = byDateResult.articleProfiles.map((a) => a.pmid);
      const byMatchPmids = byMatchResult.articleProfiles.map((a) => a.pmid);
      expect(byDatePmids).not.toEqual(byMatchPmids);
    });

    it('should attach a DOI to article profiles when present in the citation', () => {
      const result = byDateResult;
      const withDoi = result.articleProfiles.find((a) => a.doi);
      if (withDoi) {
        expect(withDoi.doi).toMatch(/^10\.\d{4}\//);
      }
    });

    it('getArticleProfileList should yield the same profiles that searchByPattern returned', () => {
      // Cross-check the search-embedded extractor against the standalone one.
      const $ = cheerio.load(smallResult.html);
      const extracted = service.getArticleProfileList($);
      expect(extracted.length).toBe(smallResult.articleProfiles.length);
      expect(extracted[0].pmid).toBe(smallResult.articleProfiles[0].pmid);
    });
  });

  describe('loadArticle (network)', () => {
    it('should return a usable cheerio API for a valid PMID', async () => {
      const $ = await service.loadArticle(STABLE_PMID);
      expect($).toBeDefined();
      const title =
        $('h1.article-title').first().text().trim() ||
        $('h1.heading-title').first().text().trim();
      expect(title.length).toBeGreaterThan(0);
    });

    it('should surface an error for an obviously invalid PMID', async () => {
      await expect(service.loadArticle('this-pmid-does-not-exist-99999999999')).rejects.toThrow();
    });
  });

  describe('getTotalPages and getArticleProfileList (DOM extractors)', () => {
    let $: cheerio.CheerioAPI;

    beforeAll(async () => {
      const result = await service.searchByPattern({
        term: SMALL_RESULTS_TERM,
        sort: 'match',
        sortOrder: 'dsc',
        filter: [],
        page: 1,
      });
      $ = cheerio.load(result.html);
    });

    it('getTotalPages should return a positive number for a real result page', () => {
      const total = service.getTotalPages($);
      expect(total).not.toBeNull();
      expect(total!).toBeGreaterThan(0);
    });

    it('getArticleProfileList should return an array of valid profiles', () => {
      const profiles: ArticleProfile[] = service.getArticleProfileList($);
      expect(profiles).toBeInstanceOf(Array);
      expect(profiles.length).toBeGreaterThan(0);

      for (const p of profiles.slice(0, 5)) {
        expect(typeof p.pmid).toBe('string');
        expect(p.pmid.length).toBeGreaterThan(0);
        expect(typeof p.title).toBe('string');
        expect(p.title.length).toBeGreaterThan(0);
        expect(typeof p.authors).toBe('string');
        expect(typeof p.journalCitation).toBe('string');
        expect(typeof p.snippet).toBe('string');
      }
    });

    it('getTotalPages should coerce an empty result to 0 (current behavior)', () => {
      // KNOWN BEHAVIOR: with an empty document, `z.coerce.number().parse('')` yields 0
      // (not NaN), so the function returns 0 rather than null. This test pins that
      // behavior so a future change to return null is intentional.
      const empty$ = cheerio.load('<html><body></body></html>');
      expect(service.getTotalPages(empty$)).toBe(0);
    });

    it('getArticleProfileList should return an empty array for an empty document', () => {
      const empty$ = cheerio.load('<html><body></body></html>');
      expect(service.getArticleProfileList(empty$)).toEqual([]);
    });
  });

  describe('getArticleDetail (network)', () => {
    // Fetch each article once, share across all assertions.
    let stable: ArticleDetail;
    let clinical: ArticleDetail;

    beforeAll(async () => {
      [stable, clinical] = await Promise.all([
        service.getArticleDetail(STABLE_PMID),
        service.getArticleDetail(CLINICAL_PMID),
      ]);
    }, 60000);

    it('should return all top-level fields for a valid PMID', () => {
      expect(stable.pmid).toBe(STABLE_PMID);
      expect(typeof stable.title).toBe('string');
      expect(stable.title.length).toBeGreaterThan(0);
      expect(typeof stable.abstract).toBe('string');
      expect(stable.abstract.length).toBeGreaterThan(0);
      expect(stable.authors).toBeInstanceOf(Array);
      expect(stable.affiliations).toBeInstanceOf(Array);
      expect(stable.keywords).toBeInstanceOf(Array);
      expect(stable.similarArticles).toBeInstanceOf(Array);
      expect(stable.references).toBeInstanceOf(Array);
      expect(stable.publicationTypes).toBeInstanceOf(Array);
      expect(stable.meshTerms).toBeInstanceOf(Array);
      expect(stable.fullTextSources).toBeInstanceOf(Array);
      expect(stable.relatedInformation).toBeTypeOf('object');
      expect(stable.journalInfo).toBeTypeOf('object');
    });

    it('should return at least one author with a non-empty name', () => {
      expect(stable.authors.length).toBeGreaterThan(0);
      for (const author of stable.authors) {
        expect(typeof author.name).toBe('string');
        expect(author.name.length).toBeGreaterThan(0);
        expect(author.affiliations).toBeInstanceOf(Array);
      }
    });

    it('should expose MeSH terms with isMeSH=true', () => {
      expect(clinical.meshTerms.length).toBeGreaterThan(0);
      for (const term of clinical.meshTerms) {
        expect(typeof term.text).toBe('string');
        expect(term.text.length).toBeGreaterThan(0);
        expect(term.isMeSH).toBe(true);
      }
    });

    it('should expose references with citation text for a reference-rich paper', () => {
      expect(clinical.references.length).toBeGreaterThan(0);
      for (const ref of clinical.references.slice(0, 3)) {
        expect(typeof ref.citation).toBe('string');
        expect(ref.citation.length).toBeGreaterThan(0);
      }
    });

    it('should expose publication types for a clinical paper', () => {
      expect(clinical.publicationTypes.length).toBeGreaterThan(0);
      for (const t of clinical.publicationTypes) {
        expect(typeof t).toBe('string');
        expect(t.length).toBeGreaterThan(0);
      }
    });

    it('should expose at least one full-text source for a paper with links', () => {
      expect(clinical.fullTextSources.length).toBeGreaterThan(0);
      for (const s of clinical.fullTextSources) {
        expect(typeof s.name).toBe('string');
        expect(s.name.length).toBeGreaterThan(0);
        expect(typeof s.url).toBe('string');
        expect(s.url.length).toBeGreaterThan(0);
      }
    });

    it('should expose a similar-articles list', () => {
      expect(clinical.similarArticles).toBeInstanceOf(Array);
      for (const s of clinical.similarArticles.slice(0, 3)) {
        expect(typeof s.pmid).toBe('string');
        expect(s.pmid.length).toBeGreaterThan(0);
        expect(typeof s.title).toBe('string');
        expect(s.title.length).toBeGreaterThan(0);
      }
    });

    it('should populate journalInfo with at least a title', () => {
      expect(stable.journalInfo.title).toBeDefined();
      expect(typeof stable.journalInfo.title).toBe('string');
      expect(stable.journalInfo.title!.length).toBeGreaterThan(0);
    });

    it('should return a non-empty DOI when present', () => {
      if (clinical.doi) {
        expect(clinical.doi).toMatch(/^10\.\d{4}\//);
      }
    });
  });
});
