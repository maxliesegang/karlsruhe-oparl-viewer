import type {
  MapData,
  MapPaper,
  PlaceResult,
  Unit,
} from "./types/paper-locations.ts";

export const kinds: Record<string, string> = {
  street: "Straße",
  address: "Adresse",
  building: "Gebäude",
  school: "Schule",
  place: "Sonstiger Ort",
  square: "Platz",
  park: "Grünanlage",
  transit: "Haltestelle",
  water: "Gewässer",
};
export const forms: Record<Unit["form"], string> = {
  site: "Standort",
  segment: "Abschnitt",
  area: "Gebiet",
  district: "Stadtteil",
  citywide: "Stadtweit",
  unknown: "Ortsbezug",
};
export const roles = {
  targets: "Betroffen",
  boundaries: "Gebietsgrenzen",
  endpoints: "Abschnittsgrenzen",
  locators: "Zur Orientierung",
} as const;
export function unitIds(unit: Unit) {
  return [
    ...unit.targets,
    ...unit.boundaries,
    ...unit.endpoints,
    ...unit.locators,
  ];
}
/**
 * Units as the reader should see them. Sites that only name one place need no
 * "Standort 1, Standort 2 …" of their own, so they share one untitled group.
 * The others get a title, numbered when a form occurs more than once.
 */
export function describeUnits(units: Unit[]): { title: string; unit: Unit }[] {
  const single = (unit: Unit) =>
    unit.form === "site" &&
    unit.targets.length === 1 &&
    unitIds(unit).length === 1;
  const sites = [
    ...new Set(units.filter(single).flatMap((unit) => unit.targets)),
  ];
  const rest = units.filter((unit) => !single(unit) && unitIds(unit).length);
  const groups = rest.map((unit) => {
    const same = rest.filter((other) => other.form === unit.form);
    const number = same.length > 1 ? " " + (same.indexOf(unit) + 1) : "";
    return {
      title: unit.form === "unknown" ? "" : forms[unit.form] + number,
      unit,
    };
  });
  if (!sites.length) return groups;
  const unit: Unit = {
    form: "site",
    targets: sites,
    boundaries: [],
    endpoints: [],
    locators: [],
  };
  return [{ title: rest.length ? "Einzelne Orte" : "", unit }, ...groups];
}
/** Values of the `zeitraum` parameter. The empty one is the default. */
export const periods = [
  {
    value: "",
    label: "12 Monate",
    phrase: "in den letzten 12 Monaten",
    years: 1,
  },
  {
    value: "5-jahre",
    label: "5 Jahre",
    phrase: "in den letzten 5 Jahren",
    years: 5,
  },
  { value: "alle", label: "Alle", phrase: "", years: 0 },
] as const;
export function findPeriod(value: string | null) {
  return periods.find((period) => period.value === value) ?? periods[0];
}
/** First day (YYYY-MM-DD) of a period that ends today, or "" for all papers. */
export function periodStart(years: number, today: string) {
  return years ? Number(today.slice(0, 4)) - years + today.slice(4) : "";
}
export function normalize(value: string) {
  return value
    .toLocaleLowerCase("de")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/str\.(?=\s|$)/g, "strasse")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
/** `since` drops papers before that day, and those without a date. */
export function filterPlaces(
  data: MapData,
  params: URLSearchParams,
  since = "",
) {
  const query = normalize(params.get("q") ?? "");
  const words = query.split(" ");
  const kind = params.get("art"),
    district = params.get("stadtteil");
  const results = new Map<string, PlaceResult>();
  for (const paper of data.papers) {
    if (paper.date < since || (district && !paper.districts.includes(district)))
      continue;
    const title = query ? normalize(paper.name + " " + paper.ref) : "";
    for (const id of paper.places) {
      const place = data.places[id];
      if (!place || (kind && place.kind !== kind)) continue;
      const name = normalize(place.name);
      if (!words.every((word) => name.includes(word) || title.includes(word)))
        continue;
      const row: PlaceResult = results.get(id) ?? { ...place, id, papers: [] };
      row.papers.push(paper);
      results.set(id, row);
    }
  }
  const score = (r: PlaceResult) =>
    !query
      ? 0
      : normalize(r.name) === query
        ? 3
        : normalize(r.name).startsWith(query)
          ? 2
          : normalize(r.name).includes(query)
            ? 1
            : 0;
  const order = params.get("sort");
  const compare = (a: MapPaper, b: MapPaper) =>
    b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
  for (const row of results.values()) row.papers.sort(compare);
  return [...results.values()].sort(
    (a, b) =>
      score(b) - score(a) ||
      (order === "anzahl"
        ? b.papers.length - a.papers.length
        : order === "name"
          ? 0
          : compare(a.papers[0], b.papers[0])) ||
      a.name.localeCompare(b.name, "de"),
  );
}

// A planning area can have boundaries and no named target at all. Make these
// papers findable by title/reference without attributing them to the streets.
export function findAreas(data: MapData, params: URLSearchParams, since = "") {
  const q = normalize(params.get("q") ?? "");
  if (!q || params.get("art")) return [];
  const district = params.get("stadtteil");
  return data.papers.filter((p) => {
    if (
      p.places.length ||
      !p.units?.length ||
      p.date < since ||
      (district && !p.districts.includes(district))
    )
      return false;
    const title = normalize(p.name + " " + p.ref);
    return q.split(" ").every((word) => title.includes(word));
  });
}
