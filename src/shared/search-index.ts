import {
  getAvailablePaperSubmitters,
  loadMeetings,
  loadOrganizations,
  loadPaperSubmitters,
  resolveConsultations,
  resolveOrganizations,
  resolvePaperSubmitters,
  resolvePaperSummary,
} from "./data";
import { getPaperDetailStaticPaths } from "./paper-detail-paths";
import { derivePaperStatus } from "./paper-status";
import { buildSearchCardView } from "./search-presentation";
import {
  calendarDate,
  committeeKey,
  referenceKey,
  SEARCH_RESULT_BATCH_SIZE,
  type SearchState,
} from "./search-state";
import { getOParlEntityId } from "./utils";

import { publicCommitteeIds } from "./public-consultations";
let promise: ReturnType<typeof buildSearchIndex> | undefined;
async function buildSearchIndex() {
  const [paths, meetings, organizations, submitters, factions] =
    await Promise.all([
      getPaperDetailStaticPaths(),
      loadMeetings(),
      loadOrganizations(),
      loadPaperSubmitters(),
      getAvailablePaperSubmitters(),
    ]);
  const visible = new Set(factions.map((f) => f.id));
  const records = new Map(
    paths.map(({ props: { paper } }, rank) => [
      paper.id,
      {
        rank,
        date: calendarDate(paper.date),
        reference: referenceKey(paper.reference),
        district: paper.stadtteile,
        faction: (submitters.papers[getOParlEntityId(paper.id)] ?? []).filter(
          (id) => visible.has(id),
        ),
        committee: publicCommitteeIds(paper, meetings, organizations),
        type: paper.paperType,
      },
    ]),
  );
  const committees = new Set([...records.values()].flatMap((r) => r.committee));
  // Filters and URLs carry the short key; the registry still supplies names.
  for (const record of records.values())
    record.committee = record.committee.map(committeeKey);
  return {
    records,
    options: {
      district: [
        ...new Set([...records.values()].flatMap((r) => r.district)),
      ].sort(),
      faction: factions.map((f) => ({ value: f.id, label: f.name })),
      committee: [...committees]
        .map((id) => ({
          value: committeeKey(id),
          label: organizations.get(id)!.name,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, "de")),
      type: [...new Set([...records.values()].map((r) => r.type))]
        .filter(Boolean)
        .sort(),
    },
  };
}
/**
 * The first batch of the unfiltered list for one page scope, in the same
 * `changed` order the browser gets from the index.
 */
export async function loadInitialResults(scope: Partial<SearchState>) {
  const [paths, { records }] = await Promise.all([
    getPaperDetailStaticPaths(),
    loadSearchIndex(),
  ]);
  const matches = paths
    .map(({ props: { paper } }) => paper)
    .filter((paper) => {
      const record = records.get(paper.id)!;
      return (["district", "faction"] as const).every(
        (field) => !scope[field] || record[field].includes(scope[field]),
      );
    });
  const cards = await Promise.all(
    matches.slice(0, SEARCH_RESULT_BATCH_SIZE).map(async (paper) => {
      const [organizations, paperSubmitters, consultations, summary] =
        await Promise.all([
          resolveOrganizations(paper),
          resolvePaperSubmitters(paper),
          resolveConsultations(paper),
          resolvePaperSummary(paper),
        ]);
      return {
        reference: paper.routeReference,
        summary: summary?.summary,
        view: buildSearchCardView(
          {
            title: paper.name,
            reference: paper.reference,
            type: paper.paperType,
            date: paper.date,
            modified: paper.modified,
            organizations: organizations.map(({ name }) => name).join(", "),
            submitters: paperSubmitters.map(({ name }) => name).join(", "),
            districts: paper.stadtteile.join(", "),
            status: derivePaperStatus(consultations).label,
          },
          "modified",
        ),
      };
    }),
  );
  return { total: matches.length, cards };
}
export function loadSearchIndex() {
  return (promise ??= buildSearchIndex());
}
