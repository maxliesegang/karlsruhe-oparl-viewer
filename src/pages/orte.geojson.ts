import { loadGeometry } from "../shared/places-data";
export async function GET() {
  return Response.json(
    (await loadGeometry()) ?? { type: "FeatureCollection", features: [] },
    { headers: { "Content-Type": "application/geo+json" } },
  );
}
