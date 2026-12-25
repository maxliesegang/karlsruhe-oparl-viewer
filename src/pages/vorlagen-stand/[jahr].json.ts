import type { APIRoute } from "astro";
import { resolveConsultations } from "../../shared/data";
import { getPaperDetailStaticPaths } from "../../shared/paper-detail-paths";
import {
  buildPaperState,
  paperStateShard,
  type PaperState,
} from "../../shared/paper-state";

interface Props {
  states: Record<string, PaperState>;
}

/** The current state of every paper, so watched ones can be compared to it. */
export async function getStaticPaths() {
  const shards = new Map<string, Props["states"]>();
  for (const { props } of await getPaperDetailStaticPaths()) {
    const { paper } = props;
    const jahr = paperStateShard(paper.routeReference);
    if (!shards.has(jahr)) shards.set(jahr, {});
    shards.get(jahr)![paper.routeReference] = buildPaperState(
      paper,
      await resolveConsultations(paper),
    );
  }
  return [...shards].map(([jahr, states]) => ({
    params: { jahr },
    props: { states },
  }));
}

export const GET: APIRoute<Props> = ({ props }) => Response.json(props.states);
