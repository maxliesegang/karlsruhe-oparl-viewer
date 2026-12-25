import { Ajv2020 } from "ajv/dist/2020.js";
import type { FeatureCollection } from "geojson";
import type { LocationIndex } from "./types/paper-locations.ts";
import { unitIds } from "./places.ts";

export const LOCATION_DATA_VERSION = 4;

export interface LocationData {
  index: LocationIndex;
  geometry: FeatureCollection;
}

function checkSchema(name: string, value: unknown, schema: unknown) {
  if (!value) throw Error(name + " is missing");
  const { version } = value as { version?: unknown };
  if (version !== LOCATION_DATA_VERSION)
    throw Error(
      `${name} has version ${version}, expected ${LOCATION_DATA_VERSION}`,
    );
  if (!schema) throw Error("The schema for " + name + " is missing");
  const validate = new Ajv2020().compile(schema as object);
  if (!validate(value))
    throw Error(
      "Invalid " + name + ": " + JSON.stringify(validate.errors).slice(0, 500),
    );
}

/** Throws unless both files are valid and every place they mention exists. */
export function checkLocationData(
  index: unknown,
  indexSchema: unknown,
  geometry: unknown,
  geometrySchema: unknown,
): LocationData {
  checkSchema("paper-orte.json", index, indexSchema);
  checkSchema("orte.geojson", geometry, geometrySchema);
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
