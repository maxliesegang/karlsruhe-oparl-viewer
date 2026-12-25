import {
  findAreas,
  describeUnits,
  filterPlaces,
  kinds,
  roles,
  unitIds,
} from "./places";
import type { MapData, MapPaper, PlaceResult } from "./types/paper-locations";
import type { makeMap } from "./places-map";

export async function initPlaces(root: HTMLElement) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) =>
    root.querySelector<T>("#" + id)!;
  const base = root.dataset.base!;
  const form = root.querySelector("form")!;
  const input = get<HTMLInputElement>("place-query"),
    toggle = get("view-toggle"),
    panel = get("map-panel");
  const heading = get("places-heading"),
    info = get("result-info"),
    items = get("place-items"),
    back = get("back-places");
  const filters = get("place-filters"),
    expand = get("filters-toggle"),
    more = get("show-more"),
    caption = get("map-caption"),
    chips = get("active-filters"),
    filterCount = get("filter-count"),
    reset = get("filters-reset"),
    searchAll = get<HTMLAnchorElement>("search-all");
  const sort = get<HTMLSelectElement>("sort");
  const filterControls = ["stadtteil", "art", "jahr"].map((id) =>
    get<HTMLSelectElement>(id),
  );
  const controls = [...filterControls, sort];
  const pageTitle = document.title;
  const error = get("location-error");
  const showError = (text: string) => {
    error.textContent = text;
    error.hidden = false;
  };
  const fallback =
    "Zahlen bündeln mehrere Orte. Wählen Sie einen Kreis, um mehr zu sehen.";
  let data: MapData;
  try {
    const response = await fetch(base + "orte-index.json");
    if (!response.ok) throw Error();
    data = await response.json();
  } catch {
    panel.hidden = true;
    form.hidden = true;
    heading.textContent = "Orte sind gerade nicht verfügbar.";
    showError(
      "Bitte laden Sie die Seite erneut oder öffnen Sie die Stadtteilübersicht.",
    );
    return;
  }
  let map: Awaited<ReturnType<typeof makeMap>> | undefined;
  let mapPromise: Promise<Awaited<ReturnType<typeof makeMap>>> | undefined;
  let mapFailed = false,
    generation = 0,
    limit = 20;
  let params = new URLSearchParams(location.search);
  const format = new Intl.NumberFormat("de-DE");
  const date = (day: string) => day.split("-").reverse().join(".");
  const label = (n: number, singular: string, plural: string) =>
    format.format(n) + " " + (n === 1 ? singular : plural);
  const count = (n: number) => label(n, "Vorlage", "Vorlagen");
  function element<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text: string,
    cls = "",
  ) {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = cls;
    return node;
  }
  function navigate(next: URLSearchParams, replace = false) {
    clearTimeout(timer);
    const url = new URL(location.href);
    url.search = next.toString();
    url.hash = "";
    if (url.href !== location.href)
      history[replace ? "replaceState" : "pushState"](null, "", url);
    params = next;
    limit = 20;
    render();
  }
  function choose(id: string) {
    const next = new URLSearchParams(params);
    next.delete("vorlage");
    next.set("ort", id);
    navigate(next);
    heading.focus({ preventScroll: true });
    if (panel.hidden) heading.scrollIntoView({ block: "nearest" });
    if (!panel.hidden && matchMedia("(max-width:760px)").matches)
      panel.scrollIntoView({ block: "start" });
  }
  function placeRow(row: PlaceResult) {
    const button = element("button", "", "row");
    button.append(
      element("span", count(row.papers.length), "count"),
      element("strong", row.name),
      element(
        "span",
        [
          kinds[row.kind],
          row.papers[0].date && "zuletzt " + date(row.papers[0].date),
        ]
          .filter(Boolean)
          .join(" · "),
        "sub",
      ),
    );
    button.onclick = () => choose(row.id);
    return button;
  }
  function paperRow(paper: MapPaper) {
    const a = element("a", "", "row");
    a.href = paper.href;
    a.append(
      element("strong", paper.name),
      element(
        "span",
        [date(paper.date), paper.ref].filter(Boolean).join(" · "),
        "sub",
      ),
    );
    return a;
  }
  function renderChips() {
    chips.replaceChildren(
      ...filterControls
        .filter((control) => control.value)
        .map((control) => {
          const text = control.selectedOptions[0].text;
          const button = element("button", text, "chip");
          button.type = "button";
          button.ariaLabel = "Filter entfernen: " + text;
          const cross = element("span", "×", "chip-remove");
          cross.ariaHidden = "true";
          button.append(cross);
          button.onclick = () => {
            control.value = "";
            apply();
            (chips.querySelector("button") ?? expand).focus();
          };
          return button;
        }),
    );
  }
  function setFilters(open: boolean) {
    filters.hidden = !open;
    expand.setAttribute("aria-expanded", String(open));
  }
  let viewport: Set<string> | null = null;
  function render(append = false, moved = false) {
    if (!moved && !append) viewport = null;
    const revision = append || moved ? generation : ++generation;
    const results = filterPlaces(data, params);
    const selected = results.find((r) => r.id === params.get("ort"));
    const paper = data.papers.find((p) => p.id === params.get("vorlage"));
    const found = new Map(results.map((r) => [r.id, r.papers.length]));
    let highlight: string[] = [],
      references: string[] = [];
    if (document.activeElement !== input) input.value = params.get("q") ?? "";
    for (const control of controls)
      control.value = params.get(control.id) ?? "";
    const active = filterControls.filter((c) => c.value).length;
    filterCount.textContent = String(active);
    filterCount.hidden = reset.hidden = !active;
    if (!append && !moved) renderChips();
    panel.hidden = mapFailed || params.get("ansicht") === "liste";
    toggle.textContent = panel.hidden ? "Mit Karte" : "Nur Liste";
    caption.textContent = fallback;
    back.hidden =
      !selected && !paper && !params.get("ort") && !params.get("vorlage");
    back.textContent =
      input.value || active ? "← Zurück zu den Treffern" : "← Alle Orte";
    document.title = selected
      ? selected.name + " | " + pageTitle
      : paper
        ? "Orte zu " + paper.ref + " | GemeinderatsRadar"
        : pageTitle;
    // Many papers have no places yet, so offer the search over all of them.
    const term = selected?.name ?? (paper ? "" : (params.get("q") ?? ""));
    searchAll.hidden = !term;
    searchAll.textContent = "„" + term + "“ in allen Vorlagen suchen →";
    searchAll.href = base + "?" + new URLSearchParams({ q: term });
    let rows: HTMLElement[] = [];
    let total = 0;
    let description = "";
    if (paper) {
      const units = paper.units ?? [];
      highlight = [...new Set([...paper.places, ...units.flatMap(unitIds)])];
      references = highlight.filter((id) => !paper.places.includes(id));
      heading.textContent = "Orte dieser Vorlage";
      rows.push(paperRow(paper));
      if (units.length) {
        for (const { title, unit } of describeUnits(units)) {
          if (title) rows.push(element("h3", title, "group-title"));
          for (const key of Object.keys(roles) as (keyof typeof roles)[]) {
            for (const id of unit[key]) {
              const place = data.places[id];
              if (key === "targets") {
                const target = results.find((r) => r.id === id);
                if (target) rows.push(placeRow(target));
              } else {
                const note = element("div", "", "row reference");
                note.append(
                  element("strong", place.name),
                  element("span", roles[key], "sub"),
                );
                rows.push(note);
              }
            }
          }
        }
      } else
        for (const id of paper.places) {
          const result = results.find((r) => r.id === id);
          if (result) rows.push(placeRow(result));
        }
      description = paper.truncated
        ? "Die Zuordnung ist unvollständig."
        : "Wählen Sie einen Ort für weitere Vorlagen.";
      if (!paper.places.length)
        description =
          "Die Lage wird durch die folgenden Ortsangaben beschrieben.";
      caption.textContent =
        (references.length
          ? "Braun gestrichelt: Orientierung und Grenzen. "
          : "") +
        "Die Karte zeigt die genannten Orte. Der betroffene Bereich kann kleiner sein.";
    } else if (selected) {
      heading.textContent = selected.name;
      highlight = [selected.id];
      description = [kinds[selected.kind], count(selected.papers.length)].join(
        " · ",
      );
      total = selected.papers.length;
      rows = selected.papers.slice(0, limit).map(paperRow);
      caption.textContent =
        selected.precision === "extent"
          ? "Der Verlauf ist vollständig markiert. Oft ist nur ein Abschnitt betroffen."
          : selected.precision === "representative"
            ? "Der Punkt steht für einen größeren Bereich."
            : "Automatisch zugeordneter Ort. Die Fundstellen stehen bei den Vorlagen.";
    } else {
      const shown = viewport
        ? results.filter((row) => viewport!.has(row.id))
        : results;
      total = shown.length;
      heading.textContent = total
        ? label(total, "Ort", "Orte")
        : "Keine Orte gefunden";
      if (!total)
        description =
          "Versuchen Sie einen kürzeren Suchbegriff" +
          (active ? " oder entfernen Sie Filter." : ".");
      else if (!back.hidden)
        description =
          "Dieser Link passt nicht zum aktuellen Datenstand. Hier finden Sie die verfügbaren Orte.";
      if (viewport) {
        heading.textContent = label(total, "Ort", "Orte") + " im Ausschnitt";
        description =
          "Verschieben Sie die Karte oder wählen Sie „Ganz Karlsruhe“.";
      }
      rows = shown.slice(0, limit).map(placeRow);
      const areas = viewport ? [] : findAreas(data, params);
      if (areas.length) {
        if (!total) {
          heading.textContent =
            label(areas.length, "Vorlage", "Vorlagen") + " mit Gebietsbezug";
          description =
            "Öffnen Sie die Vorlage, um die Gebietsgrenzen zu sehen.";
        }
        for (const area of areas) {
          const button = element("button", "", "row");
          button.append(
            element("strong", area.name),
            element("span", "Gebietsbezug · " + area.ref, "sub"),
          );
          button.onclick = () => {
            const next = new URLSearchParams(params);
            next.set("vorlage", area.id);
            navigate(next);
            heading.focus();
          };
          rows.push(button);
        }
      }
    }
    sort.parentElement!.hidden = !!selected || !!paper || total < 2;
    info.hidden = !description;
    info.textContent = description;
    const scrollParent = items.parentElement!;
    items.replaceChildren(...rows);
    more.hidden = total <= limit;
    if (append) {
      (items.children[limit - 20] as HTMLElement)?.focus({
        preventScroll: true,
      });
      return;
    }
    scrollParent.scrollTop = 0;
    if (panel.hidden || moved) return;
    mapPromise ??= import("./places-map").then((mod) =>
      mod.makeMap(get("city-map"), base, data.places, choose, (subset) => {
        if (panel.hidden || params.has("ort") || params.has("vorlage")) return;
        viewport = subset;
        limit = 20;
        render(false, true);
      }),
    );
    mapPromise
      .then((instance) => {
        if (revision !== generation) return;
        map = instance;
        if (map.update(found, highlight, references))
          caption.textContent =
            "Mindestens ein Ort liegt außerhalb des Stadtplans und wird nur in der Liste angezeigt.";
      })
      .catch(() => {
        mapFailed = true;
        panel.hidden = true;
        toggle.hidden = true;
        showError(
          "Die Karte konnte nicht geladen werden. Die Liste ist weiterhin verfügbar.",
        );
      });
  }
  function apply() {
    const next = new URLSearchParams();
    if (input.value.trim()) next.set("q", input.value.trim());
    if (params.get("ansicht")) next.set("ansicht", "liste");
    for (const c of controls) if (c.value) next.set(c.id, c.value);
    navigate(next, true);
  }
  let timer: number;
  input.oninput = () => {
    clearTimeout(timer);
    timer = window.setTimeout(apply, 160);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    clearTimeout(timer);
    apply();
    heading.focus();
  };
  form.onreset = (e) => {
    e.preventDefault();
    clearTimeout(timer);
    for (const c of filterControls) c.value = "";
    apply();
    expand.focus();
  };
  for (const c of controls) c.onchange = apply;
  expand.onclick = () => setFilters(!!filters.hidden);
  more.onclick = () => {
    limit += 20;
    render(true);
  };
  back.onclick = () => {
    const next = new URLSearchParams(params);
    next.delete("ort");
    next.delete("vorlage");
    navigate(next);
    heading.focus({ preventScroll: true });
  };
  toggle.onclick = () => {
    const next = new URLSearchParams(params);
    if (panel.hidden) next.delete("ansicht");
    else next.set("ansicht", "liste");
    navigate(next, true);
  };
  get("city-reset").onclick = () => map?.reset();
  window.addEventListener("popstate", () => {
    clearTimeout(timer);
    params = new URLSearchParams(location.search);
    limit = 20;
    input.value = params.get("q") ?? "";
    render();
  });
  render();
}
