// Gera dist/<id>_<versão>_all.ipk com ares-package a partir de build/app e
// confere que o pacote contém o appinfo.json do app.
import { execFileSync } from "child_process";
import { readFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from "fs";
import { gunzipSync } from "zlib";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(root, "build", "app");
const outDir = path.join(root, "dist");
const appinfo = JSON.parse(readFileSync(path.join(appDir, "appinfo.json"), "utf8"));
const ipkName = `${appinfo.id}_${appinfo.version}_all.ipk`;

mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) if (f.endsWith(".ipk")) unlinkSync(path.join(outDir, f));
execFileSync(path.join(root, "node_modules", ".bin", "ares-package"), [appDir, "-o", outDir], { stdio: "inherit" });

const ipk = path.join(outDir, ipkName);
if (!existsSync(ipk)) throw new Error("ipk não gerado: " + ipk);

// .ipk = arquivo ar com debian-binary, control.tar.gz e data.tar.gz.
function arMembers(buf) {
  if (buf.toString("latin1", 0, 8) !== "!<arch>\n") throw new Error("não é um arquivo ar");
  const out = {};
  let off = 8;
  while (off + 60 <= buf.length) {
    const name = buf.toString("latin1", off, off + 16).trim().replace(/\/$/, "");
    const size = parseInt(buf.toString("latin1", off + 48, off + 58).trim(), 10);
    out[name] = buf.subarray(off + 60, off + 60 + size);
    off += 60 + size + (size % 2);
  }
  return out;
}
function tarEntries(buf) {
  const out = {};
  let off = 0;
  let longName = null;
  while (off + 512 <= buf.length) {
    const header = buf.subarray(off, off + 512);
    if (header.every((b) => b === 0)) break;
    let name = header.toString("utf8", 0, 100).replace(/\0.*$/, "");
    const prefix = header.toString("utf8", 345, 500).replace(/\0.*$/, "");
    if (prefix) name = prefix + "/" + name;
    const size = parseInt(header.toString("latin1", 124, 136).replace(/\0.*$/, "").trim() || "0", 8);
    const type = String.fromCharCode(header[156]);
    const data = buf.subarray(off + 512, off + 512 + size);
    if (type === "L") longName = data.toString("utf8").replace(/\0.*$/, "");
    else {
      out[(longName || name).replace(/^\.\//, "")] = data;
      longName = null;
    }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

const members = arMembers(readFileSync(ipk));
const dataName = Object.keys(members).find((n) => n.startsWith("data.tar"));
const files = tarEntries(gunzipSync(members[dataName]));
const infoPath = `usr/palm/applications/${appinfo.id}/appinfo.json`;
if (!files[infoPath]) throw new Error(`${infoPath} não está no ipk. Conteúdo: ${Object.keys(files).join(", ")}`);
const packed = JSON.parse(files[infoPath].toString("utf8"));
if (packed.id !== appinfo.id || packed.version !== appinfo.version) throw new Error("appinfo.json do ipk difere do build");
for (const f of ["index.html", "assets/app.js", "assets/style.css", appinfo.icon, appinfo.largeIcon]) {
  if (!files[`usr/palm/applications/${appinfo.id}/${f}`]) throw new Error(`ipk sem ${f}`);
}
console.log(`ok: ${path.relative(root, ipk)} (${readFileSync(ipk).length} bytes) contém ${infoPath}`);
