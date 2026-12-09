// Servidor mock do VIDYA Media Server.
//
// Reproduz o contrato que o app usa (caminhos, métodos, formatos e
// códigos de status) conforme backend/routes/*.js e backend/middleware/owner.js
// do servidor real. Estado (progresso, preferência de legenda) fica em memória.
//
//   PORT=31415          porta (a mesma padrão do VIDYA)
//   MOCK_CODEC=h264     h264 (MP4 H.264/AAC, para a TV) ou vp9 (MP4 VP9/Opus,
//                       para o Chromium do Playwright, que não tem H.264)
//   MOCK_QUIET=1        não loga cada requisição
//
// Rotas extras só do mock, para os testes: /__mock/log, /__mock/reset,
// /__mock/expire-tokens, /__mock/state.

import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import fs, { promises as fsp } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { USERS, COURSES, PATH_FILES, ENROLLMENTS } from "./data.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const MEDIA = path.join(DIR, "media");
const PORT = Number(process.env.PORT || 31415);
const CODEC = process.env.MOCK_CODEC === "vp9" ? "vp9" : "h264";
const QUIET = process.env.MOCK_QUIET === "1";

// O segredo é do mock; o app nunca depende dele.
let jwtSecret = crypto.randomBytes(16).toString("hex");

const state = {
  lectureProgress: new Map(), // `${UserId}:${LectureId}`
  courseProgress: new Map(), // `${UserId}:${CourseId}`
  enrollments: [], // { UserId, CourseId }, da mais antiga para a mais recente
  log: [],
};
const resetEnrollments = () => {
  state.enrollments = ENROLLMENTS.map((e) => ({ ...e }));
};
resetEnrollments();
const isEnrolled = (userId, courseId) =>
  state.enrollments.some((e) => e.UserId === userId && e.CourseId === courseId);

const findLecture = (id) => {
  for (const c of COURSES)
    for (const s of c.sections)
      for (const l of s.lectures) if (l.id === id) return { course: c, section: s, lecture: l };
  return null;
};

const now = () => new Date().toISOString();

const lectureFile = (lecture) => {
  if (!lecture.file) return null;
  if (lecture.file.startsWith("clip")) return path.join(MEDIA, CODEC, `${lecture.file}.mp4`);
  return path.join(MEDIA, lecture.file);
};

// ---------- middleware equivalentes a backend/middleware/owner.js ----------

const decode = (token) => {
  try {
    const decoded = jwt.verify(token, jwtSecret);
    return USERS.find((u) => u.id === decoded.id) || null;
  } catch {
    return null;
  }
};

const populateUser = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader) req.user = decode(authHeader.split(" ")[1]);
  next();
};

const verifyQueryToken = (req, res, next) => {
  if (req.query.token) req.user = decode(req.query.token) || req.user;
  next();
};

const isAuthenticated = (req, res, next) => {
  if (req.user) return next();
  return res.status(401).json({ message: "Authentication required" });
};

// ---------- app ----------

const app = express();

// Mesmo CORS do servidor real: reflete qualquer origem (inclusive "null",
// que é a origem de páginas file://) com credenciais.
app.use(
  cors({
    origin: (origin, callback) => callback(null, origin),
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  }),
);
app.use(express.json());

if (!QUIET) {
  app.use((req, res, next) => {
    res.on("finish", () =>
      console.log(`${req.method} ${req.originalUrl.replace(/token=[^&]+/, "token=…")} -> ${res.statusCode}`),
    );
    next();
  });
}

// /assets é público, como no servidor real.
app.use("/assets", express.static(path.join(MEDIA, "assets"), { maxAge: "1y" }));
app.use(populateUser);

app.get("/isFirstStartUp", (req, res) => res.status(200).json(false));

// ----- /api/auth -----

app.post("/api/auth/token", (req, res) => {
  const { username, password } = req.body || {};
  const user = USERS.find((u) => u.username === username && u.password === password);
  if (!user) return res.status(401).json({ message: "Invalid credentials" });
  const token = jwt.sign({ id: user.id }, jwtSecret, { expiresIn: "7d" });
  res.json({ token, user: { id: user.id, username: user.username, role: user.role } });
});

app.get("/api/auth/user", isAuthenticated, (req, res) => {
  res.json({ id: req.user.id, username: req.user.username, role: req.user.role });
});

// ----- /api/course -----

// Formato de backend/utils/resumoCursos.js (1.5.0): o que o cartão mostra.
const courseSummary = (c, userId) => {
  const cp = state.courseProgress.get(`${userId}:${c.id}`);
  return {
    id: c.id,
    cleanedName: c.cleanedName,
    photo: c.photo,
    duration: c.duration,
    createdAt: c.createdAt,
    instructors: c.instructors.map((i) => ({ id: i.id, name: i.name })),
    sectionCount: c.sections.length,
    lectureCount: c.sections.reduce((t, s) => t + s.lectures.length, 0),
    progress: (cp && cp.progress) || 0,
    enrolled: isEnrolled(userId, c.id),
  };
};

// Catálogo ("Explorar cursos"), em ordem alfabética.
app.get("/api/course", isAuthenticated, (req, res) => {
  const ordenados = [...COURSES].sort((a, b) => a.cleanedName.localeCompare(b.cleanedName));
  res.status(200).json(ordenados.map((c) => courseSummary(c, req.user.id)));
});

app.put("/api/course/enrollment", isAuthenticated, (req, res) => {
  record(req);
  const { courseId, enrolled } = req.body || {};
  if (!courseId) return res.status(400).json({ error: "courseId é obrigatório" });
  if (!COURSES.some((c) => c.id === courseId)) return res.status(404).json({ error: "Course not found" });
  const userId = req.user.id;
  state.enrollments = state.enrollments.filter((e) => !(e.UserId === userId && e.CourseId === courseId));
  if (enrolled) state.enrollments.push({ UserId: userId, CourseId: courseId });
  res.json({ courseId, enrolled: Boolean(enrolled) });
});

const courseProgressRows = (userId, courseId) => {
  const cp = state.courseProgress.get(`${userId}:${courseId}`);
  return cp ? [cp] : [];
};

app.post("/api/course/player", isAuthenticated, (req, res) => {
  const { CourseId } = req.body || {};
  const c = COURSES.find((x) => x.id === CourseId);
  const userId = req.user.id;
  // O servidor real responde [null, {deflang}] para um id inexistente.
  const course = c && {
    id: c.id,
    cleanedName: c.cleanedName,
    description: c.description,
    sections: c.sections.map((s) => ({
      id: s.id,
      cleanedName: s.cleanedName,
      order: s.order,
      duration: s.duration,
      groupName: s.groupName,
      lectures: s.lectures.map((l) => {
        const lp = state.lectureProgress.get(`${userId}:${l.id}`);
        return {
          id: l.id,
          content: l.content,
          type: l.type,
          order: l.order,
          cleanedName: l.cleanedName,
          subtitles: l.subtitles,
          duration: l.duration,
          lectureprogresses: lp ? [{ hasCompleted: lp.hasCompleted, progress: lp.progress }] : [],
        };
      }),
    })),
    courseprogresses: courseProgressRows(userId, c.id),
  };
  res.json([course || null, { deflang: req.user.deflang }]);
});

// Página do curso (getCourseData em backend/routes/course.js).
app.post("/api/course/individual", isAuthenticated, (req, res) => {
  const { CourseId } = req.body || {};
  const c = COURSES.find((x) => x.id === CourseId);
  const userId = req.user.id;
  res.json({
    course: c
      ? {
          id: c.id,
          cleanedName: c.cleanedName,
          description: c.description,
          photo: c.photo,
          duration: c.duration,
          instructors: c.instructors,
          sections: c.sections.map((s) => ({
            id: s.id,
            cleanedName: s.cleanedName,
            order: s.order,
            duration: s.duration,
            groupName: s.groupName,
            lectures: s.lectures.map((l) => ({
              id: l.id,
              type: l.type,
              order: l.order,
              cleanedName: l.cleanedName,
              duration: l.duration,
              content: l.content,
            })),
          })),
          courseprogresses: courseProgressRows(userId, c.id),
        }
      : {},
    categories: [],
    instructors: [],
    enrolled: Boolean(c) && isEnrolled(userId, c.id),
    role: req.user.role,
  });
});

// Igual ao servidor: aceita ?token= (a tag <video> não manda cabeçalho),
// responde sempre video/mp4 e atende Range.
app.get("/api/course/stream/:LectureId", verifyQueryToken, isAuthenticated, (req, res) => {
  const found = findLecture(req.params.LectureId);
  const videoPath = found && lectureFile(found.lecture);
  if (!videoPath || !fs.existsSync(videoPath)) return res.status(404).send("Video not found");

  const fileSize = fs.statSync(videoPath).size;
  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0]);
    const end = parts[1] ? parseInt(parts[1]) : fileSize - 1;
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
      "Content-Type": "video/mp4",
    });
    fs.createReadStream(videoPath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { "Content-Length": fileSize, "Content-Type": "video/mp4" });
    fs.createReadStream(videoPath).pipe(res);
  }
});

// Cópia do conversor do servidor (backend/routes/course.js).
const convertSRTToWebVTT = (srtContent) =>
  [
    "WEBVTT\n",
    ...srtContent
      .trim()
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((cue) => {
        const lines = cue.split("\n").filter((l) => l.trim());
        if (lines.length < 3) return null;
        const timecode = lines[1]
          .replace(/,/g, ".")
          .replace(/(\d+:\d+:\d+).(\d+)/g, "$1.$2")
          .replace(/ /g, "");
        return `${timecode}\n${lines.slice(2).join("\n")}`;
      })
      .filter(Boolean),
  ].join("\n\n");

// Sem autenticação, como no servidor real.
app.get("/api/course/subtitle/:subtitleId", async (req, res) => {
  const file = PATH_FILES[req.params.subtitleId];
  if (!file) return res.status(404).send("File not found");
  const filePath = path.join(MEDIA, "subs", file);
  res.setHeader("Content-Type", "text/vtt");
  if (path.extname(filePath) === ".srt") {
    res.send(convertSRTToWebVTT(await fsp.readFile(filePath, "utf8")));
  } else {
    res.sendFile(filePath);
  }
});

const record = (req) => {
  state.log.push({ at: Date.now(), method: req.method, path: req.path, body: req.body });
};

const lpKey = (userId, lectureId) => `${userId}:${lectureId}`;
const getLP = (userId, LectureId, CourseId) => {
  const key = lpKey(userId, LectureId);
  if (!state.lectureProgress.has(key))
    state.lectureProgress.set(key, { LectureId, CourseId, progress: null, hasCompleted: null, watchTime: 0 });
  return state.lectureProgress.get(key);
};
const getCP = (userId, CourseId) => {
  const key = `${userId}:${CourseId}`;
  if (!state.courseProgress.has(key))
    state.courseProgress.set(key, {
      id: crypto.randomUUID(),
      progress: null,
      hasCompleted: null,
      createdAt: now(),
      updatedAt: now(),
      UserId: userId,
      CourseId,
      LectureId: null,
    });
  return state.courseProgress.get(key);
};

// TrackingSystem.updateWatchTime
app.post("/api/course/progress/watchtime", isAuthenticated, (req, res) => {
  record(req);
  const { seconds, lectureId, courseId, progress } = req.body;
  const lp = getLP(req.user.id, lectureId, courseId);
  lp.progress = progress;
  lp.watchTime += seconds;
  const cp = getCP(req.user.id, courseId);
  Object.assign(cp, { LectureId: lectureId, hasCompleted: false, updatedAt: now() });
  res.status(201).send("Lecture Progress Updated");
});

// TrackingSystem.toggleLectureComplete
app.post("/api/course/progress/lecturetogglecomplete", isAuthenticated, (req, res) => {
  record(req);
  const { LectureId, CourseId } = req.body;
  Object.assign(getLP(req.user.id, LectureId, CourseId), { hasCompleted: true, progress: 0 });
  res.status(201).send("Lecture Progress Updated");
});

app.post("/api/course/progress/lecturetogglenotcomplete", isAuthenticated, (req, res) => {
  record(req);
  const { LectureId, CourseId } = req.body;
  Object.assign(getLP(req.user.id, LectureId, CourseId), { hasCompleted: false, progress: 0 });
  res.status(201).send("Lecture Progress Updated");
});

// TrackingSystem.updateCourseProgress
app.post("/api/course/progress/courseprogress", isAuthenticated, (req, res) => {
  record(req);
  const { CourseId, progress, hasCompleted } = req.body;
  Object.assign(getCP(req.user.id, CourseId), { progress, hasCompleted, updatedAt: now() });
  res.status(201).send("Course Progress Updated");
});

app.post("/api/course/subtitle/preference", isAuthenticated, (req, res) => {
  record(req);
  req.user.deflang = req.body.language;
  res.status(204).send();
});

// ----- /api/home (formato de backend/routes/home.js) -----

app.get("/api/home", isAuthenticated, (req, res) => {
  const userId = req.user.id;
  const continueWatching = [...state.courseProgress.values()]
    .filter((cp) => cp.UserId === userId && cp.hasCompleted === false)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .map((cp) => {
      const c = COURSES.find((x) => x.id === cp.CourseId);
      const found = cp.LectureId && findLecture(cp.LectureId);
      return {
        ...cp,
        lecture: found ? { cleanedName: found.lecture.cleanedName } : null,
        course: c ? { cleanedName: c.cleanedName, id: c.id, photo: c.photo } : null,
      };
    })
    .filter((item) => item.course);

  // "Meus cursos": só os inscritos, do mais recente para o mais antigo.
  const inscritos = state.enrollments
    .filter((e) => e.UserId === userId)
    .map((e) => e.CourseId)
    .reverse();
  const myCourses = inscritos
    .map((id) => COURSES.find((c) => c.id === id))
    .filter(Boolean)
    .map((c) => courseSummary(c, userId));

  res.json({
    continueWatching: continueWatching.filter((item) => inscritos.includes(item.course.id)),
    categoryWatchTime: {},
    myCourses,
    stats: {
      courseCount: myCourses.length,
      lectureCount: myCourses.reduce((t, c) => t + c.lectureCount, 0),
      streak: 0,
    },
  });
});

// ----- /api/search (formato de controllers/searchController.js) -----

app.get("/api/search", isAuthenticated, (req, res) => {
  const query = String(req.query.query || "").trim().toLowerCase();
  const limit = Number(req.query.limit) || 5;
  const empty = { courses: [], sections: [], lectures: [], instructors: [], categories: [] };
  if (!query) return res.json(empty);
  const has = (s) => String(s || "").toLowerCase().includes(query);
  const out = { ...empty, courses: [], sections: [], lectures: [] };
  for (const c of COURSES) {
    if (has(c.cleanedName) || has(c.originalName))
      out.courses.push({ id: c.id, name: c.cleanedName, type: "course" });
    for (const s of c.sections) {
      if (has(s.cleanedName))
        out.sections.push({ id: s.id, name: s.cleanedName, courseId: c.id, courseName: c.cleanedName, type: "section" });
      for (const l of s.lectures)
        if (has(l.cleanedName) || has(l.originalName))
          out.lectures.push({ id: l.id, name: l.cleanedName, courseId: c.id, courseName: c.cleanedName, type: "lecture" });
    }
  }
  out.courses = out.courses.slice(0, limit);
  out.sections = out.sections.slice(0, limit);
  out.lectures = out.lectures.slice(0, limit);
  res.json(out);
});

// ----- rotas de controle, só do mock -----

app.get("/__mock/log", (req, res) => res.json(state.log));
app.get("/__mock/state", (req, res) =>
  res.json({
    lectureProgress: Object.fromEntries(state.lectureProgress),
    courseProgress: Object.fromEntries(state.courseProgress),
    enrollments: state.enrollments,
    deflang: USERS[0].deflang,
  }),
);
app.post("/__mock/reset", (req, res) => {
  state.lectureProgress.clear();
  state.courseProgress.clear();
  resetEnrollments();
  state.log.length = 0;
  USERS[0].deflang = "pt";
  res.json({ ok: true });
});
// Troca o segredo: todo token emitido até aqui passa a dar 401 (simula expiração).
app.post("/__mock/expire-tokens", (req, res) => {
  jwtSecret = crypto.randomBytes(16).toString("hex");
  res.json({ ok: true });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`VIDYA mock em http://0.0.0.0:${PORT} (vídeo: ${CODEC}). Login: rafael / senha123 (ou visita, senha vazia)`);
});
