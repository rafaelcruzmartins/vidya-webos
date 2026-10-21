import { expect } from "@playwright/test";
import path from "path";
import { fileURLToPath } from "url";

export const MOCK = "http://localhost:31499";
export const APP_URL = "file://" + path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../build/app/index.html");
export const SHOTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/screenshots");

export const COURSE_A = "c0000000-0000-4000-8000-00000000000a";
export const LECTURE_A1 = "l0000000-0000-4000-8000-0000000000a1";
export const LECTURE_A3 = "l0000000-0000-4000-8000-0000000000a3";

export async function resetMock(request) {
  await request.post(MOCK + "/__mock/reset");
}

export async function mockLog(request, p) {
  const log = await (await request.get(MOCK + "/__mock/log")).json();
  return p ? log.filter((e) => e.path === p) : log;
}

export async function mockState(request) {
  return (await request.get(MOCK + "/__mock/state")).json();
}

export const focused = (page) => page.locator(":focus");

// Aperta a tecla até o elemento focado satisfazer `match` (string contida no texto).
export async function pressUntilFocused(page, key, text, max) {
  for (let i = 0; i < (max || 30); i++) {
    const t = await focused(page).innerText().catch(() => "");
    if (t.indexOf(text) !== -1) return;
    await page.keyboard.press(key);
  }
  throw new Error(`não chegou em "${text}" com ${key}`);
}

// Configura o servidor e faz login, só com teclado.
export async function setupAndLogin(page) {
  await page.goto(APP_URL);
  await expect(page.locator("#server")).toBeFocused();
  await page.keyboard.type("localhost:31499");
  await page.keyboard.press("Enter");
  await expect(page.locator("#username")).toBeFocused();
  await page.keyboard.type("rafael");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#password")).toBeFocused();
  await page.keyboard.type("senha123");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Todos os cursos" })).toBeVisible();
}

// Do início, abre o curso A (primeiro cartão da grade) só com teclado.
export async function openCourseA(page) {
  await pressUntilFocused(page, "ArrowDown", "Fundamentos de Redes");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("course-title")).toHaveText("Fundamentos de Redes");
}

export async function videoTime(page) {
  return page.getByTestId("video").evaluate((v) => v.currentTime);
}
