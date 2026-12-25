export type NavigationSection =
  "search" | "places" | "meetings" | "districts" | "submitters" | "watched";

export interface NavigationItem {
  section: NavigationSection;
  label: string;
  path: string;
}

export const primaryNavigation: NavigationItem[] = [
  // Home is the one search-and-browse page; this keeps it in the main menu.
  {
    section: "search",
    label: "Vorlagen",
    path: "",
  },
  {
    section: "meetings",
    label: "Sitzungen",
    path: "sitzungen",
  },
  {
    section: "districts",
    label: "Stadtteile",
    path: "stadtteile",
  },
  { section: "places", label: "Orte", path: "orte" },
  {
    section: "submitters",
    label: "Fraktionen",
    path: "fraktionen",
  },
];

export const utilityNavigation: NavigationItem[] = [
  {
    section: "watched",
    label: "Beobachtet",
    path: "beobachtet",
  },
];
