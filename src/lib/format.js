// 75 -> "1:15", 3725 -> "1:02:05"
export function formatTime(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => (n < 10 ? "0" : "") + n;
  return h > 0 ? h + ":" + pad(m) + ":" + pad(sec) : m + ":" + pad(sec);
}

// Duração por extenso para listas: "12 min", "1 h 05 min", "45 s".
export function formatDuration(totalSeconds) {
  const s = Math.round(Number(totalSeconds) || 0);
  if (s <= 0) return "";
  if (s < 60) return s + " s";
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return m + " min";
  return h + " h " + (m < 10 ? "0" : "") + m + " min";
}

// Remove tags HTML de descrições vindas do servidor.
export function stripHtml(text) {
  if (!text) return "";
  return String(text)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);

// Linhas do cartão de curso (VIDYA 1.5.0): "3 módulos · 12 aulas" e o autor.
// Campos ausentes (servidor antigo) ficam de fora.
export function courseCardInfo(c) {
  if (!c) return "";
  const parts = [];
  if (typeof c.sectionCount === "number") parts.push(plural(c.sectionCount, "módulo", "módulos"));
  if (typeof c.lectureCount === "number") parts.push(plural(c.lectureCount, "aula", "aulas"));
  return parts.join(" · ");
}

export function courseAuthors(c) {
  const list = (c && Array.isArray(c.instructors) && c.instructors) || [];
  return list
    .map((i) => i && i.name)
    .filter(Boolean)
    .join(", ");
}
