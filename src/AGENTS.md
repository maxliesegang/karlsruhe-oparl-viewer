# Pages

## Routes

File names in `pages/` show most routes. The less obvious ones:

| Route                                    | Content                                               |
| ---------------------------------------- | ----------------------------------------------------- |
| `/`                                      | Paper search                                          |
| `/beobachtet`                            | Watched topics and papers                             |
| `/orte-index.json`, `/orte.geojson`      | Data for `/orte`; the GeoJSON loads only with the map |
| `/vorlagen-stand/[jahr].json`            | Paper states that watched papers are compared with    |
| `/sitzungen`, `/sitzungen/archiv`        | Upcoming meetings; past meetings by year              |
| `/sitzungen/kalender.ics`                | Calendar feed: upcoming meetings and the last 30 days |
| `/sitzungen/kalender/[id].ics`           | One meeting                                           |
| `/suche`, `/vorlagen`, `/vorlagen{year}` | Redirect to `/`                                       |
| `/vorlage/[reference]`                   | Redirects to `/vorlagen/[reference]`                  |
| `/gespeicherte-suchen`                   | Redirects to `/beobachtet`                            |

- A paper's URL uses `reference` with `/` replaced by `-` (`routeReference`).
  Changing this breaks existing links.
- Use `LegacyRedirectPage` for redirects. It sets `noindex`.
- Redirects and pages without prerendered content belong in
  `EXCLUDED_FROM_SITEMAP` in `astro.config.mjs`.
- Keep Markdown files out of `pages/`. Astro would publish them.

## Building pages

- Use `Layout` and `PageContainer`, plus `PaperListPage` with `SearchPanel` for
  paper lists and `FilterSelect` for dropdowns.
- Add `data-pagefind-ignore` to interactive lists. Meeting pages stay out of the
  index, because search and watched topics cover papers only.
- Anything sticky, or reached by an anchor, must clear `--site-header-height`.
- Left-align titles. Use at most one yellow button per view; other actions are
  outlined buttons or links.
- Leave out missing facts and facts already in the title. A meeting at midnight
  has no published time; use `formatMeetingStart`.

## German copy

- Address readers with "Sie".
- Write short, factual sentences and headings that name their content.
- No slogans, rhetorical questions or reassurance.
- Label generated text as "KI".
