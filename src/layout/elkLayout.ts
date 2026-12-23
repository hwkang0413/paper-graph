import type { ELK, ElkNode } from "elkjs/lib/elk-api.js";
import { chooseHiddenEdges, findCrossings } from "./crossings.ts";
import { assignLayers } from "./layers.ts";
import { NODE_HEIGHT, NODE_WIDTH, type GraphLayout, type LayoutEdge, type LayoutInput, type YearBand } from "./types.ts";

/** 연도 눈금을 놓을 자리 */
const AXIS_SPACE = 88;

/** 층은 직접 정하고, 층 안의 순서와 좌표, 선의 경로는 ELK에 맡긴다. */
export async function layoutGraph(elk: Pick<ELK, "layout">, input: LayoutInput): Promise<GraphLayout> {
  const { direction } = input;
  const vertical = direction === "vertical";
  if (input.papers.length === 0) return { direction, width: 0, height: 0, nodes: [], edges: [], bands: [], crossingEdgeIds: [] };

  const { layerOf, years } = assignLayers(input);
  const result = await elk.layout<ElkNode>({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      // 세로 모드는 위가 최신, 가로 모드는 오른쪽이 최신이다.
      "elk.direction": vertical ? "DOWN" : "LEFT",
      "elk.edgeRouting": "ORTHOGONAL",
      // 아래에서 정해 준 좌표의 순서대로 층을 나눈다.
      "elk.layered.layering.strategy": "INTERACTIVE",
      "elk.layered.cycleBreaking.strategy": "INTERACTIVE",
      "elk.separateConnectedComponents": "false",
      "elk.padding": vertical ? `[top=32,left=${AXIS_SPACE},bottom=32,right=32]` : "[top=56,left=32,bottom=32,right=32]",
      "elk.spacing.nodeNode": "28",
      "elk.spacing.edgeNode": "16",
      "elk.spacing.edgeEdge": "10",
      "elk.layered.spacing.nodeNodeBetweenLayers": "56",
      "elk.layered.spacing.edgeNodeBetweenLayers": "18",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "10",
      "elk.layered.thoroughness": String(thoroughness(input.citations.length)),
    },
    children: input.papers.map(({ id }) => {
      const position = layerOf.get(id)! * 1000;
      return { id, width: NODE_WIDTH, height: NODE_HEIGHT, x: vertical ? 0 : -position, y: vertical ? position : 0 };
    }),
    edges: input.citations.map(({ citingId, citedId }, i) => ({ id: String(i), sources: [citingId], targets: [citedId] })),
  });

  const nodes = result.children!.map(({ id, x, y }) => ({ id, x: x!, y: y! }));
  const edges = result.edges!.map((edge): LayoutEdge => {
    const { citingId, citedId } = input.citations[Number(edge.id)]!;
    const points = edge.sections!.flatMap((section) => [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]);
    return { id: `${citingId}>${citedId}`, citingId, citedId, points };
  });
  const [width, height] = [result.width!, result.height!];
  return {
    direction,
    width,
    height,
    nodes,
    edges,
    bands: yearBands(nodes, layerOf, years, vertical, vertical ? height : width),
    crossingEdgeIds: chooseHiddenEdges(findCrossings(edges)).map((i) => edges[i]!.id),
  };
}

/** 교차를 줄이는 시도 횟수. 큰 그래프에서는 늘려도 교차가 거의 줄지 않고 시간만 걸린다. */
function thoroughness(citationCount: number): number {
  if (citationCount <= 150) return 20;
  return citationCount <= 500 ? 7 : 2;
}

function yearBands(nodes: GraphLayout["nodes"], layerOf: Map<string, number>, years: (number | null)[], vertical: boolean, size: number): YearBand[] {
  const ranges = new Map<number | null, YearBand>();
  for (const node of nodes) {
    const year = years[layerOf.get(node.id)!]!;
    const start = vertical ? node.y : node.x;
    const end = start + (vertical ? NODE_HEIGHT : NODE_WIDTH);
    const range = ranges.get(year);
    if (range) {
      range.start = Math.min(range.start, start);
      range.end = Math.max(range.end, end);
    } else ranges.set(year, { year, start, end });
  }
  const bands = [...ranges.values()].sort((a, b) => a.start - b.start);
  const middles = bands.slice(1).map((band, i) => (bands[i]!.end + band.start) / 2);
  return bands.map((band, i) => ({ year: band.year, start: middles[i - 1] ?? 0, end: middles[i] ?? size }));
}
