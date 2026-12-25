// Download the query in karlsruhe-map.overpass as JSON, then pass its filename.
// Only this maintenance step touches Overpass. The build and browser work offline.
import { readFileSync, writeFileSync } from "node:fs";
const snapshot = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (snapshot.remark || snapshot.elements.length < 10000)
  throw Error(snapshot.remark || "Incomplete OSM snapshot");
const layers = {
  green: [],
  water: [],
  river: [],
  road: [],
  main: [],
  labels: [],
};
for (const { type, tags, lat, lon, geometry } of snapshot.elements) {
  if (type === "node") {
    if (tags.name) layers.labels.push([tags.name, lon, lat]);
    continue;
  }
  if (!geometry?.length) continue;
  const path = [];
  for (const p of geometry) {
    const x = Math.round(p.lon * 1e5),
      y = Math.round(p.lat * 1e5);
    if (x !== path.at(-2) || y !== path.at(-1)) path.push(x, y);
  }
  if (path.length < 4) continue;
  if (tags.highway) {
    const major = /^(primary|secondary|motorway|trunk|tertiary)$/.test(
      tags.highway,
    );
    layers[major ? "main" : "road"].push([tags.name || "", path]);
  } else if (tags.waterway === "river") layers.river.push(["", path]);
  else if (path[0] === path.at(-2) && path[1] === path.at(-1))
    layers[tags.natural === "water" ? "water" : "green"].push(["", path]);
}
writeFileSync(
  "public/stadtplan.json",
  JSON.stringify({
    attribution: "© OpenStreetMap contributors",
    license: "https://opendatacommons.org/licenses/odbl/1-0/",
    date: snapshot.osm3s.timestamp_osm_base,
    layers,
  }) + "\n",
);
