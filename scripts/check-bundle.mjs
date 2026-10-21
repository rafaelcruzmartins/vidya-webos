// Confere o build para o Chromium 79 do webOS 6 e para rodar via file://.
//  - JS precisa ser ES2019 puro: o acorn com ecmaVersion 2019 recusa ?., ??,
//    campos de classe, ??= etc. (qualquer coisa que o esbuild deixou passar).
//  - APIs novas demais sem polyfill (replaceAll, at, structuredClone…).
//  - CSS sem gap em flexbox, :has(), aspect-ratio, inset.
//  - index.html sem type="module"/crossorigin e só com caminhos relativos.
import { readFileSync, readdirSync, existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { parse } from "acorn";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "build", "app");
const problems = [];
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else files.push(p);
  }
})(root);

const FORBIDDEN_JS = [
  [/\.replaceAll\(/, "String.prototype.replaceAll (Chrome 85)"],
  [/\.at\(/, "Array/String.prototype.at (Chrome 92)"],
  [/structuredClone/, "structuredClone (Chrome 98)"],
  [/Object\.hasOwn\(/, "Object.hasOwn (Chrome 93)"],
  [/\.findLast(Index)?\(/, "findLast (Chrome 97)"],
  [/Promise\.any\(/, "Promise.any (Chrome 85)"],
  [/\bWeakRef\b/, "WeakRef (Chrome 84)"],
];

for (const file of files.filter((f) => f.endsWith(".js"))) {
  const code = readFileSync(file, "utf8");
  const rel = path.relative(root, file);
  try {
    parse(code, { ecmaVersion: 2019, sourceType: "script" });
  } catch (e) {
    problems.push(`${rel}: não é ES2019 válido (${e.message})`);
  }
  // ?. e ?? já são barrados pelo parse ES2019 acima (sem falso positivo
  // com "a?.5:b" ou "??" dentro de strings).
  for (const [re, what] of FORBIDDEN_JS) {
    const m = re.exec(code);
    if (m) problems.push(`${rel}: usa ${what} perto de "${code.slice(Math.max(0, m.index - 30), m.index + 30)}"`);
  }
}

for (const file of files.filter((f) => f.endsWith(".css"))) {
  const css = readFileSync(file, "utf8");
  const rel = path.relative(root, file);
  if (/:has\(/.test(css)) problems.push(`${rel}: usa :has()`);
  if (/aspect-ratio\s*:/.test(css)) problems.push(`${rel}: usa aspect-ratio`);
  if (/(^|[;{\s])inset\s*:/.test(css)) problems.push(`${rel}: usa inset`);
  // gap/row-gap/column-gap só são aceitos aqui em regras com display:grid.
  for (const rule of css.split("}")) {
    if (/(^|[;{\s])(gap|row-gap|column-gap)\s*:/.test(rule) && !/display\s*:\s*grid/.test(rule))
      problems.push(`${rel}: gap fora de grid (flex gap só existe no Chrome 84+): ${rule.trim().slice(0, 80)}`);
  }
}

const htmlPath = path.join(root, "index.html");
const html = readFileSync(htmlPath, "utf8");
if (/type="module"/.test(html)) problems.push("index.html: <script type=module> não carrega via file://");
if (/crossorigin/.test(html)) problems.push("index.html: atributo crossorigin quebra file://");
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (/^(\/|https?:)/.test(m[1])) problems.push(`index.html: caminho não relativo ${m[1]}`);
  else if (!existsSync(path.join(root, m[1]))) problems.push(`index.html: arquivo inexistente ${m[1]}`);
}

const appinfo = JSON.parse(readFileSync(path.join(root, "appinfo.json"), "utf8"));
for (const k of ["id", "version", "type", "main", "title", "icon"]) if (!appinfo[k]) problems.push(`appinfo.json sem ${k}`);
for (const k of ["main", "icon", "largeIcon"]) if (appinfo[k] && !existsSync(path.join(root, appinfo[k]))) problems.push(`appinfo.json: ${k} aponta para arquivo inexistente`);
const pkg = JSON.parse(readFileSync(path.join(root, "..", "..", "package.json"), "utf8"));
if (pkg.version !== appinfo.version) problems.push(`versão diferente: package.json ${pkg.version} x appinfo.json ${appinfo.version}`);

if (problems.length) {
  console.error("check-bundle: FALHOU\n - " + problems.join("\n - "));
  process.exit(1);
}
console.log(`check-bundle: ok (${files.length} arquivos; ES2019, sem ?./??, caminhos relativos, sem módulos)`);
