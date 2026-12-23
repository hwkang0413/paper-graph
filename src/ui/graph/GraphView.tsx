import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Paper } from "../../domain/types.ts";
import { NODE_HEIGHT, NODE_WIDTH, type GraphLayout, type LayoutEdge } from "../../layout/types.ts";
import { MAX_ZOOM, MIN_ZOOM, useViewStore } from "../store.ts";
import { boundsOf, intersects, roundedPath, type Rect } from "./geometry.ts";
import { PaperNode } from "./PaperNode.tsx";

interface Props {
  papers: Paper[];
  layout: GraphLayout;
}

/** 화면의 한 점(view)에 그래프의 한 점(graph)을 맞춘다. */
interface Anchor {
  graphX: number;
  graphY: number;
  viewX: number;
  viewY: number;
}

/** 화면 밖으로 이만큼 더 그려 두어, 스크롤할 때 빈 곳이 보이지 않게 한다. */
const OVERSCAN = 400;

/** 그래프가 화면보다 작을 때 가운데에 놓기 위한 여백 */
function offset(viewSize: number, graphSize: number, scale: number): number {
  return Math.max(0, (viewSize - graphSize * scale) / 2);
}

export function GraphView({ papers, layout }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const anchor = useRef<Anchor | null>(null);
  const [zoom, setZoom] = useState(1);
  /** 다음에 그릴 확대 비율. 휠이 연달아 들어와도 빠뜨리지 않고 더한다. */
  const targetZoom = useRef(1);
  const [view, setView] = useState<Rect>({ x: 0, y: 0, width: 0, height: 0 });
  const { selectedId, hideCrossings, select } = useViewStore();
  const vertical = layout.direction === "vertical";

  const measure = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    setView((previous) => {
      const next = {
        x: Math.floor(element.scrollLeft / 200) * 200,
        y: Math.floor(element.scrollTop / 200) * 200,
        width: element.clientWidth,
        height: element.clientHeight,
      };
      const same = previous.x === next.x && previous.y === next.y && previous.width === next.width && previous.height === next.height;
      return same ? previous : next;
    });
  }, []);

  useEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(scroller.current!);
    return () => observer.disconnect();
  }, [measure]);

  const zoomTo = useCallback(
    (nextZoom: number, viewX?: number, viewY?: number) => {
      const element = scroller.current!;
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
      if (next === targetZoom.current) return;
      targetZoom.current = next;
      const x = viewX ?? element.clientWidth / 2;
      const y = viewY ?? element.clientHeight / 2;
      anchor.current = {
        graphX: (element.scrollLeft + x - offset(element.clientWidth, layout.width, zoom)) / zoom,
        graphY: (element.scrollTop + y - offset(element.clientHeight, layout.height, zoom)) / zoom,
        viewX: x,
        viewY: y,
      };
      setZoom(next);
    },
    [layout.width, layout.height, zoom],
  );

  const fitZoom = useCallback(() => {
    const element = scroller.current!;
    return Math.min(1, element.clientWidth / layout.width, element.clientHeight / layout.height);
  }, [layout.width, layout.height]);

  // 배치가 바뀌면 선택한 논문을 가운데 두고, 없으면 최신 논문 쪽에서 시작한다.
  const shownLayout = useRef<GraphLayout | null>(null);
  useLayoutEffect(() => {
    if (shownLayout.current === layout) return;
    const element = scroller.current!;
    const isFirst = shownLayout.current === null;
    const turned = shownLayout.current?.direction !== layout.direction;
    shownLayout.current = layout;
    const selected = layout.nodes.find((node) => node.id === useViewStore.getState().selectedId);
    if (selected) {
      anchor.current = { graphX: selected.x + NODE_WIDTH / 2, graphY: selected.y + NODE_HEIGHT / 2, viewX: element.clientWidth / 2, viewY: element.clientHeight / 2 };
    } else if (turned) {
      anchor.current = vertical
        ? { graphX: layout.width / 2, graphY: 0, viewX: element.clientWidth / 2, viewY: 0 }
        : { graphX: layout.width, graphY: layout.height / 2, viewX: element.clientWidth, viewY: element.clientHeight / 2 };
    }
    if (isFirst) {
      targetZoom.current = Math.max(0.6, fitZoom());
      setZoom(targetZoom.current);
    }
  }, [layout, vertical, fitZoom]);

  // 확대 비율이나 배치가 화면에 반영된 뒤에 스크롤 위치를 맞춘다.
  useLayoutEffect(() => {
    const target = anchor.current;
    const element = scroller.current!;
    if (target) {
      element.scrollLeft = target.graphX * zoom + offset(element.clientWidth, layout.width, zoom) - target.viewX;
      element.scrollTop = target.graphY * zoom + offset(element.clientHeight, layout.height, zoom) - target.viewY;
      anchor.current = null;
    }
    measure();
  }, [zoom, layout, measure]);

  useEffect(() => {
    const element = scroller.current!;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const box = element.getBoundingClientRect();
      zoomTo(targetZoom.current * Math.exp(-event.deltaY * 0.0015), event.clientX - box.left, event.clientY - box.top);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [zoomTo]);

  const papersById = useMemo(() => new Map(papers.map((paper) => [paper.id, paper])), [papers]);
  const edges = useMemo(
    () => layout.edges.map((edge) => ({ edge, path: roundedPath(edge.points), bounds: boundsOf(edge.points) })),
    [layout],
  );
  const crossing = useMemo(() => new Set(layout.crossingEdgeIds), [layout]);
  const selected = selectedId !== null && papersById.has(selectedId) ? selectedId : null;

  // 목록에서 고르거나 옆에 패널이 열려 선택한 논문이 가려지면, 보이는 곳까지 스크롤한다.
  useEffect(() => {
    const node = layout.nodes.find(({ id }) => id === selected);
    if (!node) return;
    const element = scroller.current!;
    const reveal = (scroll: number, size: number, start: number, length: number) => {
      const margin = Math.max(0, Math.min(32, (size - length) / 2));
      return Math.max(Math.min(scroll, start - margin), start + length + margin - size);
    };
    const left = node.x * zoom + offset(element.clientWidth, layout.width, zoom);
    const top = node.y * zoom + offset(element.clientHeight, layout.height, zoom);
    element.scrollTo({
      left: reveal(element.scrollLeft, element.clientWidth, left, NODE_WIDTH * zoom),
      top: reveal(element.scrollTop, element.clientHeight, top, NODE_HEIGHT * zoom),
    });
    // 확대할 때는 가리킨 곳을 지키기 위해 zoom을 넣지 않는다.
  }, [selected, layout, view.width, view.height]);

  const { cites, citedBy } = useMemo(() => {
    const related = { cites: new Set<string>(), citedBy: new Set<string>() };
    if (!selected) return related;
    for (const { citingId, citedId } of layout.edges) {
      if (citingId === selected) related.cites.add(citedId);
      if (citedId === selected) related.citedBy.add(citingId);
    }
    return related;
  }, [layout, selected]);

  const hiddenCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!hideCrossings) return counts;
    for (const { id, citingId, citedId } of layout.edges) {
      if (!crossing.has(id) || citingId === selected || citedId === selected) continue;
      for (const paperId of [citingId, citedId]) counts.set(paperId, (counts.get(paperId) ?? 0) + 1);
    }
    return counts;
  }, [layout, crossing, hideCrossings, selected]);

  const roleOf = (edge: LayoutEdge) => (edge.citingId === selected ? "cites" : edge.citedId === selected ? "citedBy" : "normal");
  const shownEdges = edges.filter(({ edge }) => !hideCrossings || !crossing.has(edge.id) || roleOf(edge) !== "normal");
  const toneOf = (id: string) => {
    if (!selected) return "normal";
    if (id === selected) return "selected";
    if (cites.has(id)) return citedBy.has(id) ? "both" : "cites";
    return citedBy.has(id) ? "citedBy" : "dimmed";
  };

  const offsetX = offset(view.width, layout.width, zoom);
  const offsetY = offset(view.height, layout.height, zoom);
  const visible: Rect = {
    x: (view.x - offsetX - OVERSCAN) / zoom,
    y: (view.y - offsetY - OVERSCAN) / zoom,
    width: (view.width + OVERSCAN * 2) / zoom,
    height: (view.height + OVERSCAN * 2) / zoom,
  };
  // 강조한 선이 다른 선에 가리지 않게 나중에 그린다.
  const drawnEdges = shownEdges
    .filter(({ bounds }) => intersects(bounds, visible))
    .sort((a, b) => Number(roleOf(a.edge) !== "normal") - Number(roleOf(b.edge) !== "normal"));

  return (
    <div className="graph">
      <div className="graph-scroller" ref={scroller} onScroll={measure} onClick={() => select(null)}>
        <div
          className="graph-canvas"
          style={{ width: Math.max(view.width, layout.width * zoom), height: Math.max(view.height, layout.height * zoom) }}
        >
          {layout.bands.map((band, i) => {
            const start = band.start * zoom + (vertical ? offsetY : offsetX);
            const size = (band.end - band.start) * zoom;
            return (
              <div
                key={String(band.year)}
                className={`band ${i % 2 ? "band-odd" : ""} band-${layout.direction}`}
                style={vertical ? { top: start, height: size } : { left: start, width: size }}
              >
                <span className="band-label">{band.year ?? "연도 미상"}</span>
              </div>
            );
          })}
          <svg
            className={selected ? "has-selection" : ""}
            style={{ left: offsetX, top: offsetY }}
            width={layout.width * zoom}
            height={layout.height * zoom}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
          >
            <defs>
              {(["normal", "cites", "citedBy"] as const).map((role) => (
                <marker key={role} id={`arrow-${role}`} viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
                  <path className={`arrow arrow-${role}`} d="M0 0.5L8 4L0 7.5Z" />
                </marker>
              ))}
            </defs>
            {drawnEdges.map(({ edge, path }) => (
              <path key={edge.id} className={`citation citation-${roleOf(edge)}`} d={path} markerEnd={`url(#arrow-${roleOf(edge)})`} data-edge-id={edge.id} />
            ))}
            {layout.nodes.map(({ id, x, y }) => {
              const paper = papersById.get(id);
              if (!paper || !intersects({ x, y, width: NODE_WIDTH, height: NODE_HEIGHT }, visible)) return null;
              return <PaperNode key={id} paper={paper} x={x} y={y} tone={toneOf(id)} hiddenCount={hiddenCounts.get(id) ?? 0} onSelect={select} />;
            })}
          </svg>
        </div>
      </div>

      <footer className="graph-footer">
        <div className="legend">
          {selected ? (
            <>
              <span><LegendLine role="cites" />선택한 논문이 인용한 논문</span>
              <span><LegendLine role="citedBy" />선택한 논문을 인용한 논문</span>
            </>
          ) : (
            <span><LegendLine role="normal" />화살표는 인용한 논문에서 인용된 논문으로 향합니다</span>
          )}
          {hideCrossings && crossing.size > 0 && (
            <span>
              선 {layout.edges.length}개 중 {shownEdges.length}개 표시 <b className="legend-count">+n</b> 그 논문의 숨긴 선 수
            </span>
          )}
        </div>

        <div className="zoom-controls">
          <button type="button" aria-label="축소" title="축소 (Ctrl + 휠)" onClick={() => zoomTo(zoom / 1.25)}>−</button>
          <button type="button" className="zoom-value" title="실제 크기로" onClick={() => zoomTo(1)}>{Math.round(zoom * 100)}%</button>
          <button type="button" aria-label="확대" title="확대 (Ctrl + 휠)" onClick={() => zoomTo(zoom * 1.25)}>+</button>
          <button type="button" onClick={() => zoomTo(fitZoom())}>화면에 맞춤</button>
        </div>
      </footer>
    </div>
  );
}

function LegendLine({ role }: { role: "normal" | "cites" | "citedBy" }) {
  return (
    <svg width="30" height="10" viewBox="0 0 30 10" aria-hidden="true">
      <path className={`citation citation-${role}`} d="M1 5H23" />
      <path className={`arrow arrow-${role}`} d="M22 1.5L30 5L22 8.5Z" />
    </svg>
  );
}
