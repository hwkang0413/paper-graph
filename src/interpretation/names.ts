/** "박 철 수"처럼 글자 사이를 띄운 국문 이름을 붙인다. */
export function joinKoreanName(name: string): string {
  const joined = name.replace(/\s+/g, "");
  return /^[가-힣]{2,4}$/.test(joined) ? joined : name;
}
