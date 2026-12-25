import type { Paper } from "./types/paper.ts";
import type {
  PaperRelationKind,
  PaperRelations,
} from "./types/paper-relations.ts";
import { getOParlEntityId } from "./utils.ts";

export const PAPER_RELATION_INDEX_VERSION = 1;

export type RelatedPaperGroupKey =
  "origin" | "amendments" | "cites" | "cited-by" | "same-title";

export interface RelatedPaperGroup {
  key: RelatedPaperGroupKey;
  heading: string;
  /** Shown under the heading when the link is weaker than it looks. */
  note?: string;
  papers: Paper[];
}

/** Strongest link first: a paper linked for several reasons is listed once. */
const GROUPS: readonly Omit<RelatedPaperGroup, "papers">[] = [
  { key: "origin", heading: "Bezieht sich auf" },
  { key: "amendments", heading: "Änderungsanträge und Nachträge" },
  { key: "cites", heading: "In den Dokumenten genannt" },
  { key: "cited-by", heading: "Genannt in" },
  {
    key: "same-title",
    heading: "Gleicher Titel",
    note: "Möglicherweise dasselbe Vorhaben. Automatisch am Titel erkannt.",
  },
];

/**
 * Karlsruhe fills OParl's fields the other way round: an Änderungsantrag names the
 * Vorlage it amends as its `subordinatedPaper` (408 of 410 links, Dec 2026). So
 * "subordinated" leads to the original paper, "superordinated" to what was added.
 */
function groupOf(
  paper: Paper,
  related: Paper,
  kinds: readonly PaperRelationKind[],
): RelatedPaperGroupKey | undefined {
  if (kinds.includes("subordinated")) return "origin";
  if (kinds.includes("superordinated")) return "amendments";
  if (kinds.includes("reference-family")) {
    // 2021/0167/1 was added to 2021/0167.
    return related.reference.startsWith(paper.reference + "/")
      ? "amendments"
      : "origin";
  }
  if (kinds.includes("cites")) return "cites";
  if (kinds.includes("cited-by")) return "cited-by";
  return kinds.includes("same-title") ? "same-title" : undefined;
}

/** The links OParl states itself, for a mirror without a usable relation index. */
export function oparlRelations(paper: Paper): PaperRelations {
  const relations: PaperRelations = {};
  const add = (ids: string[] | null | undefined, kind: PaperRelationKind) => {
    for (const id of ids ?? []) {
      (relations[getOParlEntityId(id)] ??= []).push(kind);
    }
  };
  add(paper.superordinatedPaper, "superordinated");
  add(paper.subordinatedPaper, "subordinated");
  return relations;
}

const byReference = (left: Paper, right: Paper): number =>
  left.reference.localeCompare(right.reference, "de", { numeric: true });

const newestFirst = (left: Paper, right: Paper): number =>
  (right.date ?? "").localeCompare(left.date ?? "") || byReference(left, right);

/** Non-empty groups in reading order; each destination page appears once. */
export function groupRelatedPapers(
  paper: Paper,
  relations: PaperRelations,
  papersByRecordId: ReadonlyMap<string, Paper>,
): RelatedPaperGroup[] {
  const papersByGroup = new Map<RelatedPaperGroupKey, Paper[]>();
  for (const [recordId, kinds] of Object.entries(relations)) {
    const related = papersByRecordId.get(recordId);
    const key = related && groupOf(paper, related, kinds);
    if (!key) continue;
    papersByGroup.set(key, [...(papersByGroup.get(key) ?? []), related]);
  }

  const seenRoutes = new Set([paper.routeReference]);
  return GROUPS.flatMap((group) => {
    const papers = (papersByGroup.get(group.key) ?? [])
      .sort(
        group.key === "origin" || group.key === "amendments"
          ? byReference
          : newestFirst,
      )
      .filter(({ routeReference }) => {
        if (seenRoutes.has(routeReference)) return false;
        seenRoutes.add(routeReference);
        return true;
      });
    return papers.length > 0 ? [{ ...group, papers }] : [];
  });
}
