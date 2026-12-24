/**
 * Papers modified on this date had their `modified` field set during a bulk import,
 * so we use the paper's own `date` field to determine the relevant year instead.
 */
export const BULK_MODIFIED_DATE = "2025-03-03";

/**
 * Published root of the syndication mirror. It is a separate GitHub Pages site
 * on the same origin as the viewer, which is what lets the browser fetch
 * extracted PDF text at runtime instead of us shipping ~276 MB of it in `dist/`
 * (see `src/shared/file-text-loader.ts`). It also serves `Access-Control-Allow-Origin: *`,
 * so the same fetch works from the dev server.
 */
export const SYNDICATION_BASE_URL =
  "https://maxliesegang.github.io/karlsruhe-oparl-syndication/";

/**
 * The city's own Ratsinformationssystem. Its meeting pages are `termin-{id}`,
 * where the id is the same one the OParl meeting URL ends in.
 */
export const OFFICIAL_RIS_BASE_URL =
  "https://sitzungskalender.karlsruhe.de/db/ratsinformation/";

/**
 * Every date the site prints or groups by is Karlsruhe wall-clock time. CI
 * builds in UTC, so a formatter without this zone shows meetings one or two
 * hours early.
 */
export const COUNCIL_TIME_ZONE = "Europe/Berlin";

/** The Gemeinderat itself, as opposed to its committees. */
export const COUNCIL_ORGANIZATION_ID =
  "https://web2.karlsruhe.de/ris/oparl/bodies/0001/organizations/gr/32130";

/** Public place to report errors in the site or its data. */
export const ISSUES_URL =
  "https://github.com/maxliesegang/karlsruhe-oparl-viewer/issues";
