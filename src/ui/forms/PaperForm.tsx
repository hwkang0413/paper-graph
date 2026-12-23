import { useId, useState, type FormEvent } from "react";
import { readFields, toFields, type FieldErrors, type PaperFields, type PaperValues } from "./paperFields.ts";

interface Props {
  initial: PaperValues | null;
  submitLabel: string;
  onSubmit(values: PaperValues): void;
  onCancel(): void;
}

const FIELDS: { name: keyof PaperFields; label: string; rows?: number; hint?: string }[] = [
  { name: "title", label: "제목", rows: 2 },
  { name: "authors", label: "저자", rows: 4, hint: "한 줄에 한 명씩 적어 주세요." },
  { name: "year", label: "발행 연도" },
  { name: "venue", label: "학술지·학회" },
  { name: "doi", label: "DOI" },
  { name: "arxivId", label: "arXiv 번호" },
  { name: "abstract", label: "초록", rows: 6 },
];

export function PaperForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [fields, setFields] = useState(() => toFields(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const formId = useId();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = readFields(fields);
    if ("values" in result) return onSubmit(result.values);
    setErrors(result.errors);
    const firstError = FIELDS.find(({ name }) => result.errors[name])!;
    document.getElementById(`${formId}-${firstError.name}`)?.focus();
  };

  return (
    <form className="paper-form" onSubmit={submit} noValidate>
      {FIELDS.map(({ name, label, rows, hint }) => {
        const id = `${formId}-${name}`;
        const note = errors[name] ?? hint;
        const props = {
          id,
          value: fields[name],
          "aria-invalid": errors[name] ? true : undefined,
          "aria-describedby": note ? `${id}-note` : undefined,
          onChange: (event: { target: { value: string } }) => setFields({ ...fields, [name]: event.target.value }),
        };
        return (
          <div key={name} className="field">
            <label htmlFor={id}>{label}</label>
            {rows ? <textarea rows={rows} {...props} /> : <input {...props} inputMode={name === "year" ? "numeric" : undefined} />}
            {note && <p id={`${id}-note`} className={errors[name] ? "error" : "hint"}>{note}</p>}
          </div>
        );
      })}
      <div className="form-actions">
        <button type="button" onClick={onCancel}>취소</button>
        <button type="submit" className="primary">{submitLabel}</button>
      </div>
    </form>
  );
}
