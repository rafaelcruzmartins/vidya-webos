import { session } from "./session.js";

const TIMEOUT_MS = 15000;

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

let unauthorizedHandler = null;
// O App registra aqui o que fazer quando um token deixa de valer (401).
export function onUnauthorized(fn) {
  unauthorizedHandler = fn;
}

function withTimeout(promise, ms, controller) {
  let timer;
  const timeout = new Promise(function (resolve, reject) {
    timer = setTimeout(function () {
      if (controller) controller.abort();
      reject(new ApiError(0, "Tempo esgotado ao falar com o servidor"));
    }, ms);
  });
  return Promise.race([promise, timeout]).then(
    function (v) {
      clearTimeout(timer);
      return v;
    },
    function (e) {
      clearTimeout(timer);
      throw e;
    },
  );
}

async function parseBody(res) {
  const type = res.headers.get("content-type") || "";
  const text = await res.text();
  if (type.indexOf("json") !== -1) {
    try {
      return JSON.parse(text);
    } catch (e) {
      return text;
    }
  }
  return text;
}

// Chamada à API. `server` permite falar com um endereço ainda não salvo
// (tela de configuração). `auth: false` não manda o token e não trata 401
// como sessão expirada.
export async function request(path, opts) {
  const o = opts || {};
  const base = o.server || session.server;
  if (!base) throw new ApiError(0, "Servidor não configurado");
  const headers = {};
  const auth = o.auth !== false;
  if (auth && session.token) headers.Authorization = "Bearer " + session.token;
  let body;
  if (o.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(o.body);
  }
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  let res;
  try {
    res = await withTimeout(
      fetch(base + path, {
        method: o.method || (body ? "POST" : "GET"),
        headers: headers,
        body: body,
        signal: controller ? controller.signal : undefined,
      }),
      o.timeout || TIMEOUT_MS,
      controller,
    );
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "Não foi possível conectar a " + base);
  }
  const data = await parseBody(res);
  if (res.status === 401 && auth) {
    session.clearLogin();
    if (unauthorizedHandler) unauthorizedHandler();
  }
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || "Erro " + res.status;
    throw new ApiError(res.status, msg, data);
  }
  return data;
}

export const api = {
  isFirstStartUp: (server) => request("/isFirstStartUp", { server: server, auth: false, timeout: 8000 }),
  login: (username, password) =>
    request("/api/auth/token", { method: "POST", body: { username: username, password: password }, auth: false }),
  user: () => request("/api/auth/user"),
  home: () => request("/api/home"),
  courses: () => request("/api/course"),
  search: (query, limit) =>
    request("/api/search?query=" + encodeURIComponent(query) + "&limit=" + (limit || 10)),
  individual: (courseId) => request("/api/course/individual", { method: "POST", body: { CourseId: courseId } }),
  // Inscrição (VIDYA 1.5.0). Sair do curso não apaga o progresso.
  enrollment: (courseId, enrolled) =>
    request("/api/course/enrollment", { method: "PUT", body: { courseId: courseId, enrolled: enrolled } }),
  player: (courseId) => request("/api/course/player", { method: "POST", body: { CourseId: courseId } }),
  watchtime: (body) => request("/api/course/progress/watchtime", { method: "POST", body: body }),
  lectureComplete: (lectureId, courseId) =>
    request("/api/course/progress/lecturetogglecomplete", {
      method: "POST",
      body: { LectureId: lectureId, CourseId: courseId },
    }),
  courseProgress: (body) => request("/api/course/progress/courseprogress", { method: "POST", body: body }),
  subtitlePreference: (language) =>
    request("/api/course/subtitle/preference", { method: "POST", body: { language: language } }),
};

// URLs que vão direto em <video>/<img>/<track>.
export const urls = {
  stream: (lectureId) =>
    session.server + "/api/course/stream/" + lectureId + "?token=" + encodeURIComponent(session.token || ""),
  subtitle: (pathId) => session.server + "/api/course/subtitle/" + pathId,
  asset: (photo) => (photo ? session.server + (photo.charAt(0) === "/" ? "" : "/") + photo : null),
  // Capas a tentar, em ordem. Desde o VIDYA 1.5.0 a capa é .avif, que o
  // Chromium 79 da TV não decodifica: tenta antes um .webp de mesmo nome (se o
  // servidor gerar um) e, se nada abrir, o cartão mostra o nome do curso.
  covers: (photo) => {
    const url = urls.asset(photo);
    if (!url) return [];
    return /\.avif$/i.test(url) ? [url.replace(/\.avif$/i, ".webp"), url] : [url];
  },
};
