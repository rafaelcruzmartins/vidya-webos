export const DEFAULT_PORT = 31415;

// "192.168.1.50:31415" -> "http://192.168.1.50:31415"
// "192.168.1.50"       -> "http://192.168.1.50:31415"  (porta padrão do VIDYA)
// "https://vidya.casa" -> "https://vidya.casa"          (esquema explícito: porta fica como veio)
// Devolve null se não der para entender o endereço.
export function normalizeServerUrl(input) {
  let s = String(input || "").trim();
  if (!s) return null;
  s = s.replace(/\s+/g, "");
  const hasScheme = /^https?:\/\//i.test(s);
  if (!hasScheme) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return null; // ftp:// etc.
    s = "http://" + s;
  }
  const m = /^(https?):\/\/([^/?#]+)(\/[^?#]*)?$/i.exec(s);
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  let host = m[2];
  let basePath = (m[3] || "").replace(/\/+$/, "");
  if (!/^(\[[0-9a-f:]+\]|[a-z0-9.-]+)(:\d{1,5})?$/i.test(host)) return null;
  if (!hasScheme && !/:\d+$/.test(host)) host += ":" + DEFAULT_PORT;
  return scheme + "://" + host.toLowerCase() + basePath;
}
