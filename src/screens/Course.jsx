import { useEffect, useRef, useState } from "preact/hooks";
import { useApp } from "../app-context.js";
import { api } from "../lib/api.js";
import { focusEl, focusFirst, focusInScope } from "../lib/spatial.js";
import { formatDuration, formatTime, stripHtml } from "../lib/format.js";
import {
  continueTarget,
  flattenLectures,
  isVideo,
  lectureState,
  resumePosition,
  completedLectureIds,
} from "../lib/course.js";
import { Loading, ErrorBox } from "../components/Status.jsx";

const TYPE_LABEL = { pdf: "PDF", html: "HTML", txt: "Texto", zip: "ZIP", md: "Texto" };

export function Course(props) {
  const app = useApp();
  const params = props.params;
  const [data, setData] = useState(null); // { course, deflang }
  const [error, setError] = useState(null);
  const [reload, setReload] = useState(0);
  const wasActive = useRef(props.active);
  const autoDone = useRef(false);
  const rootRef = useRef(null);

  useEffect(
    function () {
      if (props.active && !wasActive.current) setReload((n) => n + 1);
      wasActive.current = props.active;
    },
    [props.active],
  );

  useEffect(
    function () {
      let alive = true;
      api.player(params.courseId).then(
        function (r) {
          if (!alive) return;
          const course = Array.isArray(r) ? r[0] : null;
          const extra = (Array.isArray(r) && r[1]) || {};
          if (!course) {
            setError("Curso não encontrado no servidor.");
            return;
          }
          course.sections = Array.isArray(course.sections) ? course.sections : [];
          course.sections.forEach((s) => (s.lectures = Array.isArray(s.lectures) ? s.lectures : []));
          course.courseprogresses = Array.isArray(course.courseprogresses) ? course.courseprogresses : [];
          setError(null);
          setData({ course: course, deflang: extra.deflang || null });
        },
        function (e) {
          if (alive && e.status !== 401) setError(e.message);
        },
      );
      return function () {
        alive = false;
      };
    },
    [params.courseId, reload],
  );

  function play(lecture, askResume) {
    if (!isVideo(lecture)) {
      app.toast("Este conteúdo (" + (TYPE_LABEL[lecture.type] || lecture.type) + ") não está disponível na TV.");
      return;
    }
    app.push("Player", {
      course: data.course,
      deflang: data.deflang,
      lectureId: lecture.id,
      resumeAt: askResume === false ? 0 : resumePosition(lecture),
    });
  }

  // Primeira carga: foco inicial e, vindo de "Continuar assistindo", já abre o player.
  useEffect(
    function () {
      if (!data || !props.active) return;
      if (params.autoContinue && !autoDone.current) {
        autoDone.current = true;
        const t = continueTarget(data.course);
        if (t) {
          play(t.lecture);
          return;
        }
      }
      if (focusInScope()) return;
      if (params.focusLectureId) {
        const el = rootRef.current.querySelector('[data-lecture-id="' + params.focusLectureId + '"]');
        if (el && focusEl(el)) return;
      }
      focusFirst();
    },
    [data],
  );

  if (error)
    return (
      <ErrorBox title="Não foi possível abrir o curso" message={error}>
        <button class="focusable btn" data-autofocus onClick={() => setReload(reload + 1)}>
          Tentar de novo
        </button>
        <button class="focusable btn" onClick={() => app.pop()}>
          Voltar
        </button>
      </ErrorBox>
    );
  if (!data) return <Loading />;

  const course = data.course;
  const flat = flattenLectures(course);
  const target = continueTarget(course);
  const done = completedLectureIds(course).size;
  const totalDuration = flat.reduce((t, f) => t + (Number(f.lecture.duration) || 0), 0);
  const description = stripHtml(course.description);
  let lastGroup = null;

  return (
    <div class="page course-page" ref={rootRef}>
      <header class="course-header">
        <h1 data-testid="course-title">{course.cleanedName}</h1>
        <p class="course-meta">
          {flat.length} aulas
          {totalDuration ? " · " + formatDuration(totalDuration) : ""}
          {flat.length ? " · " + Math.round((done / flat.length) * 100) + "% concluído" : ""}
        </p>
        {description ? <p class="course-description">{description}</p> : null}
        {target ? (
          <button
            class="focusable btn btn-primary btn-large"
            data-autofocus
            data-testid="continue-button"
            onClick={() => play(target.lecture)}
          >
            {target.started ? "Continuar: " + target.lecture.cleanedName : "Começar"}
          </button>
        ) : (
          <p class="empty">Este curso não tem aulas em vídeo.</p>
        )}
      </header>
      <div class="sections">
        {course.sections.map(function (section) {
          const groupHeader =
            section.groupName && section.groupName !== lastGroup ? (
              <h2 class="group-header" key={"g" + section.id}>
                {section.groupName}
              </h2>
            ) : null;
          lastGroup = section.groupName || null;
          return [
            groupHeader,
            <section class="section" key={section.id}>
              <h3 class="section-header">
                <span>{section.cleanedName}</span>
                <span class="section-duration">{formatDuration(section.duration)}</span>
              </h3>
              {section.lectures.map(function (lecture) {
                const video = isVideo(lecture);
                const st = lectureState(lecture);
                return (
                  <button
                    key={lecture.id}
                    class={"focusable lecture-row lecture-" + st.state + (video ? "" : " lecture-unavailable")}
                    data-lecture-id={lecture.id}
                    data-testid="lecture-row"
                    data-scroll="center"
                    onClick={() => play(lecture)}
                  >
                    <span class={"lecture-icon icon-" + (video ? st.state : "file")} aria-hidden="true" />
                    <span class="lecture-name">{lecture.cleanedName}</span>
                    <span class="lecture-status">
                      {!video
                        ? (TYPE_LABEL[lecture.type] || String(lecture.type || "").toUpperCase()) + " · não disponível na TV"
                        : st.state === "done"
                          ? "Concluída"
                          : st.state === "partial"
                            ? "Em andamento · " + st.percent + "%"
                            : ""}
                    </span>
                    <span class="lecture-duration">{video && lecture.duration ? formatTime(lecture.duration) : ""}</span>
                  </button>
                );
              })}
            </section>,
          ];
        })}
      </div>
    </div>
  );
}
