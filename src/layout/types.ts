export type Direction = "vertical" | "horizontal";

export interface LayoutInput {
  papers: { id: string; year: number | null }[];
  citations: { citingId: string; citedId: string }[];
  direction: Direction;
}

export interface Point {
  x: number;
  y: number;
}

export interface LayoutNode extends Point {
  id: string;
}

export interface LayoutEdge {
  id: string;
  citingId: string;
  citedId: string;
  points: Point[];
}

/** 같은 해의 논문이 놓인 띠. 세로 모드에서는 y, 가로 모드에서는 x 범위이다. */
export interface YearBand {
  year: number | null;
  start: number;
  end: number;
}

export interface GraphLayout {
  direction: Direction;
  width: number;
  height: number;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  bands: YearBand[];
  /** 교차 없는 보기에서 숨길 선 */
  crossingEdgeIds: string[];
}

export const NODE_WIDTH = 208;
export const NODE_HEIGHT = 72;
