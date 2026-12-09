import { useEffect, useRef, useState } from "preact/hooks";
import { useApp, useKeys } from "../app-context.js";
import { api, urls } from "../lib/api.js";
import { KEY } from "../lib/keys.js";
import { focusFirst } from "../lib/spatial.js";
import { formatTime } from "../lib/format.js";
import { createWatchAccumulator, INTERVAL } from "../lib/watchtime.js";
import { findLecture, nextVideoLecture, prevVideoLecture, completedLectureIds, courseProgressBody } from "../lib/course.js";
import { Dialog } from "../components/Dialog.jsx";
import { seekStep, clampSeek } from "../lib/seek.js";

const OSD_TIMEOUT = 4000;
const PANEL_TIMEOUT = 8000;
const SEEK_COMMIT_DELAY = 500;
const AUTOPLAY_SECONDS = 5;


const MEDIA_ERRORS = {
  1: "A reprodução foi interrompida.",
  2: "Erro de rede ao carregar o vídeo.",
  3: "A TV não conseguiu decodificar este vídeo.",
  4: "A TV não suporta o formato deste vídeo.",
};

let preferredLang; // escolha de legenda vale para as próximas aulas desta sessão

export function Player(props) {
  const app = useApp();
  const p = props.params;
  const course = p.course;
  const videoRef = useRef(null);
  const [lectureId, setLectureId] = useState(p.lectureId);
  const [loadSeq, setLoadSeq] = useState(0); // força recarregar a mesma aula ("Tentar de novo")
  const [phase, setPhase] = useState(p.resumeAt > 0 ? "resume" : "playing"); // resume | playing | ended | finished | error
  const [paused, setPaused] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [osd, setOsd] = useState(true);
  const [panel, setPanel] = useState(false);
  const [subMenu, setSubMenu] = useState(false);
  const [pendingSeek, setPendingSeek] = useState(null);
  const [mediaError, setMediaError] = useState(null);
  const [countdown, setCountdown] = useState(AUTOPLAY_SECONDS);
  const [trackUrls, setTrackUrls] = useState({}); // pathId -> blob URL
  const [subLang, setSubLang] = useState(function () {
    return preferredLang !== undefined ? preferredLang : p.deflang || null;
  });

  const found = findLecture(course, lectureId);
  const lecture = found ? found.lecture : null;
  const subtitles = (lecture && Array.isArray(lecture.subtitles) ? lecture.subtitles : []).filter((s) => s && s.pathId);
  const next = nextVideoLecture(course, lectureId);
  const prev = prevVideoLecture(course, lectureId);

  const acc = useRef(createWatchAccumulator());
  const completed = useRef(completedLectureIds(course));
  const startAt = useRef(0);
  const osdTimer = useRef(null);
  const panelTimer = useRef(null);
  const seekTimer = useRef(null);
  const seekRepeat = useRef(0);
  const lastSeekKey = useRef(0);
  const endedRef = useRef(false);
  const lectureRef = useRef(lectureId);
  lectureRef.current = lectureId;

  // ---------- progresso ----------

  function sendWatch(seconds, position, id) {
    api
      .watchtime({ seconds: seconds, lectureId: id || lectureRef.current, courseId: course.id, progress: Math.floor(position) })
      .catch(function () {});
  }

  // Envio final ao sair/trocar de aula: guarda a posição de retomada.
  function flush() {
    const v = videoRef.current;
    if (!v || endedRef.current || phase === "resume") return;
    const pos = v.currentTime || 0;
    const secs = Math.round(acc.current.drain());
    if (pos > 0) sendWatch(secs, pos);
  }

  function updateLocalProgress(id, progress) {
    const f = findLecture(course, id);
    if (f) f.lecture.lectureprogresses = [progress];
  }

  async function markCompleted(id) {
    if (completed.current.has(id)) return;
    completed.current.add(id);
    updateLocalProgress(id, { hasCompleted: true, progress: 0 });
    try {
      await api.lectureComplete(id, course.id);
      await api.courseProgress(courseProgressBody(course, completed.current));
    } catch (e) {
      /* 401 já tratado pelo App; o resto não impede o autoplay */
    }
  }

  // ---------- troca de aula ----------

  function goTo(target, resumeAt) {
    if (!target) return;
    flush();
    endedRef.current = false;
    startAt.current = resumeAt || 0;
    setMediaError(null);
    setPendingSeek(null);
    setPanel(false);
    setSubMenu(false);
    setTime(0);
    setDuration(0);
    setCountdown(AUTOPLAY_SECONDS);
    setPhase("playing");
    setLectureId(target.id);
    setLoadSeq((n) => n + 1);
  }

  function exit() {
    flush();
    app.pop();
  }

  // ---------- vídeo ----------

  useEffect(
    function () {
      const v = videoRef.current;
      if (!v || !lecture) return;
      endedRef.current = false;
      acc.current.reset();
      v.src = urls.stream(lecture.id);
      v.load();
      if (phase === "playing") startPlayback();
      return function () {
        v.removeAttribute("src");
        try {
          v.load();
        } catch (e) {
          /* ignora */
        }
      };
    },
    [lectureId, loadSeq],
  );

  function startPlayback() {
    const v = videoRef.current;
    if (!v) return;
    const pos = startAt.current;
    function go() {
      if (pos > 0 && Math.abs(v.currentTime - pos) > 1) v.currentTime = pos;
      acc.current.reset(pos);
      const r = v.play();
      if (r && r.catch) r.catch(function () {});
    }
    if (v.readyState >= 1) go();
    else v.addEventListener("loadedmetadata", go, { once: true });
  }

  function chooseResume(resume) {
    startAt.current = resume ? p.resumeAt : 0;
    setPhase("playing");
    startPlayback();
  }

  useEffect(function () {
    const v = videoRef.current;
    function onTime() {
      setTime(v.currentTime);
      if (acc.current.update(v.currentTime)) sendWatch(INTERVAL, v.currentTime);
    }
    function onMeta() {
      setDuration(v.duration || 0);
      applyTracks();
    }
    function onPlay() {
      setPaused(false);
      bumpOsd();
    }
    function onPause() {
      setPaused(true);
      setOsd(true);
    }
    function onEnded() {
      endedRef.current = true;
      setPaused(true);
      const id = lectureRef.current;
      markCompleted(id);
      setPhase(nextVideoLecture(course, id) ? "ended" : "finished");
    }
    function onError() {
      if (!v.getAttribute("src")) return;
      const code = v.error ? v.error.code : 0;
      setMediaError(code);
      setPhase("error");
      // Token vencido também aparece como erro de mídia; a checagem leva ao login se for o caso.
      api.user().catch(function () {});
    }
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("durationchange", onMeta);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("ended", onEnded);
    v.addEventListener("error", onError);
    // App em segundo plano (botão Home do controle): pausa e salva.
    function onVisibility() {
      if (document.hidden && !v.paused) {
        v.pause();
        const secs = Math.round(acc.current.drain());
        sendWatch(secs, v.currentTime);
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    return function () {
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("durationchange", onMeta);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("ended", onEnded);
      v.removeEventListener("error", onError);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // ---------- legendas ----------
  // O VTT é baixado com fetch e vira blob: URL. Assim a <track> é same-origin e
  // o <video> não precisa de crossorigin (que poria o stream em modo CORS).

  useEffect(
    function () {
      let alive = true;
      const created = [];
      setTrackUrls({});
      subtitles.forEach(function (s) {
        fetch(urls.subtitle(s.pathId))
          .then((r) => (r.ok ? r.text() : Promise.reject(new Error("HTTP " + r.status))))
          .then(function (text) {
            if (!alive) return;
            const url = URL.createObjectURL(new Blob([text], { type: "text/vtt" }));
            created.push(url);
            setTrackUrls((m) => Object.assign({}, m, { [s.pathId]: url }));
          })
          .catch(function () {});
      });
      return function () {
        alive = false;
        created.forEach((u) => URL.revokeObjectURL(u));
      };
    },
    [lectureId],
  );

  function activeSubtitle() {
    for (let i = 0; i < subtitles.length; i++) if (subtitles[i].language === subLang) return subtitles[i];
    return null;
  }

  const activeTrackId = useRef(null);
  function applyTracks() {
    const v = videoRef.current;
    if (!v) return;
    const active = activeSubtitle();
    activeTrackId.current = active ? "sub-" + active.pathId : null;
    enforceTracks();
  }
  // Só mexe no que está diferente: sem mudança, o navegador não dispara
  // "change" de novo (não entra em laço).
  function enforceTracks() {
    const v = videoRef.current;
    if (!v) return;
    for (let i = 0; i < v.textTracks.length; i++) {
      const t = v.textTracks[i];
      const mode = t.id === activeTrackId.current ? "showing" : "disabled";
      if (t.mode !== mode) t.mode = mode;
    }
  }

  useEffect(applyTracks, [subLang, trackUrls, lectureId]);

  // O Chromium escolhe sozinho uma faixa no idioma do sistema logo depois que
  // ela entra no <video>, às vezes depois do applyTracks. Reaplica a escolha.
  useEffect(function () {
    const list = videoRef.current && videoRef.current.textTracks;
    if (!list || !list.addEventListener) return undefined;
    list.addEventListener("addtrack", enforceTracks);
    list.addEventListener("change", enforceTracks);
    return function () {
      list.removeEventListener("addtrack", enforceTracks);
      list.removeEventListener("change", enforceTracks);
    };
  }, []);

  function pickSubtitle(lang) {
    preferredLang = lang;
    setSubLang(lang);
    setSubMenu(false);
    if (lang) api.subtitlePreference(lang).catch(function () {});
  }

  // ---------- OSD ----------

  function bumpOsd() {
    setOsd(true);
    clearTimeout(osdTimer.current);
    osdTimer.current = setTimeout(function () {
      const v = videoRef.current;
      if (v && !v.paused) setOsd(false);
    }, OSD_TIMEOUT);
  }

  function bumpPanel() {
    clearTimeout(panelTimer.current);
    panelTimer.current = setTimeout(function () {
      const v = videoRef.current;
      if (v && !v.paused) setPanel(false);
    }, PANEL_TIMEOUT);
  }

  useEffect(
    function () {
      if (panel) {
        focusFirst(document.querySelector(".player-panel"));
        bumpPanel();
      } else if (document.activeElement && document.activeElement.closest(".player-panel")) {
        document.activeElement.blur();
      }
    },
    [panel],
  );

  useEffect(function () {
    return function () {
      clearTimeout(osdTimer.current);
      clearTimeout(panelTimer.current);
      clearTimeout(seekTimer.current);
    };
  }, []);

  // ---------- seek ----------

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      const r = v.play();
      if (r && r.catch) r.catch(function () {});
    } else v.pause();
    bumpOsd();
  }

  function seekBy(delta, e) {
    const v = videoRef.current;
    if (!v || !v.duration) return;
    const now = Date.now();
    const repeating = (e && e.repeat) || now - lastSeekKey.current < 350;
    seekRepeat.current = repeating ? seekRepeat.current + 1 : 0;
    lastSeekKey.current = now;
    const step = Math.abs(delta) === 10 ? seekStep(seekRepeat.current) : Math.abs(delta);
    setPendingSeek(function (prevTarget) {
      const base = prevTarget === null ? v.currentTime : prevTarget;
      return clampSeek(base, delta < 0 ? -step : step, v.duration);
    });
    bumpOsd();
    clearTimeout(seekTimer.current);
    seekTimer.current = setTimeout(commitSeek, SEEK_COMMIT_DELAY);
  }

  const pendingRef = useRef(null);
  pendingRef.current = pendingSeek;
  function commitSeek() {
    const v = videoRef.current;
    const target = pendingRef.current;
    if (v && target !== null) v.currentTime = target;
    setPendingSeek(null);
    seekRepeat.current = 0;
  }

  // ---------- teclas ----------

  useKeys(function (key, e) {
    if (phase !== "playing") return false; // diálogos tratam as teclas deles
    if (subMenu) return false;
    if (panel) {
      bumpPanel();
      if (key === KEY.BACK) {
        setPanel(false);
        return true;
      }
      if (key === KEY.PLAY || key === KEY.PAUSE || key === KEY.PLAY_PAUSE) {
        togglePlay();
        return true;
      }
      return false; // setas e OK navegam nos botões
    }
    switch (key) {
      case KEY.OK:
      case KEY.PLAY_PAUSE:
        togglePlay();
        return true;
      case KEY.PLAY:
        if (videoRef.current && videoRef.current.paused) togglePlay();
        else bumpOsd();
        return true;
      case KEY.PAUSE:
        if (videoRef.current && !videoRef.current.paused) togglePlay();
        else bumpOsd();
        return true;
      case KEY.LEFT:
        seekBy(-10, e);
        return true;
      case KEY.RIGHT:
        seekBy(10, e);
        return true;
      case KEY.REW:
        seekBy(-30, e);
        return true;
      case KEY.FF:
        seekBy(30, e);
        return true;
      case KEY.UP:
      case KEY.DOWN:
        bumpOsd();
        setPanel(true);
        return true;
      case KEY.STOP:
      case KEY.BACK:
        exit();
        return true;
      default:
        bumpOsd();
        return true;
    }
  });

  // ---------- fim do vídeo: contagem para a próxima ----------

  useEffect(
    function () {
      if (phase !== "ended") return;
      setCountdown(AUTOPLAY_SECONDS);
      const timer = setInterval(function () {
        setCountdown(function (c) {
          if (c <= 1) {
            clearInterval(timer);
            goTo(nextVideoLecture(course, lectureRef.current));
            return 0;
          }
          return c - 1;
        });
      }, 1000);
      return function () {
        clearInterval(timer);
      };
    },
    [phase],
  );

  // Magic Remote: mexer o ponteiro mostra a barra.
  function onPointerMove() {
    if (phase === "playing") bumpOsd();
  }

  const shownTime = pendingSeek !== null ? pendingSeek : time;
  const pct = duration ? Math.min(100, (shownTime / duration) * 100) : 0;
  const activeSub = activeSubtitle();
  const showOsd = phase === "playing" && (osd || panel || paused || pendingSeek !== null);

  return (
    <div class="player" onMouseMove={onPointerMove} data-testid="player" data-lecture-id={lectureId}>
      <video ref={videoRef} class="player-video" preload="auto" playsInline data-testid="video" onClick={togglePlay}>
        {subtitles.map((s) =>
          trackUrls[s.pathId] ? (
            <track
              key={s.pathId}
              id={"sub-" + s.pathId}
              kind="subtitles"
              srcLang={s.language}
              label={s.language}
              src={trackUrls[s.pathId]}
            />
          ) : null,
        )}
      </video>

      <div class={"player-osd" + (showOsd ? " visible" : "")} data-testid="osd">
        <div class="osd-top">
          <div class="osd-section">{found ? found.section.cleanedName : ""}</div>
          <div class="osd-title" data-testid="player-title">
            {lecture ? lecture.cleanedName : ""}
          </div>
        </div>
        <div class="osd-bottom">
          <div class="osd-bar">
            <div class="osd-bar-fill" style={{ width: pct + "%" }} />
            <div class="osd-bar-knob" style={{ left: pct + "%" }} />
          </div>
          <div class="osd-times">
            <span data-testid="current-time">
              <i class={paused ? "icon-pause" : "icon-play"} aria-label={paused ? "pausado" : "reproduzindo"} />
              {formatTime(shownTime)}
            </span>
            <span class="osd-hint">
              {panel ? "Voltar fecha o menu" : "OK pausa · ←/→ 10 s · ↑/↓ menu · Voltar sai"}
            </span>
            <span>{formatTime(duration)}</span>
          </div>
          {panel ? (
            <div class="player-panel row" data-testid="player-panel">
              <button class="focusable btn" disabled={!prev} onClick={() => goTo(prev)}>
                Anterior
              </button>
              <button class="focusable btn" data-autofocus onClick={togglePlay}>
                {paused ? "Reproduzir" : "Pausar"}
              </button>
              <button class="focusable btn" disabled={!next} onClick={() => goTo(next)}>
                Próxima
              </button>
              <button
                class="focusable btn"
                disabled={!subtitles.length}
                onClick={() => setSubMenu(true)}
                data-testid="subtitle-button"
              >
                Legendas: {activeSub ? activeSub.language.toUpperCase() : "desligadas"}
              </button>
              <button class="focusable btn" onClick={exit}>
                Sair
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {subMenu ? (
        <Dialog title="Legendas" onBack={() => setSubMenu(false)} testid="subtitle-menu">
          <div class="column">
            <button class={"focusable btn" + (!activeSub ? " selected" : "")} onClick={() => pickSubtitle(null)}>
              Desligadas
            </button>
            {subtitles.map((s) => (
              <button
                key={s.pathId}
                class={"focusable btn" + (activeSub === s ? " selected" : "")}
                data-autofocus={activeSub === s ? "" : undefined}
                onClick={() => pickSubtitle(s.language)}
              >
                {s.language.toUpperCase()} {s.cleanedName ? "· " + s.cleanedName : ""}
              </button>
            ))}
          </div>
        </Dialog>
      ) : null}

      {phase === "resume" ? (
        <Dialog
          title={lecture ? lecture.cleanedName : ""}
          message="Você já começou esta aula."
          onBack={exit}
          testid="resume-dialog"
        >
          <div class="row">
            <button class="focusable btn btn-primary" data-autofocus onClick={() => chooseResume(true)}>
              Retomar em {formatTime(p.resumeAt)}
            </button>
            <button class="focusable btn" onClick={() => chooseResume(false)}>
              Do início
            </button>
          </div>
        </Dialog>
      ) : null}

      {phase === "ended" && next ? (
        <Dialog title="A seguir" message={next.cleanedName} onBack={exit} testid="next-dialog">
          <p class="countdown">Começa em {countdown} s</p>
          <div class="row">
            <button class="focusable btn btn-primary" data-autofocus onClick={() => goTo(next)}>
              Assistir agora
            </button>
            <button class="focusable btn" onClick={exit}>
              Voltar ao curso
            </button>
          </div>
        </Dialog>
      ) : null}

      {phase === "finished" ? (
        <Dialog title="Fim do curso" message="Você chegou à última aula em vídeo." onBack={exit} testid="finished-dialog">
          <button class="focusable btn btn-primary" data-autofocus onClick={exit}>
            Voltar ao curso
          </button>
        </Dialog>
      ) : null}

      {phase === "error" ? (
        <Dialog title="Não foi possível reproduzir" onBack={exit} testid="error-dialog" class="dialog-error">
          <p class="dialog-message">{MEDIA_ERRORS[mediaError] || "Erro desconhecido."}</p>
          {mediaError === 3 || mediaError === 4 ? (
            <p class="dialog-hint">
              O formato pode ser incompatível com a TV: MKV com áudio DTS e AVI com codecs antigos não tocam no LG A1. No
              servidor, rode tools/audit-media.sh para achar esses arquivos e tools/fix-media.sh para gerar uma cópia
              compatível.
            </p>
          ) : null}
          <p class="dialog-hint">
            Aula: {lecture ? lecture.cleanedName : "?"} · código {mediaError || "?"}
          </p>
          <div class="row">
            {next ? (
              <button class="focusable btn btn-primary" data-autofocus onClick={() => goTo(next)}>
                Pular para a próxima aula
              </button>
            ) : null}
            <button class="focusable btn" onClick={() => goTo(lecture, Math.floor(time))}>
              Tentar de novo
            </button>
            <button class="focusable btn" onClick={exit}>
              Voltar ao curso
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

