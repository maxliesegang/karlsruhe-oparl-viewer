import { dataSource } from "./data-source";
import { memoizeAsync } from "./async-utils";
import { getPaperDetailStaticPaths } from "./paper-detail-paths";
import { getOParlEntityId, buildPaperDetailUrl } from "./utils";
import { checkLocationData, type LocationData } from "./places-contract";
import type { MapData, MapPaper } from "./types/paper-locations";

// Places are an extra. Broken or newer files must not hold back the papers, so
// the site is then built without places. GitHub shows the warning on the run.
const loadLocationData = memoizeAsync(
  async (): Promise<LocationData | undefined> => {
    try {
      const [index, indexSchema, geometry, geometrySchema] = await Promise.all([
        dataSource.loadOptionalObject("paper-orte"),
        dataSource.loadOptionalObject("schemas/paper-orte.schema"),
        dataSource.loadOptionalObject("orte", ".geojson"),
        dataSource.loadOptionalObject("schemas/orte.schema"),
      ]);
      return checkLocationData(index, indexSchema, geometry, geometrySchema);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(
        (process.env.GITHUB_ACTIONS ? "::warning::" : "[orte] ") +
          "Building without places: " +
          reason.replace(/\s+/g, " "),
      );
    }
  },
);
export const loadLocationIndex = async () => (await loadLocationData())?.index;
export const loadGeometry = async () => (await loadLocationData())?.geometry;

// Use the exact same winner for colliding reference slugs as the detail routes.
export const loadMapData = memoizeAsync(async (): Promise<MapData> => {
  const index = await loadLocationIndex();
  const papers: MapPaper[] = [];
  if (!index) return { places: {}, papers };
  for (const {
    props: { paper },
  } of await getPaperDetailStaticPaths()) {
    const id = getOParlEntityId(paper.id);
    const places = index.papers[id]?.map((link) => link.place) ?? [];
    const units = index.spatial?.[id]?.units;
    if (!places.length && !units?.length) continue;
    papers.push({
      id,
      places,
      ref: paper.reference,
      name: paper.name,
      date: paper.date?.slice(0, 10) ?? "",
      districts: paper.stadtteile,
      href: buildPaperDetailUrl(import.meta.env.BASE_URL, paper.routeReference),
      units,
      truncated: index.coverage[id]?.truncated,
    });
  }
  return { places: index.places, papers };
});
