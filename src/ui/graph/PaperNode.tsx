import { memo } from "react";
import type { Paper } from "../../domain/types.ts";
import { shortAuthors } from "../authors.ts";
import { NODE_HEIGHT, NODE_WIDTH } from "../../layout/types.ts";
import { wrapText } from "./geometry.ts";

const PADDING = 12;
const TITLE_FONT = '600 13px "Pretendard Variable", Pretendard, "Segoe UI", "Malgun Gothic", sans-serif';
const context = document.createElement("canvas").getContext("2d")!;

function measureTitle(text: string): number {
  context.font = TITLE_FONT;
  return context.measureText(text).width;
}

interface Props {
  paper: Paper;
  x: number;
  y: number;
  tone: "normal" | "selected" | "cites" | "citedBy" | "both" | "dimmed";
  hiddenCount: number;
  onSelect(id: string): void;
}

export const PaperNode = memo(function PaperNode({ paper, x, y, tone, hiddenCount, onSelect }: Props) {
  const lines = wrapText(paper.title, NODE_WIDTH - PADDING * 2, 2, measureTitle);
  const byline = shortAuthors(paper);
  return (
    <g
      className={`paper paper-${tone}`}
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={0}
      aria-pressed={tone === "selected"}
      aria-label={`${paper.title}, ${byline}`}
      data-paper-id={paper.id}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(paper.id);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onSelect(paper.id);
      }}
    >
      <title>{`${paper.title}\n${paper.authors.join(", ")}`}</title>
      <rect className="paper-card" width={NODE_WIDTH} height={NODE_HEIGHT} rx={8} />
      {lines.map((line, i) => (
        <text key={i} className="paper-title" x={PADDING} y={22 + i * 17}>
          {line}
        </text>
      ))}
      <text className="paper-byline" x={PADDING} y={NODE_HEIGHT - 11}>
        {byline}
      </text>
      {hiddenCount > 0 && (
        <g className="hidden-count" transform={`translate(${NODE_WIDTH - 32} ${NODE_HEIGHT - 24})`}>
          <title>{`교차를 없애기 위해 숨긴 선 ${hiddenCount}개. 논문을 선택하면 보입니다.`}</title>
          <rect width={26} height={18} rx={9} />
          <text x={13} y={13} textAnchor="middle">
            +{hiddenCount}
          </text>
        </g>
      )}
    </g>
  );
});
