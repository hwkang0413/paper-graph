import { useCallback, useEffect, useRef, useState } from "react";
import { checkOllama, type OllamaStatus } from "../../interpretation/ollama.ts";
import { useSettings } from "../../settings.ts";

export function useOllamaStatus() {
  const { useLlm, model } = useSettings();
  const [status, setStatus] = useState<OllamaStatus | null>(null);
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++latest.current;
    setStatus(null);
    const result = useLlm ? await checkOllama(model) : null;
    if (id === latest.current) setStatus(result);
  }, [useLlm, model]);
  useEffect(() => void refresh(), [refresh]);
  return { status, refresh };
}
