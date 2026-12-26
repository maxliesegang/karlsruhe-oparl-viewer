# GemeinderatsRadar

Static Astro site for Karlsruhe council papers. Strict TypeScript, Node 26, npm,
Pagefind search, deployed to GitHub Pages under `/karlsruhe-oparl-viewer/`.
Setup is described in [README.md](README.md).

Read the guide for an area before changing it:

- [src/AGENTS.md](src/AGENTS.md): routes, links, German copy, layout
- [src/components/AGENTS.md](src/components/AGENTS.md): markup that scripts and the search index rely on
- [src/shared/AGENTS.md](src/shared/AGENTS.md): data files, loaders, quirks in the source data
- [docs/search.md](docs/search.md): search, filters, ranking, watching

## Commands

```bash
npm test                         # unit tests, no build needed
npm run format                   # Prettier
npm run build:quiet              # full build
npm run build:quick:quiet        # build without the search index
npm run build:verify             # search bundle exists, size within budget
npm run test:search-index        # checks search in dist/
npm run test:search-completeness # short words find what their longer forms find
npm run eval:search              # search relevance, see docs/search.md
```

The last four need a full build in `dist/`. `npm run dev` runs a quick build
first if there is no index yet.

| Variable                    | Effect                                          |
| --------------------------- | ----------------------------------------------- |
| `DATA_LOCAL_DIR`            | Data directory, default `syndication-data/docs` |
| `SKIP_PAGEFIND=1`           | Build without the search index                  |
| `PUBLISHED_SIZE_BUDGET_MIB` | Limit checked by `build:verify`, default 850    |

## Rules

- Prefix internal links with `import.meta.env.BASE_URL`, or they break on GitHub
  Pages. Use the `build*Url` helpers in `src/shared/utils.ts`.
- CI runs in UTC. Pass `timeZone: COUNCIL_TIME_ZONE` to every `Intl` date
  formatter and never display `getHours()` or `getMonth()`.
- `import.meta.env.*` values are not always strings. Convert them before calling
  string methods.
- Update `/ueber#daten` when the site makes a new external request or stores
  something new in the browser.
- Do not edit or commit `dist/`, `.astro/` or `syndication-data/`.

## Large output

- Use the `:quiet` builds. `astro build` logs one line for each of about 30,000
  pages, and `build:quick` does too.
- `dist/` has about 50,000 files and `syndication-data/` about 95,000. Search
  tools that respect `.gitignore` skip them; `find`, `ls` and `cat` do not.
- To learn a data format, open one file from `syndication-data/docs/papers/`
  rather than listing the directory.

## Published size

GitHub Pages allows 1 GB. The build was about 650 MiB in December 2026 and grows
with every meeting. Anything added to a layout or detail page is multiplied by up
to 30,000 pages.

- `integrations/pagefind-lean.mjs` indexes the extracted PDF text, then removes it
  from the HTML. The browser loads it from the data mirror when needed, so the
  mirror's own GitHub Pages site has to stay online.
- Possible savings: moving scoped component styles into a global stylesheet
  removes the `data-astro-cid-*` attributes (about 50 MB). A `404.html` handler
  could replace the `/vorlage/` redirect pages (about 21 MiB).

## Deployment

[deploy.yml](.github/workflows/deploy.yml) runs on pushes to `main`, on
`syndication-updated` events from the data repository, daily as a fallback, and
manually. It runs the tests, `build:quiet`, `build:verify` and
`test:search-completeness`. Scheduled and data-triggered runs stop early if the
same code and data are already deployed.
