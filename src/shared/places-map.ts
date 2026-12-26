import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { FeatureCollection } from "geojson";
import { kinds } from "./places";
import type { Place } from "./types/paper-locations";
type Road = [string, number[]];
type Background = {
  layers: Record<"green" | "water" | "river" | "main" | "road", Road[]> & {
    labels: [string, number, number][];
  };
};
/** Zoom and centre, as kept in the `karte` parameter. */
export type View = { zoom: number; lat: number; lng: number };
/** Tells whether a place lies in the visible part of the map. */
export type InView = (id: string) => boolean;
type Shape = { layer: L.GeoJSON; bounds: L.LatLngBounds; center: L.LatLng };

// Project the static street network once. Only paint paths intersecting the
// current viewport. This layer has no external tiles, cookies or location requests.
function drawBackground(map: L.Map, { layers }: Background) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "leaflet-zoom-hide";
  canvas.style.cssText = "position:absolute;pointer-events:none";
  map.getPane("tilePane")!.append(canvas);
  const order = ["green", "water", "river", "road", "main"] as const;
  const paths = order.map((key) =>
    layers[key].map(([label, xy]) => {
      const points: L.Point[] = [];
      const box = L.bounds([]);
      for (let i = 0; i < xy.length; i += 2) {
        const p = map.project([xy[i + 1] / 1e5, xy[i] / 1e5], 18);
        box.extend(p);
        points.push(p);
      }
      return { label, points, box };
    }),
  );
  function paint() {
    const size = map.getSize(),
      zoom = map.getZoom();
    const origin = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, origin);
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size.x * ratio;
    canvas.height = size.y * ratio;
    canvas.style.width = size.x + "px";
    canvas.style.height = size.y + "px";
    const ctx = canvas.getContext("2d")!;
    ctx.scale(ratio, ratio);
    const scale = map.getZoomScale(zoom, 18),
      offset = map.getPixelBounds().min!;
    const viewport = L.bounds(
      offset.divideBy(scale),
      offset.add(size).divideBy(scale),
    );
    const streets: [string, L.Point][] = [];
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const [i, key] of order.entries()) {
      if (zoom < 12 && key === "road") continue;
      ctx.fillStyle = key === "green" ? "#d4e7d2" : "#aad4e8";
      ctx.strokeStyle =
        key === "river" ? "#99cce4" : key === "main" ? "#e4c793" : "#fff";
      ctx.lineWidth =
        key === "river"
          ? Math.min(54, Math.max(1, 2 ** (zoom - 10)))
          : key === "main"
            ? Math.min(12, Math.max(1, 2 ** (zoom - 12)))
            : Math.min(9, Math.max(1, 2 ** (zoom - 13)));
      const fill = key === "green" || key === "water";
      ctx.beginPath();
      for (const { points, label, box } of paths[i]) {
        if (!viewport.intersects(box)) continue;
        if (fill) ctx.beginPath();
        ctx.moveTo(
          points[0].x * scale - offset.x,
          points[0].y * scale - offset.y,
        );
        for (let j = 1; j < points.length; j++)
          ctx.lineTo(
            points[j].x * scale - offset.x,
            points[j].y * scale - offset.y,
          );
        if (fill) ctx.fill();
        if (zoom >= 15 && label && (key === "road" || key === "main"))
          streets.push([
            label,
            points[Math.floor(points.length / 2)]
              .multiplyBy(scale)
              .subtract(offset),
          ]);
      }
      if (!fill) ctx.stroke();
    }
    const occupied: L.Bounds[] = [];
    const seen = new Set<string>();
    function write(name: string, p: L.Point, street = false) {
      if (seen.has(name) || p.x < 0 || p.y < 0 || p.x > size.x || p.y > size.y)
        return;
      ctx.font = street ? "12px system-ui" : "600 13px system-ui";
      const gap = L.point(ctx.measureText(name).width / 2 + 6, 10),
        box = L.bounds(p.subtract(gap), p.add(gap));
      if (occupied.some((b) => b.intersects(box))) return;
      seen.add(name);
      occupied.push(box);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeStyle = "#ffffffed";
      ctx.lineWidth = 3.5;
      ctx.strokeText(name, p.x, p.y);
      ctx.fillStyle = street ? "#606871" : "#41525c";
      ctx.fillText(name, p.x, p.y);
    }
    for (const [name, x, y] of layers.labels)
      write(name, map.latLngToContainerPoint([y, x]));
    for (const [name, p] of streets.reverse()) write(name, p, true);
  }
  map.on("moveend resize", paint);
  paint();
}

const TIP_NAMES = 5;
/** Below this zoom a selected place is too small to make out. */
const PLACE_ZOOM = 14;

type Papers = Map<string, string[]>;

function countPapers(group: string[], papers: Papers) {
  return new Set(group.flatMap((id) => papers.get(id) ?? [])).size;
}

const papersLabel = (n: number) => n + (n === 1 ? " Vorlage" : " Vorlagen");

function topPlaces(group: string[], papers: Papers) {
  // A lone "und 1 weiterer" would take the line the name itself fits on.
  const shown = group.length === TIP_NAMES + 1 ? group.length : TIP_NAMES;
  const count = (id: string) => papers.get(id)?.length ?? 0;
  return [...group].sort((a, b) => count(b) - count(a)).slice(0, shown);
}

/** What a dot stands for: one place, or the most discussed ones of a group. */
function describeDot(
  group: string[],
  places: Record<string, Place>,
  papers: Papers,
) {
  const tip = document.createElement("div");
  const line = (text: string, cls = "") => {
    const node = document.createElement("div");
    node.textContent = text;
    node.className = cls;
    tip.append(node);
  };
  const total = papersLabel(countPapers(group, papers));
  if (group.length === 1) {
    const place = places[group[0]];
    line(place.name, "tip-title");
    line([kinds[place.kind], total].filter(Boolean).join(" · "));
    return tip;
  }
  const shown = topPlaces(group, papers);
  line(`${group.length} Orte · ${total}`, "tip-title");
  for (const id of shown) line(places[id].name);
  if (group.length > shown.length)
    line(`und ${group.length - shown.length} weitere`);
  return tip;
}

export async function makeMap(
  container: HTMLElement,
  base: string,
  places: Record<string, Place>,
  on: {
    select: (id: string) => void;
    /** `inView` is null while all results are visible. `view` is only passed
     * when the reader moved the map, not when the page did. */
    move: (inView: InView | null, view?: View) => void;
    /** The places under the pointer, or none. */
    hover: (ids: string[]) => void;
  },
) {
  async function local<T>(path: string): Promise<T> {
    const response = await fetch(base + path);
    if (!response.ok) throw Error(path);
    return response.json();
  }
  const [geo, streets] = await Promise.all([
    local<FeatureCollection>("orte.geojson"),
    local<Background>("stadtplan.json"),
  ]);
  if (!geo.features.length) throw Error("Missing geometry");
  const map = L.map(container, {
    minZoom: 10,
    zoomSnap: 0.25,
    maxZoom: 18,
    zoomControl: false,
    attributionControl: false,
    scrollWheelZoom: false,
    zoomAnimation: false,
    maxBounds: [
      [48.91, 8.19],
      [49.145, 8.64],
    ],
  });
  L.control
    .zoom({ zoomInTitle: "Vergrößern", zoomOutTitle: "Verkleinern" })
    .addTo(map);
  L.control.scale({ imperial: false }).addTo(map);
  const markers = L.layerGroup().addTo(map);
  // Above the dots, so that a selected place is not covered by its neighbours.
  map.createPane("shapes").style.zIndex = "620";
  const renderer = L.svg({ pane: "shapes" });
  const selection = L.layerGroup().addTo(map);
  const preview = L.layerGroup().addTo(map);
  const shapes = new Map<string, Shape>();
  const all = L.latLngBounds([]);
  for (const feature of geo.features) {
    const id = String(feature.id);
    if (!places[id]) continue;
    const path = { pane: "shapes", renderer };
    const layer = L.geoJSON(feature, {
      ...path,
      pointToLayer: (_, p) => L.circleMarker(p, { ...path, radius: 8 }),
    });
    const bounds = layer.getBounds();
    // Some named institutions have an OSM representative outside the city.
    // Keep their papers searchable without zooming out to a remote campus.
    if (
      !bounds.isValid() ||
      !L.latLngBounds([48.936, 8.245], [49.12, 8.57]).contains(
        bounds.getCenter(),
      )
    )
      continue;
    all.extend(bounds);
    shapes.set(id, { layer, bounds, center: bounds.getCenter() });
  }
  const fit = (bounds: L.LatLngBounds, maxZoom = 16) => {
    if (bounds.isValid())
      map.fitBounds(bounds, { padding: [26, 36], maxZoom, animate: false });
  };
  fit(all);
  drawBackground(map, streets);
  const touch = matchMedia("(hover: none)").matches;
  // Along the lower edge of the map, so it never covers the controls or gets
  // cut off the way a popup beside the dot would on a phone.
  const sheet = document.createElement("div");
  sheet.className = "place-sheet";
  sheet.hidden = true;
  sheet.setAttribute("role", "group");
  L.DomEvent.disableClickPropagation(sheet);
  L.DomEvent.disableScrollPropagation(sheet);
  container.append(sheet);
  const closeSheet = () => {
    sheet.hidden = true;
  };
  function openSheet(title: string, ids: string[], zoomIn?: () => void) {
    const add = (text: string, action: () => void, cls: string) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.className = cls;
      button.addEventListener("click", () => {
        closeSheet();
        action();
      });
      sheet.append(button);
      return button;
    };
    const heading = document.createElement("strong");
    heading.textContent = title;
    sheet.replaceChildren(heading);
    sheet.ariaLabel = title;
    add("×", () => {}, "sheet-close").ariaLabel = "Schließen";
    for (const id of ids)
      add(places[id].name, () => on.select(id), "sheet-place");
    if (zoomIn) add("Vergrößern", zoomIn, "sheet-zoom");
    sheet.hidden = false;
    sheet.scrollTop = 0;
  }
  map.on("click", closeSheet);
  let papers: Papers = new Map(),
    focus: string[] = [],
    context = new Set<string>(),
    linked: string | null = null,
    fitting = false;
  const dots = new Map<string, HTMLElement>();

  function renderSelection() {
    selection.clearLayers();
    for (const id of focus) {
      const item = shapes.get(id);
      if (!item) continue;
      const indirect = context.has(id);
      item.layer.setStyle({
        color: indirect ? "#73511e" : "#0057ae",
        fillColor: indirect ? "#fff" : "#ffce17",
        weight: indirect ? 3 : 5,
        opacity: 0.94,
        fillOpacity: 0.9,
        dashArray: indirect ? "6 6" : undefined,
      });
      const label = document.createElement("span");
      label.textContent = places[id].name;
      item.layer.unbindTooltip().bindTooltip(label, {
        permanent: focus.length === 1,
        direction: "top",
        offset: [0, -9],
      });
      selection.addLayer(item.layer);
    }
  }

  function zoomTo(group: string[]) {
    const bounds = L.latLngBounds(group.map((id) => shapes.get(id)!.center));
    const zoom = map.getZoom();
    // Close neighbours would otherwise jump straight to an almost empty map.
    const limit = zoom < 16 ? 16 : 18;
    const target = Math.min(
      limit,
      Math.max(zoom + 1, map.getBoundsZoom(bounds, false, L.point(60, 60))),
    );
    map.setView(bounds.getCenter(), target, { animate: false });
  }

  function renderDots() {
    markers.clearLayers();
    dots.clear();
    const groups = new Map<string, string[]>(),
      zoom = map.getZoom();
    for (const id of papers.keys()) {
      const shape = shapes.get(id);
      if (!shape || focus.includes(id)) continue;
      const pt = map.project(shape.center);
      const cell = zoom >= 17 ? 34 : zoom >= 14 ? 54 : 76;
      const key = Math.floor(pt.x / cell) + "/" + Math.floor(pt.y / cell);
      const group = groups.get(key) ?? [];
      group.push(id);
      groups.set(key, group);
    }
    const size = map.getSize();
    const spots = [...groups.values()]
      .map((group) => {
        const point = L.latLngBounds(
          group.map((id) => shapes.get(id)!.center),
        ).getCenter();
        return { group, point, at: map.latLngToContainerPoint(point) };
      })
      .filter(({ point }) => map.getBounds().pad(0.1).contains(point))
      // The order in which the Tab key reaches the dots.
      .sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x);
    for (const { group, point, at } of spots) {
      const multiple = group.length > 1;
      const total = countPapers(group, papers);
      const width =
        total === 1 && !multiple
          ? 16
          : Math.round(Math.min(42, 20 + 4 * Math.log2(total + 1)));
      const dot = document.createElement("span");
      dot.className = "place-dot" + (multiple ? " bundle" : "");
      dot.style.width = dot.style.height = width + "px";
      if (total > 1 || multiple) dot.textContent = String(total);
      const hit = Math.max(28, width);
      const marker = L.marker(point, {
        icon: L.divIcon({
          className: "place-marker" + (focus.length ? " muted" : ""),
          html: dot,
          iconSize: [hit, hit],
        }),
        // Moving the map on focus would redraw the dots and lose the focus.
        autoPanOnFocus: false,
        keyboard: at.x > 0 && at.y > 0 && at.x < size.x && at.y < size.y,
      });
      // Opens towards the middle of the map, shifted away from its upper and
      // lower edge, which would cut the names off.
      const room = 82;
      const shift =
        Math.max(0, room - at.y) - Math.max(0, at.y + room - size.y);
      if (!touch)
        marker.bindTooltip(describeDot(group, places, papers), {
          direction: "auto",
          className: "place-tip",
          offset: [hit / 2, shift],
        });
      const activate = (byKeyboard: boolean) => {
        if (!multiple) {
          on.select(group[0]);
          return;
        }
        const zoomIn = () => {
          zoomTo(group);
          // The dot is gone after zooming. The next Tab reaches the new ones.
          if (byKeyboard) container.focus({ preventScroll: true });
        };
        // Without a pointer to hover with, a tap names the places first. At the
        // closest zoom the list is the only way to tell them apart.
        const canZoom = map.getZoom() < 18;
        if (canZoom && (!touch || byKeyboard)) {
          zoomIn();
          return;
        }
        openSheet(
          group.length + " Orte",
          canZoom ? topPlaces(group, papers) : group,
          canZoom ? zoomIn : undefined,
        );
        if (byKeyboard)
          sheet.querySelector<HTMLElement>(".sheet-place")?.focus();
      };
      marker.on("click", () => activate(false));
      marker.on("mouseover", () => on.hover(group));
      marker.on("mouseout", () => on.hover([]));
      markers.addLayer(marker);
      const node = marker.getElement()!;
      node.ariaLabel = multiple
        ? `${group.length} Orte, ${papersLabel(total)}, vergrößern`
        : `${places[group[0]].name}, ${papersLabel(total)}`;
      node.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        activate(true);
      });
      for (const id of group) dots.set(id, node);
    }
    markLinked();
  }

  /** Shows on the map where the place under the pointer in the list is. */
  function markLinked() {
    preview.clearLayers();
    for (const node of dots.values()) node.classList.remove("linked");
    if (!linked || focus.includes(linked)) return;
    dots.get(linked)?.classList.add("linked");
    const shape = shapes.get(linked);
    // Points already have a dot. Lines show their course as well.
    if (
      !shape ||
      shape.bounds.getNorthEast().equals(shape.bounds.getSouthWest())
    )
      return;
    shape.layer.unbindTooltip().setStyle({
      color: "#0057ae",
      weight: 5,
      opacity: 0.8,
      dashArray: undefined,
    });
    preview.addLayer(shape.layer);
  }

  const currentView = (): View => {
    const { lat, lng } = map.getCenter();
    return { zoom: map.getZoom(), lat, lng };
  };
  function report(moved: boolean) {
    const area = map.getBounds();
    const inView: InView = (id) => {
      const shape = shapes.get(id);
      return !!shape && area.intersects(shape.bounds);
    };
    const complete = [...papers.keys()].every((id) => {
      const shape = shapes.get(id);
      return !shape || area.contains(shape.bounds);
    });
    on.move(complete ? null : inView, moved ? currentView() : undefined);
  }
  /** Moves the map without reporting it as something the reader did. */
  function quietly(action: () => void) {
    fitting = true;
    action();
    fitting = false;
  }
  map.on("moveend", () => {
    if (fitting) return;
    closeSheet();
    renderDots();
    if (!focus.length) report(true);
  });
  // The wheel scrolls the page until the map has been clicked or focused.
  map.on("focus", () => map.scrollWheelZoom.enable());
  map.on("blur", () => map.scrollWheelZoom.disable());
  new ResizeObserver(() => {
    if (!container.clientWidth) return;
    quietly(() => map.invalidateSize());
    renderDots();
    if (!focus.length) report(false);
  }).observe(container);
  return {
    reset() {
      quietly(() => fit(all));
      closeSheet();
      renderDots();
      if (!focus.length) report(false);
    },
    link(id: string | null) {
      linked = id;
      markLinked();
    },
    /** Returns whether a highlighted place has no position on the map. */
    update(next: {
      papers: Papers;
      focus: string[];
      references: string[];
      view?: View;
    }) {
      papers = next.papers;
      focus = next.focus;
      context = new Set(next.references);
      linked = null;
      closeSheet();
      quietly(() => {
        map.invalidateSize();
        const bounds = L.latLngBounds([]);
        for (const id of focus.length ? focus : papers.keys()) {
          const shape = shapes.get(id);
          if (shape) bounds.extend(shape.bounds);
        }
        if (!focus.length && next.view) {
          const { lat, lng, zoom } = next.view;
          map.setView([lat, lng], zoom, { animate: false });
          return;
        }
        // Choosing a dot that is easy to see should not move the map.
        if (
          focus.length === 1 &&
          bounds.isValid() &&
          map.getZoom() >= PLACE_ZOOM &&
          map.getBounds().contains(bounds)
        )
          return;
        fit(
          bounds,
          focus.length === 1 && places[focus[0]]?.precision === "representative"
            ? PLACE_ZOOM
            : 16,
        );
      });
      preview.clearLayers();
      renderSelection();
      renderDots();
      if (!focus.length) report(false);
      return focus.some((id) => !shapes.has(id));
    },
  };
}
