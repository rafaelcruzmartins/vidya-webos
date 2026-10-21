import { test } from "node:test";
import assert from "node:assert/strict";
import {
  flattenLectures,
  nextVideoLecture,
  prevVideoLecture,
  continueTarget,
  resumePosition,
  lectureState,
  courseProgressBody,
  completedLectureIds,
} from "../../src/lib/course.js";

const lec = (id, type, extra) => Object.assign({ id, type: type || "video", duration: 100, lectureprogresses: [] }, extra);

const course = () => ({
  id: "C",
  sections: [
    { id: "s1", lectures: [lec("a1"), lec("a2", "pdf"), lec("a3")] },
    { id: "s2", lectures: [lec("b1", "zip"), lec("b2", "md")] },
    { id: "s3", lectures: [lec("c1"), lec("c2")] },
  ],
  courseprogresses: [],
});

test("ordem plana segue seções e aulas", () => {
  assert.deepEqual(
    flattenLectures(course()).map((f) => f.lecture.id),
    ["a1", "a2", "a3", "b1", "b2", "c1", "c2"],
  );
});

test("próxima aula pula não vídeo e atravessa seções", () => {
  const c = course();
  assert.equal(nextVideoLecture(c, "a1").id, "a3");
  assert.equal(nextVideoLecture(c, "a3").id, "c1"); // pula a seção inteira de não vídeo
  assert.equal(nextVideoLecture(c, "c2"), null);
  assert.equal(nextVideoLecture(c, "a2").id, "a3"); // a partir de um PDF
});

test("aula anterior pula não vídeo", () => {
  const c = course();
  assert.equal(prevVideoLecture(c, "c1").id, "a3");
  assert.equal(prevVideoLecture(c, "a3").id, "a1");
  assert.equal(prevVideoLecture(c, "a1"), null);
});

test("continuar: sem histórico começa na primeira aula de vídeo", () => {
  const c = course();
  c.sections[0].lectures[0].type = "pdf";
  const t = continueTarget(c);
  assert.equal(t.lecture.id, "a3");
  assert.equal(t.started, false);
});

test("continuar: última aula não concluída", () => {
  const c = course();
  c.courseprogresses = [{ LectureId: "a3" }];
  assert.equal(continueTarget(c).lecture.id, "a3");
});

test("continuar: última aula concluída vai para a próxima de vídeo", () => {
  const c = course();
  c.courseprogresses = [{ LectureId: "a3" }];
  c.sections[0].lectures[2].lectureprogresses = [{ hasCompleted: true, progress: 0 }];
  assert.equal(continueTarget(c).lecture.id, "c1");
});

test("retomada só para aula não concluída com progresso", () => {
  assert.equal(resumePosition(lec("x", "video", { lectureprogresses: [{ hasCompleted: false, progress: 42 }] })), 42);
  assert.equal(resumePosition(lec("x", "video", { lectureprogresses: [{ hasCompleted: true, progress: 42 }] })), 0);
  assert.equal(resumePosition(lec("x", "video", { lectureprogresses: [{ hasCompleted: null, progress: 0 }] })), 0);
  assert.equal(resumePosition(lec("x")), 0);
  assert.equal(resumePosition(lec("x", "video", { lectureprogresses: [{ hasCompleted: false, progress: 98 }] })), 0);
});

test("estado da aula", () => {
  assert.deepEqual(lectureState(lec("x")), { state: "new", percent: 0 });
  assert.deepEqual(lectureState(lec("x", "video", { lectureprogresses: [{ progress: 25 }] })), { state: "partial", percent: 25 });
  assert.equal(lectureState(lec("x", "video", { lectureprogresses: [{ hasCompleted: true }] })).state, "done");
});

test("progresso do curso igual ao player web (todas as aulas no total)", () => {
  const c = course();
  c.sections[0].lectures[0].lectureprogresses = [{ hasCompleted: true }];
  const ids = completedLectureIds(c);
  assert.deepEqual([...ids], ["a1"]);
  ids.add("a3");
  assert.deepEqual(courseProgressBody(c, ids), { CourseId: "C", progress: "0.29", hasCompleted: false });
  flattenLectures(c).forEach((f) => ids.add(f.lecture.id));
  assert.deepEqual(courseProgressBody(c, ids), { CourseId: "C", progress: "1.00", hasCompleted: true });
});
