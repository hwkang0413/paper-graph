import type { ReactNode } from "react";

interface Props {
  title: string;
  onClose(): void;
  children: ReactNode;
}

export function Panel({ title, onClose, children }: Props) {
  return (
    <aside className="panel" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon" aria-label="패널 닫기" onClick={onClose}>×</button>
      </header>
      <div className="panel-body">{children}</div>
    </aside>
  );
}
