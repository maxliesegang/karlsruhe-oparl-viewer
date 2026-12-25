import { loadMapData } from "../shared/places-data";
export async function GET() {
  return Response.json(await loadMapData());
}
