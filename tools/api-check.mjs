#!/usr/bin/env node
// Confere se o servidor VIDYA real responde do jeito que o app da TV espera.
// Só LÊ: não grava progresso, não muda preferências.
//
//   VIDYA_URL=http://192.168.1.50:31415 VIDYA_USER=rafael VIDYA_PASS='...' node tools/api-check.mjs
//
// A senha vem só da variável de ambiente e não aparece na saída.

const base = (process.env.VIDYA_URL || "").replace(/\/+$/, "");
const user = process.env.VIDYA_USER;
const pass = process.env.VIDYA_PASS;
// Senha vazia vale (VIDYA 1.5.0): VIDYA_PASS= sem nada depois do igual.
if (!base || !user || pass === undefined) {
  console.error("defina VIDYA_URL, VIDYA_USER e VIDYA_PASS (pode ser vazia: VIDYA_PASS=)");
  process.exit(2);
}

let failures = 0;
const ok = (name, cond, detail) => {
  if (!cond) failures++;
  console.log(`${cond ? "OK   " : "FALHA"} ${name}${detail ? " — " + detail : ""}`);
  return cond;
};
const get = (p, o) => fetch(base + p, Object.assign({ signal: AbortSignal.timeout(20000) }, o));
const json = async (r) => {
  const t = await r.text();
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
};

try {
  const first = await json(await get("/isFirstStartUp"));
  ok("GET /isFirstStartUp responde booleano", first === true || first === false, JSON.stringify(first));
  ok("servidor já configurado (isFirstStartUp=false)", first === false);

  const cors = await get("/isFirstStartUp", { headers: { Origin: "null" } });
  ok("CORS aceita a origem file:// (null)", cors.headers.get("access-control-allow-origin") === "null", cors.headers.get("access-control-allow-origin"));

  const noAuth = await get("/api/course");
  ok("sem token -> 401", noAuth.status === 401, String(noAuth.status));

  const login = await get("/api/auth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: user, password: pass }),
  });
  const lj = await json(login);
  if (!ok("POST /api/auth/token", login.status === 200 && lj && lj.token, `status ${login.status}`)) throw new Error("login falhou");
  const H = { Authorization: "Bearer " + lj.token, "Content-Type": "application/json" };
  ok("token traz user {id, username, role}", lj.user && lj.user.id && lj.user.username && lj.user.role, lj.user && lj.user.role);

  const me = await json(await get("/api/auth/user", { headers: H }));
  ok("GET /api/auth/user", me && me.username === lj.user.username);

  const courses = await json(await get("/api/course", { headers: H }));
  ok("GET /api/course é array", Array.isArray(courses), Array.isArray(courses) ? `${courses.length} cursos` : typeof courses);
  const withPhoto = (courses || []).find((c) => c.photo);
  if (withPhoto) {
    const img = await get(withPhoto.photo);
    ok("capa em /assets é pública", img.status === 200, `${withPhoto.photo} -> ${img.status} ${img.headers.get("content-type")}`);
    await img.body?.cancel();
  }
  const avif = (courses || []).filter((c) => /\.avif$/i.test(c.photo || "")).length;
  if (avif)
    console.log(`      ${avif} capa(s) em AVIF: o Chromium 79 da TV não decodifica AVIF, o cartão mostra o nome do curso (veja docs/SERVIDOR.md)`);
  const v15 = (courses || []).length > 0 && typeof courses[0].enrolled === "boolean";
  console.log(`      servidor ${v15 ? "1.5.0 ou mais novo (tem inscrição)" : "anterior à 1.5.0 (sem inscrição)"}`);
  if (v15) ok("catálogo com sectionCount, lectureCount e instructors[]", "sectionCount" in courses[0] && "lectureCount" in courses[0] && Array.isArray(courses[0].instructors));

  const home = await json(await get("/api/home", { headers: H }));
  ok("GET /api/home tem continueWatching[]", home && Array.isArray(home.continueWatching), home && Object.keys(home).join(","));
  if (v15) {
    ok("GET /api/home tem myCourses[] (Meus cursos)", home && Array.isArray(home.myCourses), home && home.myCourses && `${home.myCourses.length} inscritos`);
    const ind = await json(await get("/api/course/individual", { method: "POST", headers: H, body: JSON.stringify({ CourseId: courses[0].id }) }));
    ok("POST /api/course/individual tem enrolled", ind && typeof ind.enrolled === "boolean", ind && `enrolled=${ind.enrolled}`);
    // PUT /api/course/enrollment não é testado: mudaria a inscrição da conta.
  }

  const search = await json(await get("/api/search?query=a&limit=3", { headers: H }));
  ok("GET /api/search", search && Array.isArray(search.courses) && Array.isArray(search.lectures));

  // Procura um curso com aula de vídeo (e, se houver, legenda) para testar stream e legenda.
  let lecture = null;
  let sub = null;
  let checkedPlayer = false;
  for (const c of (courses || []).slice(0, 20)) {
    const data = await json(await get("/api/course/player", { method: "POST", headers: H, body: JSON.stringify({ CourseId: c.id }) }));
    if (!checkedPlayer) {
      checkedPlayer = true;
      ok("POST /api/course/player devolve [course, {deflang}]", Array.isArray(data) && data.length === 2 && data[1] && "deflang" in data[1], `deflang=${data && data[1] && data[1].deflang}`);
      const sec = data && data[0] && data[0].sections && data[0].sections[0];
      const lec = sec && sec.lectures && sec.lectures[0];
      ok("seções e aulas com os campos esperados", sec && "groupName" in sec && lec && "type" in lec && "lectureprogresses" in lec && "subtitles" in lec);
    }
    const course = Array.isArray(data) ? data[0] : null;
    for (const s of (course && course.sections) || []) {
      for (const l of s.lectures || []) {
        if (l.type !== "video") continue;
        if (!lecture) lecture = l;
        if (!sub && Array.isArray(l.subtitles) && l.subtitles.length) {
          sub = l.subtitles[0];
          lecture = l;
        }
      }
    }
    if (lecture && sub) break;
  }

  if (ok("existe aula de vídeo para testar", !!lecture)) {
    const url = `/api/course/stream/${lecture.id}?token=${encodeURIComponent(lj.token)}`;
    const r = await get(url, { headers: { Range: "bytes=0-1023" } });
    ok("stream com ?token= e Range -> 206", r.status === 206, `${r.status} ${r.headers.get("content-range")} (${lecture.cleanedName})`);
    console.log(`      Content-Type do stream: ${r.headers.get("content-type")} (o servidor manda video/mp4 até para MKV; veja docs/SERVIDOR.md)`);
    await r.body?.cancel();
    const bad = await get(`/api/course/stream/${lecture.id}?token=invalido`, { headers: { Range: "bytes=0-1" } });
    ok("stream com token inválido -> 401", bad.status === 401, String(bad.status));
    await bad.body?.cancel();
  }
  if (sub) {
    const r = await get(`/api/course/subtitle/${sub.pathId}`);
    const t = await r.text();
    ok("legenda sem token devolve WebVTT", r.status === 200 && /^\uFEFF?WEBVTT/.test(t), `${r.status} ${r.headers.get("content-type")} idioma=${sub.language} tipo=${sub.type}`);
  } else {
    console.log("      (nenhuma aula com legenda nos primeiros 20 cursos; legenda não testada)");
  }
} catch (e) {
  failures++;
  console.log("FALHA erro: " + e.message);
}

console.log(failures ? `\n${failures} verificação(ões) falharam` : "\nservidor compatível com o app");
process.exit(failures ? 1 : 0);
