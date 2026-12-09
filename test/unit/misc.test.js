import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeServerUrl } from "../../src/lib/server-url.js";
import { formatTime, formatDuration, stripHtml } from "../../src/lib/format.js";
import { keyFromEvent, KEY } from "../../src/lib/keys.js";

test("normaliza endereço do servidor", () => {
  assert.equal(normalizeServerUrl("192.168.1.50:31415"), "http://192.168.1.50:31415");
  assert.equal(normalizeServerUrl(" 192.168.1.50 "), "http://192.168.1.50:31415");
  assert.equal(normalizeServerUrl("http://192.168.1.50:31415/"), "http://192.168.1.50:31415");
  assert.equal(normalizeServerUrl("HTTP://Servidor.local:8080"), "http://servidor.local:8080");
  assert.equal(normalizeServerUrl("https://vidya.example.com"), "https://vidya.example.com");
  assert.equal(normalizeServerUrl("nas.local/vidya/"), "http://nas.local:31415/vidya");
  assert.equal(normalizeServerUrl(""), null);
  assert.equal(normalizeServerUrl("ftp://x"), null);
  assert.equal(normalizeServerUrl("um endereço"), null);
});

test("formata tempos", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(75.9), "1:15");
  assert.equal(formatTime(3725), "1:02:05");
  assert.equal(formatDuration(45), "45 s");
  assert.equal(formatDuration(720), "12 min");
  assert.equal(formatDuration(3900), "1 h 05 min");
  assert.equal(formatDuration(0), "");
  assert.equal(stripHtml("<p>Olá&nbsp;<b>mundo</b></p>"), "Olá mundo");
});

test("teclas: Backspace e espaço só fora de campo de texto", () => {
  const input = { tagName: "INPUT", type: "text" };
  const div = { tagName: "DIV" };
  assert.equal(keyFromEvent({ keyCode: 461 }, input), KEY.BACK);
  assert.equal(keyFromEvent({ keyCode: 8 }, div), KEY.BACK);
  assert.equal(keyFromEvent({ keyCode: 8 }, input), null);
  assert.equal(keyFromEvent({ keyCode: 32 }, div), KEY.PLAY_PAUSE);
  assert.equal(keyFromEvent({ keyCode: 32 }, input), null);
  assert.equal(keyFromEvent({ keyCode: 415 }, div), KEY.PLAY);
  assert.equal(keyFromEvent({ keyCode: 65 }, div), null);
});

import { seekStep, clampSeek } from "../../src/lib/seek.js";

test("seek acelera ao segurar e fica dentro do vídeo", () => {
  assert.deepEqual([0, 4, 5, 9, 10, 14, 15, 40].map(seekStep), [10, 10, 20, 20, 30, 30, 60, 60]);
  assert.equal(clampSeek(5, -10, 100), 0);
  assert.equal(clampSeek(95, 10, 100), 99.5);
  assert.equal(clampSeek(50, 10, 100), 60);
});

test("cartão de curso: módulos, aulas e autor; tolera servidor antigo", async () => {
  const { courseCardInfo, courseAuthors } = await import("../../src/lib/format.js");
  assert.equal(courseCardInfo({ sectionCount: 1, lectureCount: 12 }), "1 módulo · 12 aulas");
  assert.equal(courseCardInfo({ sectionCount: 3, lectureCount: 1 }), "3 módulos · 1 aula");
  assert.equal(courseCardInfo({ cleanedName: "x" }), "");
  assert.equal(courseCardInfo(null), "");
  assert.equal(courseAuthors({ instructors: [{ name: "Ana" }, { name: "Bia" }] }), "Ana, Bia");
  assert.equal(courseAuthors({}), "");
});

test("capa .avif: tenta .webp de mesmo nome antes (Chromium 79 não abre AVIF)", async () => {
  const { urls } = await import("../../src/lib/api.js");
  const { session } = await import("../../src/lib/session.js");
  session.server = "http://srv:31415";
  assert.deepEqual(urls.covers("/assets/capa-1.avif"), [
    "http://srv:31415/assets/capa-1.webp",
    "http://srv:31415/assets/capa-1.avif",
  ]);
  assert.deepEqual(urls.covers("/assets/redes.png"), ["http://srv:31415/assets/redes.png"]);
  assert.deepEqual(urls.covers(null), []);
});
