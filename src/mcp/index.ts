import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { PubmedService } from '../pubmed/pubmed.service.js';

const service = new PubmedService();

const server = new McpServer({
  name: 'pubmed-bibliography-search',
  version: '1.0.0',
});

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

server.registerTool(
  'pubmed_search',
  {
    title: 'PubMed Search',
    description:
      'Search PubMed for articles by keyword. Returns a list of article profiles with PMID, title, authors, journal citation, and snippet. Supports date-range filters (YYYY:YYYY), publication-type filters (e.g. "clinical trial", "review"), sorting, and pagination.',
    inputSchema: {
      term: z.string().describe('Search query (free-text, e.g. "cancer immunotherapy")'),
      sort: z
        .enum(['match', 'date', 'pubdate', 'fauth', 'jour'])
        .optional()
        .default('match')
        .describe('Sort order: match (relevance), date, pubdate, fauth (first author), jour (journal)'),
      page: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Page number (1-indexed, defaults to 1)'),
      filter: z
        .array(z.string())
        .optional()
        .default([])
        .describe(
          'Filters: date ranges like "2020:2024", publication types like "clinical trial", "review", "systematic review", "meta-analysis", "randomized controlled trial", "books and documents"',
        ),
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  async ({ term, sort, page, filter }) => {
    try {
      const result = await service.searchByPattern({
        term,
        sort,
        sortOrder: 'dsc',
        filter,
        page: page ?? 1,
      });

      const lines: string[] = [];
      lines.push(`Total results: ${result.totalResults ?? 'N/A'}`);
      lines.push(`Total pages: ${result.totalPages ?? 'N/A'}`);
      lines.push(`Articles on this page: ${result.articleProfiles.length}`);
      lines.push('');

      for (const article of result.articleProfiles) {
        lines.push(`PMID: ${article.pmid}`);
        lines.push(`Title: ${article.title}`);
        lines.push(`Authors: ${article.authors}`);
        lines.push(`Journal: ${article.journalCitation}`);
        if (article.doi) {
          lines.push(`DOI: ${article.doi}`);
        }
        if (article.snippet) {
          lines.push(`Snippet: ${article.snippet}`);
        }
        lines.push('---');
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: [{ type: 'text', text: `Search failed: ${message}` }],
        isError: true,
      };
    }
  },
);

server.registerTool(
  'pubmed_article_detail',
  {
    title: 'PubMed Article Detail',
    description:
      'Fetch the full record of a PubMed article by its PMID. Returns title, authors with affiliations, abstract, keywords, MeSH terms, references, similar articles, publication types, full-text sources, journal info, and more.',
    inputSchema: {
      pmid: z.string().describe('PubMed ID (e.g. "33423454")'),
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  async ({ pmid }) => {
    try {
      const detail = await service.getArticleDetail(pmid);

      const lines: string[] = [];
      lines.push(`PMID: ${detail.pmid}`);
      lines.push(`Title: ${detail.title}`);
      if (detail.doi) {
        lines.push(`DOI: ${detail.doi}`);
      }
      lines.push('');

      if (detail.journalInfo.title) {
        lines.push(`Journal: ${detail.journalInfo.title}`);
        if (detail.journalInfo.volume) lines.push(`Volume: ${detail.journalInfo.volume}`);
        if (detail.journalInfo.issue) lines.push(`Issue: ${detail.journalInfo.issue}`);
        if (detail.journalInfo.pages) lines.push(`Pages: ${detail.journalInfo.pages}`);
        if (detail.journalInfo.pubDate) lines.push(`Published: ${detail.journalInfo.pubDate}`);
        lines.push('');
      }

      if (detail.authors.length > 0) {
        lines.push('Authors:');
        for (const author of detail.authors) {
          let line = `  - ${author.name}`;
          if (author.affiliations.length > 0) {
            const affStrs = author.affiliations
              .map((a) => [a.institution, a.city, a.country].filter(Boolean).join(', '))
              .filter(Boolean);
            if (affStrs.length > 0) {
              line += ` (${affStrs.join('; ')})`;
            }
          }
          lines.push(line);
        }
        lines.push('');
      }

      lines.push('Abstract:');
      lines.push(detail.abstract);
      lines.push('');

      if (detail.keywords.length > 0) {
        lines.push('Keywords:');
        lines.push(`  ${detail.keywords.map((k) => k.text + (k.isMeSH ? ' [MeSH]' : '')).join(', ')}`);
        lines.push('');
      }

      if (detail.meshTerms.length > 0) {
        lines.push('MeSH Terms:');
        lines.push(`  ${detail.meshTerms.map((t) => t.text).join(', ')}`);
        lines.push('');
      }

      if (detail.publicationTypes.length > 0) {
        lines.push('Publication Types:');
        lines.push(`  ${detail.publicationTypes.join(', ')}`);
        lines.push('');
      }

      if (detail.references.length > 0) {
        lines.push(`References (${detail.references.length}):`);
        for (const ref of detail.references.slice(0, 20)) {
          const prefix = ref.pmid ? `[PMID: ${ref.pmid}] ` : '';
          lines.push(`  - ${prefix}${ref.citation}`);
        }
        if (detail.references.length > 20) {
          lines.push(`  ... and ${detail.references.length - 20} more`);
        }
        lines.push('');
      }

      if (detail.similarArticles.length > 0) {
        lines.push('Similar Articles:');
        for (const sim of detail.similarArticles.slice(0, 10)) {
          lines.push(`  - [PMID: ${sim.pmid}] ${sim.title}`);
        }
        lines.push('');
      }

      if (detail.fullTextSources.length > 0) {
        lines.push('Full-Text Sources:');
        for (const src of detail.fullTextSources) {
          lines.push(`  - ${src.name}: ${src.url}`);
        }
        lines.push('');
      }

      if (detail.conflictOfInterestStatement) {
        lines.push('Conflict of Interest:');
        lines.push(detail.conflictOfInterestStatement);
        lines.push('');
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: [{ type: 'text', text: `Failed to fetch article ${pmid}: ${message}` }],
        isError: true,
      };
    }
  },
);

// ---------------------------------------------------------------------------
// Resource Template
// ---------------------------------------------------------------------------

server.registerResource(
  'article',
  new ResourceTemplate('pubmed://article/{pmid}', {
    list: undefined,
  }),
  {
    title: 'PubMed Article',
    description: 'Full article record from PubMed',
    mimeType: 'text/plain',
  },
  async (uri, { pmid }) => {
    const pmidStr = Array.isArray(pmid) ? pmid[0] : pmid;
    try {
      const detail = await service.getArticleDetail(pmidStr);

      const lines: string[] = [];
      lines.push(`PMID: ${detail.pmid}`);
      lines.push(`Title: ${detail.title}`);
      if (detail.doi) lines.push(`DOI: ${detail.doi}`);
      lines.push('');
      if (detail.journalInfo.title) {
        lines.push(`Journal: ${detail.journalInfo.title}`);
        if (detail.journalInfo.pubDate) lines.push(`Published: ${detail.journalInfo.pubDate}`);
      }
      lines.push('');
      lines.push('Authors:');
      for (const author of detail.authors) {
        lines.push(`  ${author.name}`);
      }
      lines.push('');
      lines.push('Abstract:');
      lines.push(detail.abstract);

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/plain',
            text: lines.join('\n'),
          },
        ],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/plain',
            text: `Error fetching article ${pmidStr}: ${message}`,
          },
        ],
      };
    }
  },
);

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

server.registerPrompt(
  'literature_review',
  {
    title: 'Literature Review',
    description:
      'Guide the LLM to conduct a structured literature review on a given topic using PubMed search and article details.',
    argsSchema: {
      topic: z.string().describe('Research topic to review (e.g. "CRISPR gene therapy in oncology")'),
      max_articles: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .default(10)
        .describe('Maximum number of articles to include in the review'),
    },
  },
  async ({ topic, max_articles }) => ({
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: [
            `Conduct a structured literature review on the topic: "${topic}".`,
            '',
            'Steps:',
            `1. Use the pubmed_search tool to search for articles about "${topic}". Use sort=date to get the most recent articles.`,
            `2. From the search results, select up to ${max_articles} relevant articles based on their titles and snippets.`,
            `3. For each selected article, use the pubmed_article_detail tool to fetch the full record.`,
            '4. Synthesize the findings into a structured literature review with:',
            '   - Introduction and scope',
            '   - Thematic analysis of key findings',
            '   - Methodological comparison across studies',
            '   - Gap analysis and future directions',
            '   - Key references with PMIDs',
            '',
            'For each article you include, cite the PMID and provide the full author list, journal, and year.',
          ].join('\n'),
        },
      },
    ],
  }),
);

server.registerPrompt(
  'article_summary',
  {
    title: 'Article Summary',
    description:
      'Guide the LLM to provide a detailed summary of a specific PubMed article.',
    argsSchema: {
      pmid: z.string().describe('PubMed ID of the article to summarize'),
    },
  },
  async ({ pmid }) => ({
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: [
            `Provide a detailed summary of the PubMed article with PMID: ${pmid}.`,
            '',
            'Steps:',
            '1. Use the pubmed_article_detail tool to fetch the full article record.',
            '2. Provide a comprehensive summary including:',
            '   - Main objective/hypothesis',
            '   - Key methods',
            '   - Principal findings',
            '   - Significance and implications',
            '   - Limitations (if mentioned)',
            '',
            'Also list the MeSH terms, keywords, and any references to similar articles.',
          ].join('\n'),
        },
      },
    ],
  }),
);

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('PubMed MCP Server running on stdio');
}

main().catch((error) => {
  console.error('Fatal error in PubMed MCP Server:', error);
  process.exit(1);
});
