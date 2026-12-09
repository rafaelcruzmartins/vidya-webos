import { useEffect, useRef, useState } from "preact/hooks";
import { useApp } from "../app-context.js";
import { api } from "../lib/api.js";

export function Search() {
  const app = useApp();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const seq = useRef(0);

  useEffect(
    function () {
      const q = query.trim();
      if (q.length < 2) {
        setResults(null);
        return;
      }
      const my = ++seq.current;
      const timer = setTimeout(function () {
        api.search(q, 10).then(
          function (r) {
            if (my !== seq.current) return;
            setError(null);
            setResults(r || {});
          },
          function (e) {
            if (my === seq.current && e.status !== 401) setError(e.message);
          },
        );
      }, 400);
      return function () {
        clearTimeout(timer);
      };
    },
    [query],
  );

  const items = [];
  if (results) {
    (results.courses || []).forEach((c) =>
      items.push({ key: "c" + c.id, kind: "Curso", name: c.name, courseId: c.id }),
    );
    (results.lectures || []).forEach((l) =>
      items.push({ key: "l" + l.id, kind: "Aula", name: l.name, detail: l.courseName, courseId: l.courseId, lectureId: l.id }),
    );
    (results.sections || []).forEach((s) =>
      items.push({ key: "s" + s.id, kind: "Módulo", name: s.name, detail: s.courseName, courseId: s.courseId }),
    );
  }

  return (
    <div class="page">
      <header class="page-header">
        <h1>Buscar</h1>
      </header>
      <form onSubmit={(e) => e.preventDefault()}>
        <input
          class="focusable input input-search"
          data-autofocus
          type="search"
          placeholder="Curso, módulo ou aula"
          autocomplete="off"
          spellcheck={false}
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
          data-testid="search-input"
        />
      </form>
      {error ? <p class="form-error">{error}</p> : null}
      {results && !items.length ? <p class="empty">Nada encontrado para “{query.trim()}”.</p> : null}
      <div class="list" data-testid="search-results">
        {items.map((it) =>
          it.courseId ? (
            <button
              key={it.key}
              class="focusable list-row"
              data-scroll="center"
              onClick={() => app.push("Course", { courseId: it.courseId, focusLectureId: it.lectureId })}
            >
              <span class="badge">{it.kind}</span>
              <span class="list-title">{it.name}</span>
              {it.detail ? <span class="list-detail">{it.detail}</span> : null}
            </button>
          ) : null,
        )}
      </div>
    </div>
  );
}
