export interface Place {
  name: string;
  kind: string;
  precision: "site" | "address" | "extent" | "representative";
}
export interface Evidence {
  place: string;
  quote: string;
  file?: string;
  page?: number;
}
export interface PlaceLink extends Evidence {
  basis: "title" | "model";
}
export interface Unit {
  form: "site" | "segment" | "area" | "district" | "citywide" | "unknown";
  targets: string[];
  boundaries: string[];
  endpoints: string[];
  locators: string[];
}
export interface LocationIndex {
  version: number;
  places: Record<string, Place>;
  papers: Record<string, PlaceLink[]>;
  coverage: Record<string, { status: string; truncated?: boolean }>;
  spatial?: Record<string, { units: Unit[]; references: Evidence[] }>;
}
export interface MapPaper {
  id: string;
  ref: string;
  href: string;
  name: string;
  date: string;
  places: string[];
  districts: string[];
  units?: Unit[];
  truncated?: boolean;
}
export interface MapData {
  places: Record<string, Place>;
  papers: MapPaper[];
}
export interface PlaceResult extends Place {
  id: string;
  papers: MapPaper[];
}
