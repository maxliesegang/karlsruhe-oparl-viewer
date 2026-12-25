import type { FeatureCollection } from "geojson";
import type { LocationIndex } from "./types/paper-locations.ts";
import { unitIds } from "./places.ts";
import { checkPublishedData } from "./published-data.ts";

export const LOCATION_DATA_VERSION = 4;

export interface LocationData {
  index: LocationIndex;
  geometry: FeatureCollection;
}

/** Throws unless both files are valid and every place they mention exists. */
export function checkLocationData(
  index: unknown,
  indexSchema: unknown,
  geometry: unknown,
  geometrySchema: unknown,
): LocationData {
  checkPublishedData(
    "paper-orte.json",
    index,
    indexSchema,
    LOCATION_DATA_VERSION,
  );
  checkPublishedData(
    "orte.geojson",
    geometry,
    geometrySchema,
    LOCATION_DATA_VERSION,
  );
  const data = { index, geometry } as LocationData;
  const { places, papers, spatial = {} } = data.index;
  const shapes = new Set(data.geometry.features.map((f) => f.id));
  for (const id of Object.keys(places))
    if (!shapes.has(id)) throw Error("No geometry for place " + id);
  const used = [
    ...Object.values(papers).flatMap((links) => links.map((l) => l.place)),
    ...Object.values(spatial).flatMap((scope) => [
      ...scope.units.flatMap(unitIds),
      ...scope.references.map((r) => r.place),
    ]),
  ];
  for (const id of used)
    if (!Object.hasOwn(places, id)) throw Error("Unknown place " + id);
  return data;
}
