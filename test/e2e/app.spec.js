// Fluxo completo só com teclado (setas, Enter = OK, Backspace = Voltar),
// em 1920x1080, contra o build de produção aberto via file://.
import { test, expect } from "@playwright/test";
import {
  APP_URL,
  MOCK,
  SHOTS,
  COURSE_A,
  LECTURE_A1,
  LECTURE_A3,
  resetMock,
  mockLog,
  mockState,
  focused,
  pressUntilFocused,
  setupAndLogin,
  openCourseA,
  videoTime,
} from "./helpers.js";

test.beforeEach(async ({ request }) => {
  await resetMock(request);
});

// Grava progresso direto no mock, como se a aula tivesse sido assistida antes.
async function seedProgress(request, lectureId, position) {
  const { token } = await (
    await request.post(MOCK + "/api/auth/token", { data: { username: "rafael", password: "senha123" } })
  ).json();
  await request.post(MOCK + "/api/course/progress/watchtime", {
    headers: { Authorization: "Bearer " + token },
    data: { seconds: 5, lectureId, courseId: COURSE_A, progress: position },
  });
}

async function openLecture(page, name) {
  await pressUntilFocused(page, "ArrowDown", name);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("player")).toBeVisible();
}

test("configura o servidor e faz login", async ({ page }) => {
  await page.goto(APP_URL);
  await expect(page.locator("#server")).toBeFocused();

  // endereço que não responde
  await page.keyboard.type("localhost:1");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Não foi possível conectar");
  await page.locator("#server").fill("");
  await page.keyboard.type("localhost:31499");
  await expect(page.getByText("Vai conectar em http://localhost:31499")).toBeVisible();
  await page.screenshot({ path: SHOTS + "/01-configurar-servidor.png" });
  await page.keyboard.press("Enter");

  await expect(page.locator("#username")).toBeFocused();
  await page.keyboard.type("rafael");
  await page.keyboard.press("Enter"); // Enter no usuário vai para a senha
  await expect(page.locator("#password")).toBeFocused();
  await page.keyboard.type("errada");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("Usuário ou senha inválidos.");
  await page.locator("#password").fill("");
  await page.keyboard.type("senha123");
  await page.screenshot({ path: SHOTS + "/02-login.png" });
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Meus cursos" })).toBeVisible();
  await expect(page.getByTestId("my-course-card")).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Explorar cursos" })).toBeVisible();
  await expect(page.getByTestId("course-card")).toHaveCount(1);
  await expect(focused(page)).toContainText("Fundamentos de Redes");
  await expect(focused(page)).toContainText("Ana Souza");
  await expect(focused(page)).toContainText("2 módulos · 6 aulas");
  // capa .avif anunciada: o .webp de mesmo nome vem antes; sem ele, o .avif
  const covers = page.getByTestId("my-course-card").locator("img");
  await expect(covers.nth(0)).toHaveAttribute("src", /redes\.avif$/);
  await expect(covers.nth(1)).toHaveAttribute("src", /foto\.webp$/);
  await expect.poll(() => covers.nth(1).evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);

  // token e servidor persistem: reabrir o app vai direto ao início
  await page.goto(APP_URL);
  await expect(page.getByRole("heading", { name: "Meus cursos" })).toBeVisible();
});

test("navega pela grade e abre um curso com módulos", async ({ page }) => {
  await setupAndLogin(page);
  await page.keyboard.press("ArrowRight");
  await expect(focused(page)).toContainText("Fotografia Noturna");
  await page.screenshot({ path: SHOTS + "/03-inicio.png" });
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("course-title")).toHaveText("Fotografia Noturna");
  await expect(page.locator(".group-header")).toHaveText(["Módulo 1 - Básico", "Módulo 2 - Avançado"]);
  await expect(focused(page)).toHaveText("Começar");
  await pressUntilFocused(page, "ArrowDown", "Exercícios");
  await expect(focused(page)).toContainText("não disponível na TV");
  await page.screenshot({ path: SHOTS + "/04-curso-modulos.png" });
  // OK numa aula não vídeo só avisa
  await page.keyboard.press("Enter");
  await expect(page.locator(".toast")).toContainText("não está disponível na TV");
  await expect(page.getByTestId("player")).toHaveCount(0);
  // Voltar retorna ao início com o foco no mesmo cartão
  await page.keyboard.press("Backspace");
  await expect(focused(page)).toContainText("Fotografia Noturna");
});

test("reproduz, envia watchtime com a posição e salva ao sair", async ({ page, request }) => {
  await setupAndLogin(page);
  await openCourseA(page);
  await page.screenshot({ path: SHOTS + "/05-curso.png" });
  await openLecture(page, "Boas-vindas");
  await expect(page.getByTestId("player-title")).toHaveText("Boas-vindas");

  // espera 5 s de reprodução real
  await expect.poll(() => mockLog(request, "/api/course/progress/watchtime").then((l) => l.length), { timeout: 15000 }).toBe(1);
  const [first] = await mockLog(request, "/api/course/progress/watchtime");
  expect(first.body).toMatchObject({ seconds: 5, lectureId: LECTURE_A1, courseId: COURSE_A });
  expect(Number.isInteger(first.body.progress)).toBe(true);
  expect(first.body.progress).toBeGreaterThanOrEqual(4);
  expect(first.body.progress).toBeLessThanOrEqual(6);

  // legenda padrão = deflang do usuário (pt)
  await expect
    .poll(() => page.getByTestId("video").evaluate((v) => [...v.textTracks].filter((t) => t.mode === "showing").map((t) => t.language)))
    .toEqual(["pt"]);
  await page.keyboard.press("ArrowUp"); // mostra a barra/menu
  await expect(page.getByTestId("player-panel")).toBeVisible();
  await page.waitForTimeout(400); // fim da transição do OSD
  await page.screenshot({ path: SHOTS + "/06-player-controles.png" });
  await page.keyboard.press("Backspace"); // fecha o menu, continua no player
  await expect(page.getByTestId("player-panel")).toHaveCount(0);
  await expect(page.getByTestId("player")).toBeVisible();

  const t = await videoTime(page);
  await page.keyboard.press("Backspace"); // sai do player
  await expect(page.getByTestId("course-title")).toBeVisible();
  // envio final com a posição atual
  await expect.poll(() => mockLog(request, "/api/course/progress/watchtime").then((l) => l.length)).toBe(2);
  const last = (await mockLog(request, "/api/course/progress/watchtime"))[1];
  expect(last.body.lectureId).toBe(LECTURE_A1);
  expect(last.body.progress).toBeGreaterThanOrEqual(Math.floor(t));
  const state = await mockState(request);
  expect(state.lectureProgress["00000000-0000-4000-8000-000000000001:" + LECTURE_A1].progress).toBe(last.body.progress);

  // a lista e o botão refletem o progresso
  await expect(page.locator(`[data-lecture-id="${LECTURE_A1}"]`)).toContainText("Em andamento");
  await expect(focused(page)).toContainText("Boas-vindas");
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("continue-row")).toBeVisible();
  await expect(page.getByTestId("continue-card")).toContainText("Boas-vindas");
});

test("retoma da posição salva (e oferece começar do início)", async ({ page, request }) => {
  await seedProgress(request, LECTURE_A1, 5);
  await setupAndLogin(page);
  // "Continuar assistindo" abre o curso e já pergunta onde retomar
  await expect(page.getByTestId("continue-card")).toBeFocused();
  await page.screenshot({ path: SHOTS + "/07-inicio-continuar.png" });
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("resume-dialog")).toBeVisible();
  await expect(focused(page)).toHaveText("Retomar em 0:05");
  await page.screenshot({ path: SHOTS + "/08-retomar.png" });
  await page.keyboard.press("Enter");
  await expect.poll(() => videoTime(page)).toBeGreaterThanOrEqual(5.3);
  expect(await videoTime(page)).toBeLessThan(8);

  // Voltar -> curso; botão "Continuar: Boas-vindas"; "Do início" começa do zero
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("continue-button")).toHaveText("Continuar: Boas-vindas");
  await expect(page.getByTestId("continue-button")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("resume-dialog")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(focused(page)).toHaveText("Do início");
  await page.keyboard.press("Enter");
  await expect.poll(() => videoTime(page)).toBeGreaterThan(0.3);
  expect(await videoTime(page)).toBeLessThan(5);
});

test("fim do vídeo marca concluída e o autoplay pula a aula PDF", async ({ page, request }) => {
  await setupAndLogin(page);
  await openCourseA(page);
  await openLecture(page, "Boas-vindas");
  await expect.poll(() => videoTime(page)).toBeGreaterThan(0.5);
  await page.keyboard.press("ArrowRight"); // +10 s (clipe de 12 s)
  await expect(page.getByTestId("next-dialog")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("next-dialog")).toContainText("O modelo OSI"); // não "Apostila do curso" (PDF)
  await page.screenshot({ path: SHOTS + "/09-proxima-aula.png" });

  const complete = await mockLog(request, "/api/course/progress/lecturetogglecomplete");
  expect(complete.map((e) => e.body)).toEqual([{ LectureId: LECTURE_A1, CourseId: COURSE_A }]);
  await expect.poll(() => mockLog(request, "/api/course/progress/courseprogress").then((l) => l.map((e) => e.body))).toEqual([
    { CourseId: COURSE_A, progress: "0.17", hasCompleted: false }, // 1 de 6 aulas
  ]);
  const order = (await mockLog(request)).map((e) => e.path);
  expect(order.indexOf("/api/course/progress/lecturetogglecomplete")).toBeLessThan(
    order.indexOf("/api/course/progress/courseprogress"),
  );

  // sem tocar em nada, a contagem leva à próxima aula
  await expect(page.getByTestId("player-title")).toHaveText("O modelo OSI", { timeout: 10000 });
  await expect(page.locator(`[data-testid="player"][data-lecture-id="${LECTURE_A3}"]`)).toBeVisible();
  await expect.poll(() => videoTime(page)).toBeGreaterThan(0.3);

  await page.keyboard.press("Backspace");
  await expect(page.locator(`[data-lecture-id="${LECTURE_A1}"]`)).toContainText("Concluída");
  await page.screenshot({ path: SHOTS + "/10-curso-progresso.png" });
});

test("controles: próxima/anterior e troca de legenda", async ({ page, request }) => {
  await setupAndLogin(page);
  await openCourseA(page);
  await openLecture(page, "Boas-vindas");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("player-panel")).toBeVisible();
  await pressUntilFocused(page, "ArrowRight", "Legendas");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("subtitle-menu")).toBeVisible();
  await expect(focused(page)).toContainText("PT");
  await page.keyboard.press("ArrowDown");
  await expect(focused(page)).toContainText("EN");
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOTS + "/11-legendas.png" });
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.getByTestId("video").evaluate((v) => [...v.textTracks].filter((t) => t.mode === "showing").map((t) => t.language)))
    .toEqual(["en"]);
  // a legenda en vem de um .srt convertido pelo servidor
  await expect
    .poll(() => page.getByTestId("video").evaluate((v) => [...v.textTracks].find((t) => t.language === "en").cues.length))
    .toBe(3);
  await expect.poll(() => mockLog(request, "/api/course/subtitle/preference").then((l) => l.map((e) => e.body))).toEqual([
    { language: "en" },
  ]);

  // Próxima pula o PDF; Anterior volta
  await expect(page.getByTestId("player-panel")).toBeVisible();
  await pressUntilFocused(page, "ArrowLeft", "Próxima");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("player-title")).toHaveText("O modelo OSI");
  await page.keyboard.press("ArrowUp");
  await pressUntilFocused(page, "ArrowLeft", "Anterior");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("player-title")).toHaveText("Boas-vindas");
});

test("vídeo em formato incompatível mostra erro e permite pular", async ({ page }) => {
  await setupAndLogin(page);
  await openCourseA(page);
  await openLecture(page, "Aula em AVI antigo");
  await expect(page.getByTestId("error-dialog")).toBeVisible();
  await expect(page.getByTestId("error-dialog")).toContainText("DTS");
  await expect(focused(page)).toHaveText("Pular para a próxima aula");
  await page.screenshot({ path: SHOTS + "/12-erro-formato.png" });
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("player-title")).toHaveText("Roteamento");
  await expect.poll(() => videoTime(page)).toBeGreaterThan(0.3);
});

test("token expirado (401) leva ao login", async ({ page, request }) => {
  await setupAndLogin(page);
  await request.post(MOCK + "/__mock/expire-tokens");
  await page.keyboard.press("Enter"); // abre o primeiro curso -> 401
  await expect(page.locator("#username")).toBeVisible();
  await expect(page.getByText("Sua sessão expirou")).toBeVisible();
  await expect(page.locator("#username")).toBeFocused();
  await page.screenshot({ path: SHOTS + "/13-sessao-expirada.png" });
  expect(await page.evaluate(() => localStorage.getItem("vidya.token"))).toBeNull();

  // reabrir o app com token inválido também cai no login
  await page.evaluate(() => localStorage.setItem("vidya.token", "lixo"));
  await page.goto(APP_URL);
  await expect(page.locator("#username")).toBeFocused();
});

test("busca por aula abre o curso com a aula em foco", async ({ page }) => {
  await setupAndLogin(page);
  await pressUntilFocused(page, "ArrowUp", "Buscar");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("search-input")).toBeFocused();
  await page.keyboard.type("modelo");
  await expect(page.getByTestId("search-results").locator("button")).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await expect(focused(page)).toContainText("O modelo OSI");
  await page.screenshot({ path: SHOTS + "/14-busca.png" });
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("course-title")).toHaveText("Fundamentos de Redes");
  await expect(focused(page)).toContainText("O modelo OSI");
});

test("configurações: sair apaga o login", async ({ page }) => {
  await setupAndLogin(page);
  await pressUntilFocused(page, "ArrowUp", "Buscar");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("settings-server")).toHaveText("http://localhost:31499");
  await page.screenshot({ path: SHOTS + "/15-configuracoes.png" });
  await pressUntilFocused(page, "ArrowDown", "Sair");
  await page.keyboard.press("Enter");
  await expect(page.locator("#username")).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem("vidya.token"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("vidya.server"))).toBe("http://localhost:31499");
});

test("Voltar no início confirma a saída", async ({ page }) => {
  await setupAndLogin(page);
  await page.evaluate(() => {
    window.close = () => (window.__closed = true);
  });
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("exit-dialog")).toBeVisible();
  await expect(focused(page)).toHaveText("Continuar aqui");
  await page.screenshot({ path: SHOTS + "/16-sair.png" });
  await page.keyboard.press("Backspace"); // Voltar fecha o diálogo
  await expect(page.getByTestId("exit-dialog")).toHaveCount(0);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("ArrowRight");
  await expect(focused(page)).toHaveText("Sair");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.__closed)).toBe(true);
});

test("tecla Voltar do controle (keyCode 461) e teclas de mídia", async ({ page }) => {
  await setupAndLogin(page);
  await openCourseA(page);
  await openLecture(page, "Boas-vindas");
  await expect.poll(() => page.getByTestId("video").evaluate((v) => !v.paused)).toBe(true);
  const send = (keyCode) =>
    page.evaluate((k) => {
      const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true });
      Object.defineProperty(e, "keyCode", { get: () => k });
      document.dispatchEvent(e);
    }, keyCode);
  await send(19); // Pause
  await expect.poll(() => page.getByTestId("video").evaluate((v) => v.paused)).toBe(true);
  await send(415); // Play
  await expect.poll(() => page.getByTestId("video").evaluate((v) => v.paused)).toBe(false);
  await send(461); // Voltar
  await expect(page.getByTestId("course-title")).toBeVisible();
});

test("Magic Remote: ponteiro foca e clique abre", async ({ page }) => {
  await setupAndLogin(page);
  const card = page.getByTestId("course-card").nth(0);
  await card.hover();
  await expect(card).toBeFocused();
  await card.click();
  await expect(page.getByTestId("course-title")).toHaveText("Curso Sem Capa");
  // e as setas continuam funcionando a partir daí
  await page.keyboard.press("ArrowDown");
  await expect(focused(page)).toContainText("Primeira aula");
});

test("←/→ avançam e retrocedem 10 s no player", async ({ page }) => {
  await setupAndLogin(page);
  await openCourseA(page);
  await page.keyboard.press("Enter"); // Começar
  await expect.poll(() => videoTime(page)).toBeGreaterThan(0.3);
  await page.keyboard.press("Space"); // pausa
  await expect.poll(() => page.getByTestId("video").evaluate((v) => v.paused)).toBe(true);
  const before = await videoTime(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => videoTime(page)).toBeGreaterThan(before + 9);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => videoTime(page)).toBeLessThan(before + 1);
});

test("senha vazia entra; inscrição leva o curso para Meus cursos", async ({ page, request }) => {
  await page.goto(APP_URL);
  await expect(page.locator("#server")).toBeFocused();
  await page.keyboard.type("localhost:31499");
  await page.keyboard.press("Enter");
  await expect(page.locator("#username")).toBeFocused();
  await page.keyboard.type("visita");
  await page.keyboard.press("Enter");
  await expect(page.locator("#password")).toBeFocused();
  await page.keyboard.press("Enter"); // senha vazia

  // sem inscrições: o foco vai para o primeiro curso de Explorar
  await expect(page.getByText("Você ainda não se inscreveu em nenhum curso.")).toBeVisible();
  await expect(page.getByTestId("course-card")).toHaveCount(3);
  await expect(focused(page)).toContainText("Curso Sem Capa"); // ordem alfabética
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("course-title")).toHaveText("Curso Sem Capa");
  await page.keyboard.press("ArrowRight");
  await expect(focused(page)).toHaveText("Inscrever-se");
  await page.screenshot({ path: SHOTS + "/17-inscrever.png" });
  await page.keyboard.press("Enter");
  await expect(page.locator(".toast")).toContainText("Inscrição feita");
  await expect(focused(page)).toHaveText("Sair do curso");
  const [put] = await mockLog(request, "/api/course/enrollment");
  expect(put.method).toBe("PUT");
  expect(put.body).toEqual({ courseId: "c0000000-0000-4000-8000-00000000000c", enrolled: true });

  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("my-course-card")).toHaveCount(1);
  await expect(page.getByTestId("my-course-card")).toContainText("Curso Sem Capa");
  await expect(page.getByTestId("course-card")).toHaveCount(2);

  // sair do curso devolve para Explorar
  await page.getByTestId("my-course-card").click();
  await page.getByTestId("enroll-button").click();
  await expect(page.locator(".toast")).toContainText("O progresso fica guardado");
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("my-course-card")).toHaveCount(0);
  await expect(page.getByTestId("course-card")).toHaveCount(3);
});
