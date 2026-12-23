import { Modal } from "./Modal.tsx";
import { useQuestions } from "./ask.ts";

let nextKey = 0;
const keys = new WeakMap<object, number>();
function keyOf(item: object): number {
  if (!keys.has(item)) keys.set(item, nextKey++);
  return keys.get(item)!;
}

export function QuestionHost() {
  const current = useQuestions((state) => state.pending[0]);
  if (!current) return null;
  const { question, answer } = current;
  return (
    <Modal key={keyOf(current)} title={question.title} onClose={() => answer(question.dismiss)}>
      {question.body.map((line, i) => <p key={i}>{line}</p>)}
      <div className="dialog-actions">
        {question.choices.map(({ value, label, tone }) => (
          <button key={value} type="button" className={tone ?? ""} onClick={() => answer(value)}>{label}</button>
        ))}
      </div>
    </Modal>
  );
}
