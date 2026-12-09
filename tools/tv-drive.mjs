#!/usr/bin/env node
// Controla o app VIDYA rodando na TV pelo DevTools remoto (CDP), sem precisar
// de ninguém com o controle na mão. Usa o túnel do `ares-inspect`.
//
//   node tools/tv-drive.mjs state                 # tela atual, foco, estado do vídeo
//   node tools/tv-drive.mjs keys Down Down Enter  # aperta teclas (Left Right Up Down Enter Back Play Pause Stop FF Rew Red Blue)
//   node tools/tv-drive.mjs type "192.168.1.50:31415"  # digita no campo focado (como o teclado virtual)
//   node tools/tv-drive.mjs screenshot [arq.png]  # captura a página (a camada de vídeo pode sair preta)
//   node tools/tv-drive.mjs smoke                 # abre o 1º curso, toca a 1ª aula e confere a reprodução
//   node tools/tv-drive.mjs probe [--course TEXTO] [--limit N] [--timeout S]
//                                                 # testa o decodificador da TV em cada aula de vídeo
//
// Conexão (escolha uma):
//   --device tv          abre `ares-inspect --device tv --app com.rafael.vidya` e usa a URL que ele mostrar
//   --cdp http://host:p  usa um DevTools já aberto (ex.: o que o ares-inspect imprimiu)
// Saídas vão para --out DIR (padrão ./tv-results).
//
// O probe só LÊ do servidor (lista de cursos e stream). Não grava progresso.

import { spawn } from "child_process";
import { mkdirSync, writeFileSync } from "fs";
import path from "path";

const APP_ID = "com.rafael.vidya";
const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(name);
  if (i === -1) return def;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const device = opt("--device", process.env.TV_DEVICE || null);
let cdpBase = opt("--cdp", process.env.TV_CDP || null);
const outDir = opt("--out", "tv-results");
const courseFilter = opt("--course", null);
const limit = Number(opt("--limit", "0")) || 0;
const timeoutS = Number(opt("--timeout", "25")) || 25;
const [cmd, ...rest] = argv;

if (!cmd || cmd === "-h" || cmd === "--help") {
  console.log(
    "uso: node tools/tv-drive.mjs [--device tv | --cdp URL] [--out DIR] <state|keys ...|type TEXTO|screenshot [arq]|smoke|probe [--course X] [--limit N] [--timeout S]>",
  );
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

// ---------- conexão ----------

let inspector = null;
async function openInspector() {
  if (cdpBase) return cdpBase.replace(/\/+$/, "");
  if (!device) throw new Error("passe --device <nome> (como no ares-setup-device) ou --cdp <url>");
  inspector = spawn("ares-inspect", ["--device", device, "--app", APP_ID], { stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("ares-inspect não mostrou uma URL em 30 s:\n" + buf)), 30000);
    const onData = (d) => {
      buf += d.toString();
      const m = /(https?:\/\/[^\s'"]+)/.exec(buf);
      if (m) {
        clearTimeout(timer);
        resolve(m[1].replace(/\/+$/, ""));
      }
    };
    inspector.stdout.on("data", onData);
    inspector.stderr.on("data", onData);
    inspector.on("exit", (code) => reject(new Error(`ares-inspect saiu (código ${code}):\n${buf}`)));
  });
}

async function connect() {
  const base = await openInspector();
  const u = new URL(base);
  const list = await (await fetch(`${u.protocol}//${u.host}/json`)).json();
  const page =
    list.find((t) => t.type === "page" && /vidya|index\.html/i.test(t.url || "")) ||
    list.find((t) => t.type === "page") ||
    list[0];
  if (!page || !page.webSocketDebuggerUrl) throw new Error("nenhuma página no DevTools: " + JSON.stringify(list));
  // O ws vem com o host/porta do lado da TV; troca pelo do túnel local.
  const ws = new URL(page.webSocketDebuggerUrl);
  ws.host = u.host;
  return new Cdp(ws.toString(), page.url);
}

class Cdp {
  constructor(url, pageUrl) {
    this.pageUrl = pageUrl;
    this.id = 0;
    this.pending = new Map();
    this.ws = new WebSocket(url);
    this.ready = new Promise((res, rej) => {
      this.ws.onopen = res;
      this.ws.onerror = (e) => rej(new Error("websocket: " + (e.message || "erro")));
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      const p = msg.id && this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.rej(new Error(msg.error.message));
      else p.res(msg.result);
    };
  }
  send(method, params) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    return new Promise((res, rej) => this.pending.set(id, { res, rej }));
  }
  // Roda uma função na página. A função é serializada: só usa `arg`.
  async eval(fn, arg) {
    const r = await this.send("Runtime.evaluate", {
      expression: `(${fn.toString()})(${JSON.stringify(arg === undefined ? null : arg)})`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error("erro na página: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result.value;
  }
  close() {
    this.ws.close();
  }
}

// ---------- teclas ----------

const KEYS = {
  Left: 37, Right: 39, Up: 38, Down: 40, Enter: 13, Ok: 13, Back: 461,
  Play: 415, Pause: 19, Stop: 413, FF: 417, Rew: 412, Red: 403, Green: 404, Yellow: 405, Blue: 406,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function press(cdp, name) {
  const code = KEYS[name];
  if (!code) throw new Error(`tecla desconhecida: ${name} (use ${Object.keys(KEYS).join(", ")})`);
  // Enter vai com text "\r" (keyDown + keypress), como uma tecla de verdade: é o
  // keypress que faz o formulário ser enviado num campo de texto.
  const down = code === 13 ? { type: "keyDown", text: "\r", unmodifiedText: "\r", key: "Enter" } : { type: "rawKeyDown", key: name };
  await cdp.send("Input.dispatchKeyEvent", Object.assign({ windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }, down));
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, key: down.key });
  await sleep(350);
}

// ---------- leitura de estado ----------

function pageState() {
  const active = document.querySelector(".screen.active");
  const v = document.querySelector("video");
  const dlg = document.querySelectorAll('[data-focus-scope="modal"]');
  const f = document.activeElement;
  return {
    screen: active ? active.getAttribute("data-screen") : null,
    // campo de senha aparece mascarado
    focused:
      f && f !== document.body
        ? f.type === "password"
          ? "[senha: " + (f.value ? f.value.length + " caracteres" : "vazia") + "]"
          : (f.innerText || f.value || f.id || f.tagName).trim().slice(0, 120)
        : null,
    dialog: dlg.length ? dlg[dlg.length - 1].innerText.trim().slice(0, 300) : null,
    toast: (document.querySelector(".toast") || {}).innerText || null,
    text: active ? active.innerText.trim().replace(/\s+\n/g, "\n").slice(0, 600) : null,
    video: v
      ? {
          src: (v.currentSrc || "").replace(/token=[^&]+/, "token=…"),
          currentTime: v.currentTime,
          duration: v.duration,
          paused: v.paused,
          readyState: v.readyState,
          videoWidth: v.videoWidth,
          videoHeight: v.videoHeight,
          error: v.error ? v.error.code : null,
          tracks: Array.prototype.map.call(v.textTracks, (t) => t.language + ":" + t.mode),
          audioBytes: v.webkitAudioDecodedByteCount,
          videoBytes: v.webkitVideoDecodedByteCount,
        }
      : null,
    server: localStorage.getItem("vidya.server"),
    loggedIn: !!localStorage.getItem("vidya.token"),
    userAgent: navigator.userAgent,
  };
}

async function waitFor(cdp, check, what, ms) {
  const end = Date.now() + (ms || 15000);
  let s;
  while (Date.now() < end) {
    s = await cdp.eval(pageState);
    if (check(s)) return s;
    await sleep(500);
  }
  throw new Error(`esperei ${what} e não aconteceu. Estado: ${JSON.stringify(s, null, 2)}`);
}

// ---------- comandos ----------

async function smoke(cdp) {
  const steps = [];
  const step = (name, ok, detail) => {
    steps.push({ name, ok, detail });
    console.log(`${ok ? "OK  " : "FALHA"} ${name}${detail ? " — " + detail : ""}`);
  };
  let s = await cdp.eval(pageState);
  step("app aberto", !!s.screen, `tela ${s.screen}, UA ${s.userAgent}`);
  // volta ao início fechando o que estiver aberto (diálogos, player, curso)
  for (let i = 0; i < 5 && (s.dialog || (s.screen !== "Home" && s.screen !== "Login" && s.screen !== "Setup")); i++) {
    await press(cdp, "Back");
    s = await cdp.eval(pageState);
  }
  if (s.screen !== "Home") {
    step("está no início", false, "faça login no app antes do smoke (tela atual: " + s.screen + ")");
    return steps;
  }
  // vai para o 1º cartão (Meus cursos ou, sem inscrição, Explorar cursos)
  await cdp.eval(() => {
    const c = document.querySelector(
      '.screen.active [data-testid="my-course-card"], .screen.active [data-testid="course-card"]',
    );
    if (c) c.focus();
  });
  await press(cdp, "Enter");
  s = await waitFor(cdp, (x) => x.screen === "Course" && /aulas/.test(x.text || ""), "a tela do curso");
  step("abre o curso com OK", true, (s.text || "").split("\n")[0]);
  await press(cdp, "Enter"); // Começar/Continuar
  s = await waitFor(cdp, (x) => x.screen === "Player", "o player");
  if (s.dialog && /Retomar/.test(s.dialog)) {
    step("ofereceu retomar", true, s.dialog.split("\n").join(" | "));
    await press(cdp, "Enter");
  }
  const t0 = Date.now();
  try {
    s = await waitFor(cdp, (x) => x.video && (x.video.error || x.video.currentTime > 3), "3 s de reprodução", 30000);
  } catch {
    s = await cdp.eval(pageState);
  }
  const v = s.video || {};
  step(
    "vídeo toca",
    !v.error && v.currentTime > 3,
    `t=${(v.currentTime || 0).toFixed(1)}s em ${((Date.now() - t0) / 1000).toFixed(0)}s, ${v.videoWidth}x${v.videoHeight}, erro=${v.error}, readyState=${v.readyState}, áudio bytes=${v.audioBytes}`,
  );
  if (s.dialog) step("diálogo no player", !/Não foi possível/.test(s.dialog), s.dialog.split("\n").join(" | "));
  await shot(cdp, "smoke-player.png");
  await press(cdp, "Pause");
  s = await waitFor(cdp, (x) => x.video && x.video.paused, "pausar com a tecla Pause", 5000).catch(() => cdp.eval(pageState));
  step("Pause (19) pausa", !!(s.video && s.video.paused));
  await press(cdp, "Play");
  s = await waitFor(cdp, (x) => x.video && !x.video.paused, "retomar com a tecla Play", 5000).catch(() => cdp.eval(pageState));
  step("Play (415) retoma", !!(s.video && !s.video.paused));
  await press(cdp, "Up");
  s = await cdp.eval(pageState);
  step("↑ abre o menu", /Legendas/.test(s.text || ""), "foco: " + s.focused);
  await shot(cdp, "smoke-menu.png");
  await press(cdp, "Back");
  s = await cdp.eval(pageState);
  step("Voltar fecha o menu e fica no player", s.screen === "Player" && !/Legendas:/.test(s.text || ""));
  // → só em aula longa: num clipe curto o salto cai no fim e dispara a próxima aula
  if (s.video && s.video.duration > 40) {
    const before = s.video.currentTime;
    await press(cdp, "Right");
    await sleep(1500);
    s = await cdp.eval(pageState);
    step("→ avança ~10 s", s.video && s.video.currentTime > before + 7, `${before.toFixed(1)} → ${s.video && s.video.currentTime.toFixed(1)}`);
  } else {
    console.log("(pulei o teste de → : aula com menos de 40 s)");
  }
  await press(cdp, "Back");
  s = await waitFor(cdp, (x) => x.screen === "Course", "voltar ao curso", 8000).catch(() => cdp.eval(pageState));
  step("Voltar (461) sai do player", s.screen === "Course", "foco: " + s.focused);
  await shot(cdp, "smoke-curso.png");
  return steps;
}

// Testa cada aula de vídeo num <video> escondido, fora do fluxo do app.
// Não chama watchtime nem nada que grave no servidor.
function probeInPage(o) {
  const server = localStorage.getItem("vidya.server");
  const token = localStorage.getItem("vidya.token");
  if (!server || !token) return Promise.resolve({ error: "app sem login" });
  const H = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const j = (r) => {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  };
  function testOne(lecture) {
    return new Promise((resolve) => {
      const v = document.createElement("video");
      v.muted = true;
      v.preload = "auto";
      v.style.cssText = "position:fixed;left:0;top:0;width:160px;height:90px;opacity:0.01;pointer-events:none";
      document.body.appendChild(v);
      const t0 = Date.now();
      const r = { metadata: null, playing: null, width: 0, height: 0, duration: null, error: null, audioBytes: null, videoBytes: null };
      let done = false;
      function finish(reason) {
        if (done) return;
        done = true;
        r.reason = reason;
        r.ms = Date.now() - t0;
        r.width = v.videoWidth;
        r.height = v.videoHeight;
        r.duration = v.duration;
        r.currentTime = v.currentTime;
        r.audioBytes = v.webkitAudioDecodedByteCount;
        r.videoBytes = v.webkitVideoDecodedByteCount;
        if (v.error) r.error = v.error.code;
        v.removeAttribute("src");
        v.load();
        v.remove();
        resolve(r);
      }
      v.addEventListener("loadedmetadata", () => {
        r.metadata = Date.now() - t0;
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      });
      v.addEventListener("timeupdate", () => {
        if (v.currentTime > 2 && r.playing === null) {
          r.playing = Date.now() - t0;
          setTimeout(() => finish("tocou"), 500);
        }
      });
      v.addEventListener("error", () => finish("erro"));
      setTimeout(() => finish("tempo esgotado"), o.timeoutS * 1000);
      v.src = server + "/api/course/stream/" + lecture.id + "?token=" + encodeURIComponent(token);
    });
  }
  return fetch(server + "/api/course", { headers: H })
    .then(j)
    .then(async (courses) => {
      const out = [];
      for (const c of courses) {
        const name = c.cleanedName || c.originalName || c.id;
        if (o.course && name.toLowerCase().indexOf(o.course.toLowerCase()) === -1 && c.id !== o.course) continue;
        const data = await fetch(server + "/api/course/player", { method: "POST", headers: H, body: JSON.stringify({ CourseId: c.id }) }).then(j);
        const course = data && data[0];
        if (!course) continue;
        let n = 0;
        for (const s of course.sections || []) {
          for (const l of s.lectures || []) {
            if (l.type !== "video") continue;
            if (o.limit && n >= o.limit) break;
            n++;
            const r = await testOne(l);
            out.push(Object.assign({ course: name, section: s.cleanedName, lecture: l.cleanedName, lectureId: l.id }, r));
          }
        }
      }
      return { results: out };
    });
}

async function probe(cdp) {
  const s = await cdp.eval(pageState);
  if (s.screen === "Player") throw new Error("saia do player antes do probe (o vídeo do app concorre com o teste)");
  console.log("Testando aulas no decodificador da TV (pode demorar; até " + timeoutS + " s por aula)...");
  const r = await cdp.eval(probeInPage, { course: courseFilter, limit, timeoutS });
  if (r.error) throw new Error(r.error);
  const rows = r.results.map((x) => {
    let status = "OK";
    if (x.error || x.reason !== "tocou") status = "FALHA";
    else if (x.width === 0) status = "SEM_VIDEO";
    else if (x.audioBytes === 0) status = "SEM_AUDIO?";
    return Object.assign({ status }, x);
  });
  const cols = ["status", "course", "section", "lecture", "reason", "error", "width", "height", "duration", "metadata", "playing", "audioBytes", "videoBytes", "lectureId"];
  const q = (v) => '"' + String(v === undefined || v === null ? "" : v).replace(/"/g, '""') + '"';
  const csv = [cols.join(",")].concat(rows.map((x) => cols.map((c) => q(x[c])).join(","))).join("\n") + "\n";
  writeFileSync(path.join(outDir, "probe.csv"), csv);
  writeFileSync(path.join(outDir, "probe.json"), JSON.stringify(rows, null, 2));
  const count = {};
  rows.forEach((x) => (count[x.status] = (count[x.status] || 0) + 1));
  for (const x of rows) if (x.status !== "OK") console.log(`${x.status.padEnd(11)} ${x.course} / ${x.lecture} — ${x.reason}${x.error ? " (código " + x.error + ")" : ""}`);
  console.log("\nResumo:", JSON.stringify(count), "→", path.join(outDir, "probe.csv"));
  console.log("SEM_AUDIO? só vale se o contador funcionar nesta TV: compare com uma aula que você sabe que tem som.");
}

async function shot(cdp, name) {
  try {
    const r = await cdp.send("Page.captureScreenshot", { format: "png" });
    const file = path.join(outDir, name);
    writeFileSync(file, Buffer.from(r.data, "base64"));
    console.log("screenshot:", file);
  } catch (e) {
    console.log("screenshot indisponível:", e.message);
  }
}

// ---------- main ----------

let cdp;
try {
  cdp = await connect();
  await cdp.ready;
  if (cmd === "state") console.log(JSON.stringify(await cdp.eval(pageState), null, 2));
  else if (cmd === "keys") {
    for (const k of rest) await press(cdp, k);
    console.log(JSON.stringify(await cdp.eval(pageState), null, 2));
  } else if (cmd === "type") {
    await cdp.send("Input.insertText", { text: rest.join(" ") });
    await sleep(300);
    console.log(JSON.stringify(await cdp.eval(pageState), null, 2));
  } else if (cmd === "screenshot") await shot(cdp, rest[0] || `tela-${Date.now()}.png`);
  else if (cmd === "smoke") {
    const steps = await smoke(cdp);
    writeFileSync(path.join(outDir, "smoke.json"), JSON.stringify(steps, null, 2));
    if (steps.some((s) => !s.ok)) process.exitCode = 1;
  } else if (cmd === "probe") await probe(cdp);
  else throw new Error("comando desconhecido: " + cmd);
} catch (e) {
  console.error("ERRO:", e.message);
  process.exitCode = 2;
} finally {
  if (cdp) cdp.close();
  if (inspector) inspector.kill();
}
