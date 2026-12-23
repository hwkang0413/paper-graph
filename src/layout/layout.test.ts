import ELK from "elkjs/lib/elk.bundled.js";
import { describe, expect, test } from "vitest";
import { chooseHiddenEdges, findCrossings } from "./crossings.ts";
import { layoutGraph } from "./elkLayout.ts";
import { assignLayers } from "./layers.ts";
import { NODE_HEIGHT, NODE_WIDTH, type Direction, type GraphLayout, type LayoutInput } from "./types.ts";

const cite = (...pairs: string[]) => pairs.map((pair) => ({ citingId: pair[0]!, citedId: pair[1]! }));
const papers = (years: Record<string, number | null>) => Object.entries(years).map(([id, year]) => ({ id, year }));

describe("층 계산", () => {
  const layers = (years: Record<string, number | null>, ...pairs: string[]) =>
    Object.fromEntries(assignLayers({ papers: papers(years), citations: cite(...pairs) }).layerOf);

  test("최신 논문이 0층이고, 같은 해에는 인용한 논문이 더 앞선다", () => {
    expect(layers({ a: 2020, b: 2020, c: 2020, d: 2010 }, "ab", "ad")).toEqual({ a: 0, b: 1, c: 1, d: 2 });
  });
  test("같은 해에 서로 인용해도 끝나고, 이어진 논문은 다른 층에 놓인다", () => {
    const result = layers({ a: 2020, b: 2020, c: 2020 }, "ab", "bc", "ca", "ac");
    expect(new Set(Object.values(result)).size).toBe(3);
  });
  test("연도를 모르는 논문은 인용 관계로 추정한다", () => {
    const { layerOf, years } = assignLayers({ papers: papers({ a: 2020, x: null, y: null, b: 2010, z: null }), citations: cite("ax", "xb", "yx") });
    const yearOf = (id: string) => years[layerOf.get(id)!];
    expect([yearOf("x"), yearOf("y"), yearOf("z")]).toEqual([2010, 2010, null]);
  });
});

describe("교차", () => {
  const line = (...points: [number, number][]) => ({ points: points.map(([x, y]) => ({ x, y })) });
  test("가로지르는 선만 교차로 본다", () => {
    const crossings = findCrossings([line([0, 5], [10, 5]), line([5, 0], [5, 10]), line([10, 0], [10, 10]), line([7, 5.5], [7, 10])]);
    expect(crossings.map((others) => [...others])).toEqual([[1], [0], [], []]);
  });
  test("숨길 필요가 없는 선은 숨기지 않는다", () => {
    const hidden = chooseHiddenEdges([new Set([1, 2, 3]), new Set([0]), new Set([0]), new Set([0])]);
    expect(hidden).toEqual([0]);
  });
});

function randomGraph(count: number, citationCount: number, seed: number): Omit<LayoutInput, "direction"> {
  let state = seed;
  const random = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
  const list = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, year: random() < 0.05 ? null : 2026 - Math.floor(random() * random() * 20) }));
  const citations = new Map<string, LayoutInput["citations"][number]>();
  while (citations.size < citationCount) {
    let [a, b] = [list[Math.floor(random() * count)]!, list[Math.floor(random() * count)]!];
    if (a === b) continue;
    if ((a.year ?? 0) < (b.year ?? 0) && random() > 0.05) [a, b] = [b, a];
    citations.set(`${a.id}>${b.id}`, { citingId: a.id, citedId: b.id });
  }
  return { papers: list, citations: [...citations.values()] };
}

function overlaps(layout: GraphLayout) {
  const boxes = layout.nodes.map(({ id, x, y }) => ({ id, x1: x, y1: y, x2: x + NODE_WIDTH, y2: y + NODE_HEIGHT }));
  const nodePairs = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2));
  const segments = layout.edges.flatMap((edge) =>
    edge.points.slice(1).map((b, i) => {
      const a = edge.points[i]!;
      return { edge, x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x), y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y) };
    }),
  );
  const throughNodes = segments.filter((s) =>
    boxes.some((box) => box.id !== s.edge.citingId && box.id !== s.edge.citedId && s.x1 < box.x2 && s.x2 > box.x1 && s.y1 < box.y2 && s.y2 > box.y1),
  );
  const collinear = segments.filter((a, i) =>
    segments.slice(i + 1).some((b) => {
      if (a.edge === b.edge) return false;
      const sameRow = a.y1 === a.y2 && b.y1 === b.y2 && Math.abs(a.y1 - b.y1) < 1 && Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > 1;
      const sameColumn = a.x1 === a.x2 && b.x1 === b.x2 && Math.abs(a.x1 - b.x1) < 1 && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) > 1;
      return sameRow || sameColumn;
    }),
  );
  return { nodePairs: nodePairs.length, throughNodes: throughNodes.length, collinear: collinear.length };
}

describe("배치", () => {
  const elk = new ELK();
  test.each<[number, number, Direction]>([[12, 20, "vertical"], [30, 60, "vertical"], [30, 60, "horizontal"], [80, 200, "vertical"], [80, 200, "horizontal"]])(
    "논문 %i편, 관계 %i개, %s: 겹침이 없고 교차 없는 보기는 교차가 0이다",
    async (count, citationCount, direction) => {
      const graph = randomGraph(count, citationCount, count + citationCount);
      const layout = await layoutGraph(elk, { ...graph, direction });
      expect(layout.edges).toHaveLength(citationCount);
      expect(overlaps(layout)).toEqual({ nodePairs: 0, throughNodes: 0, collinear: 0 });

      const visible = layout.edges.filter((edge) => !layout.crossingEdgeIds.includes(edge.id));
      expect(findCrossings(visible).every((others) => others.size === 0)).toBe(true);

      // 최신 논문이 세로 모드에서는 위에, 가로 모드에서는 오른쪽에 온다.
      const { layerOf } = assignLayers(graph);
      const position = (id: string) => layout.nodes.find((node) => node.id === id)![direction === "vertical" ? "y" : "x"];
      const sorted = [...layerOf].sort((a, b) => a[1] - b[1]).map(([id]) => position(id) * (direction === "vertical" ? 1 : -1));
      expect(sorted.every((value, i) => i === 0 || value >= sorted[i - 1]! - 0.5)).toBe(true);
      const bandYears = layout.bands.map((band) => band.year ?? -Infinity);
      expect(bandYears).toEqual([...bandYears].sort((a, b) => (direction === "vertical" ? b - a : a - b)));
    },
    20_000,
  );
  test("논문이 없으면 빈 배치를 돌려준다", async () => {
    expect((await layoutGraph(elk, { papers: [], citations: [], direction: "vertical" })).nodes).toEqual([]);
  });
});
