// Funções puras sobre a resposta de POST /api/course/player.

export const isVideo = (lecture) => !!lecture && lecture.type === "video";

// Lista plana das aulas na ordem de exibição (seções já vêm ordenadas).
export function flattenLectures(course) {
  const out = [];
  const sections = (course && course.sections) || [];
  for (let si = 0; si < sections.length; si++) {
    const section = sections[si];
    const lectures = section.lectures || [];
    for (let li = 0; li < lectures.length; li++) {
      out.push({ lecture: lectures[li], section: section, sectionIndex: si });
    }
  }
  return out;
}

export function findLecture(course, lectureId) {
  const flat = flattenLectures(course);
  for (let i = 0; i < flat.length; i++) if (flat[i].lecture.id === lectureId) return flat[i];
  return null;
}

// Próxima aula de vídeo depois de lectureId, atravessando seções e pulando
// PDF/ZIP/etc. null se não houver.
export function nextVideoLecture(course, lectureId) {
  const flat = flattenLectures(course);
  let i = 0;
  while (i < flat.length && flat[i].lecture.id !== lectureId) i++;
  for (i = i + 1; i < flat.length; i++) if (isVideo(flat[i].lecture)) return flat[i].lecture;
  return null;
}

export function prevVideoLecture(course, lectureId) {
  const flat = flattenLectures(course);
  let i = flat.length - 1;
  while (i >= 0 && flat[i].lecture.id !== lectureId) i--;
  for (i = i - 1; i >= 0; i--) if (isVideo(flat[i].lecture)) return flat[i].lecture;
  return null;
}

export function firstVideoLecture(course) {
  const flat = flattenLectures(course);
  for (let i = 0; i < flat.length; i++) if (isVideo(flat[i].lecture)) return flat[i].lecture;
  return null;
}

export function lectureProgress(lecture) {
  const lp = (lecture && lecture.lectureprogresses && lecture.lectureprogresses[0]) || null;
  return {
    completed: !!(lecture && lecture.lectureprogresses && lecture.lectureprogresses.some((p) => p.hasCompleted)),
    position: lp && lp.progress > 0 ? Number(lp.progress) : 0,
  };
}

// Estado para a lista: "done", "partial" (com percentual) ou "new".
export function lectureState(lecture) {
  const p = lectureProgress(lecture);
  if (p.completed) return { state: "done", percent: 100 };
  if (p.position > 0) {
    const d = Number(lecture.duration) || 0;
    const percent = d > 0 ? Math.min(99, Math.max(1, Math.round((p.position / d) * 100))) : 0;
    return { state: "partial", percent: percent };
  }
  return { state: "new", percent: 0 };
}

// Posição para oferecer "Retomar": só aula não concluída com progresso > 0.
export function resumePosition(lecture) {
  const p = lectureProgress(lecture);
  if (p.completed || p.position <= 0) return 0;
  // Perto do fim não vale a pena retomar.
  const d = Number(lecture.duration) || 0;
  if (d > 0 && p.position >= d - 5) return 0;
  return p.position;
}

// Aula do botão "Continuar"/"Começar".
// courseprogresses[0].LectureId é a última assistida; se ela já foi
// concluída, segue para a próxima de vídeo.
export function continueTarget(course) {
  const cp = course && course.courseprogresses && course.courseprogresses[0];
  const lastId = cp && cp.LectureId;
  const last = lastId ? findLecture(course, lastId) : null;
  if (last && isVideo(last.lecture)) {
    if (!lectureProgress(last.lecture).completed) return { lecture: last.lecture, started: true };
    const next = nextVideoLecture(course, lastId);
    if (next) return { lecture: next, started: true };
    return { lecture: last.lecture, started: true };
  }
  const first = firstVideoLecture(course);
  return first ? { lecture: first, started: false } : null;
}

// Corpo de POST /api/course/progress/courseprogress, como o player web:
// conta todas as aulas (inclusive não vídeo) no total.
export function courseProgressBody(course, completedIds) {
  const total = flattenLectures(course).length;
  const done = completedIds.size;
  return {
    CourseId: course.id,
    progress: total ? (done / total).toFixed(2) : "0.00",
    hasCompleted: total > 0 && done === total,
  };
}

export function completedLectureIds(course) {
  const ids = new Set();
  flattenLectures(course).forEach((f) => {
    if (lectureProgress(f.lecture).completed) ids.add(f.lecture.id);
  });
  return ids;
}
