/** 비교용으로 띄어쓰기, 문장 부호, 대소문자, 악센트 차이를 없앤다. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, "");
}
