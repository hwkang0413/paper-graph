import { DEFAULT_MODEL, type OllamaStatus } from "../../interpretation/ollama.ts";
import { useSettings } from "../../settings.ts";
import { Modal } from "../dialogs/Modal.tsx";

interface Props {
  /** 확인하는 중이면 null */
  status: OllamaStatus | null;
  onRefresh(): void;
  onClose(): void;
}

export function describeStatus(useLlm: boolean, status: OllamaStatus | null): { label: string; tone: "good" | "bad" | "off" } {
  if (!useLlm) return { label: "사용 안 함", tone: "off" };
  if (!status) return { label: "확인 중", tone: "off" };
  if (status.state === "ready") return { label: "연결됨", tone: "good" };
  return { label: status.state === "offline" ? "연결 안 됨" : "모델 없음", tone: "bad" };
}

export function LlmSettings({ status, onRefresh, onClose }: Props) {
  const { useLlm, model, update } = useSettings();
  const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
  const models = status && "models" in status ? status.models : [];
  return (
    <Modal title="로컬 LLM 설정" onClose={onClose}>
      <p>논문의 저자와 해석하기 어려운 참고문헌을 읽을 때 사용합니다. 논문 내용은 이 컴퓨터 밖으로 나가지 않습니다.</p>
      <label className="check">
        <input type="checkbox" checked={useLlm} onChange={(event) => update({ useLlm: event.target.checked })} />
        로컬 LLM 사용
      </label>
      {!useLlm && <p className="hint">규칙 기반으로만 분석합니다. 저자가 정확하지 않을 수 있어 논문마다 확인이 필요합니다.</p>}
      {useLlm && (
        <>
          <p role="status">상태: <strong>{describeStatus(useLlm, status).label}</strong></p>
          {models.length > 0 && (
            <div className="field">
              <label htmlFor="model">모델</label>
              <select id="model" value={model} onChange={(event) => update({ model: event.target.value })}>
                {!models.includes(model) && <option value={model}>{model} (설치되지 않음)</option>}
                {models.map((name) => <option key={name} value={name}>{name}{name === DEFAULT_MODEL ? " (권장)" : ""}</option>)}
              </select>
            </div>
          )}
          {status?.state === "offline" && (
            <div className="guide">
              <p>Ollama에 연결하지 못했습니다. 연결될 때까지 규칙 기반으로 분석합니다.</p>
              <ol>
                <li><a href="https://ollama.com/download" target="_blank" rel="noreferrer">Ollama</a>를 설치하고 실행합니다.</li>
                <li>터미널에서 모델을 내려받습니다.<code>ollama pull {model}</code></li>
                {!isLocal && <li>환경 변수 OLLAMA_ORIGINS에 이 주소를 넣고 Ollama를 다시 시작합니다.<code>{location.origin}</code></li>}
              </ol>
            </div>
          )}
          {status?.state === "model-missing" && (
            <div className="guide">
              <p>선택한 모델이 설치되어 있지 않습니다. 다른 모델을 고르거나 터미널에서 내려받아 주세요.<code>ollama pull {model}</code></p>
            </div>
          )}
        </>
      )}
      <div className="dialog-actions">
        {useLlm && <button type="button" onClick={onRefresh}>다시 확인</button>}
        <button type="button" className="primary" onClick={onClose}>닫기</button>
      </div>
    </Modal>
  );
}
