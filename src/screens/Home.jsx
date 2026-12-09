import { useEffect, useRef, useState } from "preact/hooks";
import { useApp, useKeys } from "../app-context.js";
import { api } from "../lib/api.js";
import { KEY } from "../lib/keys.js";
import { focusEl, focusFirst, focusInScope } from "../lib/spatial.js";
import { courseAuthors, courseCardInfo } from "../lib/format.js";
import { CourseCard } from "../components/CourseCard.jsx";
import { Loading, ErrorBox } from "../components/Status.jsx";

const asArray = (v) => (Array.isArray(v) ? v : []);

export function Home(props) {
  const app = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [reload, setReload] = useState(0);
  const wasActive = useRef(props.active);

  // Recarrega ao voltar para cá (o "continuar assistindo" mudou).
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
      setError(null);
      Promise.all([
        api.home().catch(function (e) {
          if (e.status === 401) throw e;
          return null; // a tela funciona sem /api/home
        }),
        api.courses(),
      ]).then(
        function (r) {
          if (!alive) return;
          const home = r[0] || {};
          const courses = asArray(r[1]);
          // VIDYA 1.5.0+: "Meus cursos" (inscritos) + "Explorar cursos" (o resto
          // do catálogo). Servidor antigo, sem myCourses: só "Todos os cursos".
          const mine = Array.isArray(home.myCourses) ? home.myCourses : null;
          const mineIds = {};
          (mine || []).forEach((c) => (mineIds[c.id] = true));
          setData({
            continueWatching: asArray(home.continueWatching).filter((i) => i && i.course && i.course.id),
            myCourses: mine,
            courses: mine ? courses.filter((c) => !mineIds[c.id] && !c.enrolled) : courses,
          });
        },
        function (e) {
          if (alive && e.status !== 401) setError(e.message);
        },
      );
      return function () {
        alive = false;
      };
    },
    [reload],
  );

  // Na primeira carga o foco vai para o primeiro cartão (data-autofocus),
  // não para o botão Buscar do cabeçalho. Nas recargas, fica onde estava.
  const firstLoad = useRef(true);
  useEffect(
    function () {
      if (!(data || error) || !props.active) return;
      if (firstLoad.current || !focusInScope()) focusFirst();
      firstLoad.current = false;
    },
    [data, error],
  );

  useKeys(function (key) {
    if (key === KEY.RED) {
      app.push("Search");
      return true;
    }
    if (key === KEY.BLUE) {
      app.push("Settings");
      return true;
    }
    return false;
  });

  const open = (courseId, extra) => app.push("Course", Object.assign({ courseId: courseId }, extra));

  return (
    <div class="page">
      <header class="page-header home-header">
        <h1 class="brand">VIDYA</h1>
        <div class="row">
          <button class="focusable btn" onClick={() => app.push("Search")} data-testid="nav-search">
            Buscar
          </button>
          <button class="focusable btn" onClick={() => app.push("Settings")} data-testid="nav-settings">
            Configurações
          </button>
        </div>
      </header>
      {error ? (
        <ErrorBox title="Não foi possível carregar os cursos" message={error}>
          <button class="focusable btn" data-autofocus onClick={() => setReload(reload + 1)}>
            Tentar de novo
          </button>
        </ErrorBox>
      ) : !data ? (
        <Loading />
      ) : (
        <div>
          {data.continueWatching.length ? (
            <section class="shelf" data-testid="continue-row">
              <h2>Continuar assistindo</h2>
              <div class="hscroll">
                {data.continueWatching.map((item, i) => (
                  <CourseCard
                    key={item.id || item.course.id}
                    wide
                    autofocus={i === 0}
                    title={item.course.cleanedName}
                    subtitle={item.lecture && item.lecture.cleanedName}
                    photo={item.course.photo}
                    progress={Number(item.progress) || 0}
                    testid="continue-card"
                    onSelect={() => open(item.course.id, { autoContinue: true })}
                  />
                ))}
              </div>
            </section>
          ) : null}
          {data.myCourses ? (
            <section class="shelf" data-testid="my-courses">
              <h2>Meus cursos</h2>
              {data.myCourses.length ? (
                <div class="grid">
                  {data.myCourses.map((c, i) => (
                    <CourseCard
                      key={c.id}
                      autofocus={i === 0 && !data.continueWatching.length}
                      title={c.cleanedName}
                      subtitle={courseAuthors(c)}
                      detail={courseCardInfo(c)}
                      photo={c.photo}
                      progress={Number(c.progress) || 0}
                      testid="my-course-card"
                      onSelect={() => open(c.id)}
                    />
                  ))}
                </div>
              ) : (
                <div class="empty">
                  <p>
                    {data.courses.length
                      ? "Você ainda não se inscreveu em nenhum curso."
                      : "Nenhum curso no servidor ainda."}
                  </p>
                  {data.courses.length ? (
                    <button
                      class="focusable btn"
                      onClick={() => focusEl(document.querySelector('.screen.active [data-testid="course-card"]'))}
                    >
                      Explorar cursos
                    </button>
                  ) : null}
                </div>
              )}
            </section>
          ) : null}
          {!data.myCourses || data.courses.length ? (
            <section class="shelf" data-testid="explore">
              <h2>{data.myCourses ? "Explorar cursos" : "Todos os cursos"}</h2>
              {data.courses.length ? (
                <div class="grid">
                  {data.courses.map((c, i) => (
                    <CourseCard
                      key={c.id}
                      autofocus={i === 0 && !data.continueWatching.length && !(data.myCourses && data.myCourses.length)}
                      title={c.cleanedName || c.originalName}
                      subtitle={courseAuthors(c)}
                      detail={courseCardInfo(c)}
                      photo={c.photo}
                      testid="course-card"
                      onSelect={() => open(c.id)}
                    />
                  ))}
                </div>
              ) : (
                <p class="empty">Nenhum curso no servidor ainda.</p>
              )}
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
