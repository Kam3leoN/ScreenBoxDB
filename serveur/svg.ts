/** Refuse un SVG qui pourrait exécuter du script. */
export function svgSur(octets: Uint8Array): boolean {
  const t = new TextDecoder('utf-8', { fatal: false }).decode(octets);
  if (t.length > 2_000_000) return false;
  const n = t.replace(/^\uFEFF/, '').trim();
  if (!/^<\?xml[\s\S]*\?>\s*<svg[\s>]|^<svg[\s>]/i.test(n) && !/<svg[\s>]/i.test(n.slice(0, 400))) return false;
  if (/<script[\s>]|javascript:|vbscript:|on[a-z]+\s*=|<foreignobject|<iframe|<embed|<object|<link[\s>]|data:text\/html/i.test(n))
    return false;
  return true;
}
