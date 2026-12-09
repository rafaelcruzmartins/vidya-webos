# VIDYA para LG webOS

Cliente de TV para o [VIDYA Media Server](https://github.com/rafaelcruzmartins/vidya), feito para a
**LG OLED65A1 (webOS 6, Chromium 79)** e usado com o controle comum ou o Magic Remote.

| Início | Curso | Player |
|---|---|---|
| ![início](docs/screenshots/07-inicio-continuar.png) | ![curso](docs/screenshots/10-curso-progresso.png) | ![player](docs/screenshots/06-player-controles.png) |

Outras telas estão em [`docs/screenshots/`](docs/screenshots/). Elas são geradas pelos testes E2E.

- **Pronto para instalar:** [`dist/com.rafael.vidya_0.2.0_all.ipk`](dist/)
- **O que fazer com a TV e o servidor:** [`docs/CHECKLIST-CASA.md`](docs/CHECKLIST-CASA.md)
- **Prompt para um Claude Code na rede da TV fazer os testes:** [`docs/PROMPT-CLAUDE-CASA.md`](docs/PROMPT-CLAUDE-CASA.md)
- **Sugestões para o servidor:** [`docs/SERVIDOR.md`](docs/SERVIDOR.md)

## Funcionalidades

- Primeira execução: endereço do servidor (`192.168.1.50:31415` vira `http://192.168.1.50:31415`; sem
  porta, usa 31415), validado em `GET /isFirstStartUp`.
- Login com usuário e senha (vazia é aceita, como no VIDYA 1.5.0). O JWT (7 dias) fica no `localStorage` e é validado em `GET /api/auth/user`
  ao abrir o app. Qualquer 401 leva de volta ao login.
- Início com "Continuar assistindo" e "Meus cursos" (`/api/home`, só cursos inscritos) e "Explorar
  cursos" (o resto do catálogo, `/api/course`). O cartão mostra autor, módulos e aulas. Com servidor
  anterior à 1.5.0 (sem `myCourses`), aparece a grade "Todos os cursos" como antes.
- Inscrição na página do curso: "Inscrever-se" e "Sair do curso" (`PUT /api/course/enrollment`), com as
  mesmas mensagens do navegador. Sair não apaga o progresso.
- Capas: desde a 1.5.0 o servidor gera `.avif`, que o Chromium 79 da TV não abre. O app tenta antes um
  `.webp` de mesmo nome e, sem ele, mostra o nome do curso no cartão (veja `docs/SERVIDOR.md`).
- Busca (`/api/search`) por curso, módulo ou aula.
- Curso com módulos (`groupName`), seções e aulas com duração e estado (concluída, em andamento com %,
  não iniciada). Aulas que não são vídeo aparecem como "não disponível na TV".
- Player em tela cheia:
  - OK ou Play/Pause pausam e retomam. ←/→ pulam 10 s, e segurar acelera para 20, 30 e 60 s.
    Avançar e Retroceder do controle pulam 30 s.
  - ↑/↓ abrem o menu com Anterior, Pausar, Próxima, Legendas e Sair.
  - A legenda começa no idioma preferido do usuário (`deflang`) e a troca é salva no servidor.
  - Oferece "Retomar em m:ss" ou "Do início".
  - Ao terminar a aula, marca como concluída e toca a próxima aula de vídeo depois de 5 s, pulando PDFs.
  - Se o vídeo não tocar, mostra uma tela de erro com o código e a sugestão de formato, e deixa pular
    para a próxima aula.
- Progresso igual ao do player web: `watchtime` a cada 5 s de reprodução real (saltos não contam) e
  um envio final ao sair. Ao terminar a aula, `lecturetogglecomplete` e depois `courseprogress`.
- Configurações com trocar servidor e sair. Voltar no início pergunta antes de fechar o app.
- Teclas coloridas no início: vermelho abre a Busca, azul abre as Configurações.

## Arquitetura

```
index.html, src/main.jsx      entrada
src/app.jsx                   pilha de telas, teclado global, foco, diálogo de saída
src/app-context.js            contexto do app e useKeys(handler) por tela
src/screens/                  Boot, Setup, Login, Home, Search, Course, Player, Settings
src/components/               Dialog (modal com foco preso), CourseCard, Status
src/lib/                      sem DOM (testável em Node), exceto spatial.js e api.js:
  api.js                      fetch com timeout, Bearer, 401 -> login, URLs de stream/legenda/capa
  session.js, storage.js      servidor, token e usuário no localStorage (à prova de exceção)
  spatial.js                  navegação espacial por setas
  keys.js                     keyCodes do webOS -> teclas lógicas
  watchtime.js                acumulador de 5 s (igual ao player web)
  course.js                   ordem das aulas, próxima/anterior de vídeo, retomada, progresso
  seek.js, format.js, server-url.js
public/appinfo.json           manifesto webOS + ícones (80x80 e 130x130)
mock-server/                  servidor falso fiel à API (Express)
scripts/                      check-bundle, package-ipk, make-icons
tools/                        audit-media.sh, fix-media.sh, devmode-renew/
test/unit, test/e2e           node:test e Playwright
```

### Por que assim

- **Preact em vez de React.** É a mesma API de componentes e hooks com JSX, mas tem uns 4 KB
  em vez de uns 45 KB. O bundle inteiro fica em ~50 KB (≈18 KB gzip), o que importa no processador
  da TV. Não há dependência de runtime além do Preact.
- **Navegação espacial própria** (`src/lib/spatial.js`, ~100 linhas) em vez de uma biblioteca. Cada
  seta escolhe o `.focusable` visível mais próximo naquela direção, priorizando os alinhados (numa
  grade, ↓ vai para o cartão de baixo). O escopo é a tela ativa ou o diálogo aberto, e o foco fica
  preso no diálogo. O Magic Remote funciona porque `mouseover` move o foco e o clique é um clique.
  O foco tem borda amarela de 5 px e escala, então está sempre visível.
- **Sem roteador.** As telas ficam numa pilha em memória e Voltar desempilha. As telas de baixo
  continuam montadas (escondidas), então voltar preserva a rolagem e o foco, e elas recarregam
  os dados ao reaparecer.
- **Build IIFE com `<script defer>`.** Na TV o app abre via `file://`. Ali, `<script type="module">`
  e `crossorigin` (o padrão do Vite) fazem o Chromium bloquear os próprios arquivos do app. Um
  plugin no `vite.config.js` troca isso, e `base: './'` deixa todos os caminhos relativos.
- **Target `chrome79`.** O esbuild transpila `?.` e `??`, que só chegaram no Chrome 80. O
  `scripts/check-bundle.mjs` reanalisa o bundle com o acorn em ES2019, procura APIs novas demais
  (`replaceAll`, `at`, `structuredClone`...) e no CSS procura `gap` fora de grid, `:has()`,
  `aspect-ratio` e `inset`. O ESLint com `eslint-plugin-compat` (browserslist `chrome 79`) barra
  essas APIs já no código-fonte. Os espaçamentos em flexbox usam margens.
- **Legendas via `fetch` e `blob:`.** Uma `<track>` de outra origem exigiria `crossorigin` no
  `<video>`, o que colocaria o stream inteiro em modo CORS. O app baixa o VTT, cria uma URL `blob:`
  (mesma origem) e deixa o `<video>` com `src` simples.
- **Vídeo direto.** O app usa `<video src=".../api/course/stream/<id>?token=<JWT>">`, sem hls.js ou
  Shaka, já que o servidor não tem HLS nem transcodificação.

### Interpretações do contrato da API

Tudo foi conferido no código do servidor (`backend/routes`, `backend/middleware/owner.js`,
`backend/models`, `src/pages/Player.js`, `src/components/VideoPlayer/VideoPlayer.js`). Onde havia
margem para dúvida, o app ficou com a leitura defensiva:

- `/api/home` falhar não impede o início: a grade de cursos aparece sem o "Continuar assistindo".
- A inscrição vem de `POST /api/course/individual` (`enrolled`). Se essa rota falhar ou não tiver o
  campo (servidor antigo), o botão de inscrição não aparece e o resto da página funciona.
- Como no navegador, assistir um curso não inscreve nele, e o "Continuar assistindo" do servidor só
  lista cursos inscritos.
  Itens sem `course` são ignorados.
- O "Continuar" do curso usa `courseprogresses[0].LectureId`. Se essa aula já foi concluída, vai
  para a próxima de vídeo. Sem histórico, vai para a primeira aula de vídeo.
- Retomada só é oferecida para aula não concluída com `progress > 0` e a mais de 5 s do fim.
  `lecturetogglecomplete` zera o `progress` no servidor.
- `watchtime.progress` vai como inteiro (`Math.floor(currentTime)`). O player web manda float e a
  coluna é `INTEGER`. Saltos de mais de 2 s ou para trás **zeram** o acumulador, como pedido. O web
  só zera nos saltos para trás.
- `courseprogress` conta **todas** as aulas no total, inclusive PDFs, como o player web. Por isso um
  curso com PDFs não chega a 100 % só pela TV.
- O envio final ao sair manda `seconds` = segundos acumulados ainda não enviados (0 a 4) e a posição atual.
- `isFirstStartUp === true` (servidor sem configuração inicial) bloqueia com uma mensagem, porque ainda não há usuário.
- O app não manda cookies (`credentials` omitido). Só o Bearer importa.

## Desenvolvimento

Requisitos: Node 18+ (testado com Node 22). Para gerar a mídia do mock: ffmpeg com libx264,
libvpx-vp9, libopus e drawtext. A mídia gerada já está no repositório.

```bash
npm ci
npm run mock          # mock em http://localhost:31415 (login rafael / senha123, ou visita com senha vazia)
npm run dev           # app em http://localhost:5173 -> servidor "localhost:31415"
```

Teclas no navegador: setas, Enter (OK), Backspace ou Esc (Voltar), espaço (Play/Pause).

O Chromium sem codecs proprietários (Playwright, Chromium de distro) não toca H.264. Nesse caso,
rode o mock com `MOCK_CODEC=vp9 npm run mock`. Chrome e Edge tocam o padrão (`h264`).

### Testes

```bash
npm test              # lint + unitários + build/check + E2E
npm run test:unit     # node:test: watchtime, ordem/próxima aula, retomada, URL, teclas, seek
npm run build         # vite build + scripts/check-bundle.mjs
npm run test:e2e      # Playwright (precisa do build)
CHROMIUM_PATH=/caminho/do/chrome npm run test:e2e   # usa um Chromium já instalado
```

Os testes E2E (`test/e2e/app.spec.js`) abrem o **build de produção via `file://`**, como a TV, em
1920×1080, e usam só o teclado. O mock sobe sozinho na porta 31499 com vídeos VP9/Opus. Eles cobrem:
configuração do servidor, login (inclusive erro e senha vazia), Meus cursos e Explorar, inscrição e saída
do curso, capa .avif com .webp, curso com módulos, aula PDF, reprodução,
`watchtime` com a posição correta e envio final ao sair, legenda padrão e troca (inclusive `.srt`
convertido), retomada e "Do início", fim da aula com `lecturetogglecomplete` seguido de `courseprogress`,
autoplay pulando o PDF, Próxima/Anterior, erro de formato com pulo, 401 levando ao login, busca,
logout, Voltar no início, keyCodes do webOS (461, 415, 19) e ponteiro do mouse. Os screenshots
saem em `docs/screenshots/`.

### Servidor mock

`mock-server/server.js` reproduz as rotas que o app usa, com os mesmos caminhos, métodos, formatos e
códigos:

- `[course, { deflang }]` no `/player`.
- `?token=` e `Range` no stream, sempre com `Content-Type: video/mp4`.
- Legenda sem autenticação com a mesma conversão SRT→VTT do servidor.
- `/assets` público, CORS refletindo a origem e 401 sem token.
- Progresso em memória com a lógica do `TrackingSystem`.

O catálogo (`mock-server/data.js`) tem três cursos: um sem módulos, com PDF no meio, legendas pt/en e
uma aula em AVI que o navegador não toca; um com módulos e ZIP; e um sem capa. Há rotas extras só
para os testes: `/__mock/log`, `/__mock/state`, `/__mock/reset` e `/__mock/expire-tokens`.
`mock-server/generate-media.sh` recria os vídeos.

## Gerar o `.ipk`

```bash
npm run package       # build + check + ares-package -> dist/com.rafael.vidya_0.2.0_all.ipk
```

O `scripts/package-ipk.mjs` abre o `.ipk` (ar + tar.gz) e confere se `appinfo.json`, `index.html`,
JS, CSS e ícones estão dentro de `usr/palm/applications/com.rafael.vidya/`. Para publicar uma versão
nova, mude `version` no `package.json` **e** no `public/appinfo.json`. O check-bundle acusa se ficarem
diferentes.

O `ares-package` avisa que falta `requiredACG`. Esse campo só é exigido para enviar o app à loja da
LG em webOS mais novos. Para instalar em modo desenvolvedor no webOS 6, não é necessário.

Para instalar, abrir e depurar na TV, siga o [checklist](docs/CHECKLIST-CASA.md).

## Ferramentas para o servidor (`tools/`)

- `tools/audit-media.sh <pasta-dos-cursos> [saída]` usa ffprobe em cada `.mp4/.mkv/.avi/.mov` e gera
  um CSV e um resumo marcando cada arquivo como OK, INCERTO ou INCOMPATIVEL para o A1 (áudio DTS,
  H.264 10 bits, AVI e codecs antigos). Não altera nada.
- `tools/fix-media.sh [--apply] <pasta|arquivo>...` cria `<nome>.tv.mp4` ao lado dos arquivos
  sinalizados. Copia o que já é compatível, converte o áudio para AAC e recodifica o vídeo só quando
  precisa. **Só simula por padrão** e nunca sobrescreve nem apaga.
- `tools/tv-test.sh` reúne atalhos para a TV e o servidor reais: `check`, `setup`, `key`, `install`,
  `api` (contrato do servidor, só leitura, em `tools/api-check.mjs`), `smoke` e `probe` (controlam o
  app na TV pelo DevTools remoto, em `tools/tv-drive.mjs`), `mock` e `token`.
- `tools/devmode-renew/` é um container que renova a sessão do Developer Mode a cada 24 h. Veja o
  [README](tools/devmode-renew/README.md).

## Limitações conhecidas

- **Nada foi testado na TV real nem no servidor real.** Esta sessão não tinha acesso à rede de casa. O
  player nativo do webOS não é o do Chromium, então seek, eventos e legendas podem se comportar
  diferente. É para isso que serve o [checklist](docs/CHECKLIST-CASA.md).
- Os E2E rodam com VP9/Opus (o Chromium do Playwright não tem H.264). O caminho H.264/AAC só será
  exercitado na TV ou num Chrome com codecs (`MOCK_CODEC=h264`).
- O servidor manda `video/mp4` até para MKV, e isso pode atrapalhar o player da TV
  (veja [SERVIDOR.md](docs/SERVIDOR.md)).
- Conteúdos que não são vídeo (PDF, HTML, TXT, ZIP, MD) só aparecem na lista.
- As legendas aparecem atrás da barra de controles enquanto ela está aberta.
- O token fica em texto puro no `localStorage` da TV, como num navegador.
- O `docker build` do `tools/devmode-renew` não pôde ser executado aqui, porque a rede da sessão não
  alcança os repositórios do Alpine. O `renew.sh` foi testado direto com `sh`.

## Próximos passos (fora do MVP)

- Perfis múltiplos (troca rápida de usuário).
- Download para assistir offline.
- Conteúdos que não são vídeo: PDF (pdf.js ou imagens renderizadas no servidor), texto e Markdown.
- Marcar ou desmarcar uma aula como concluída pela lista (`lecturetogglenotcomplete`).
- Velocidade de reprodução e escolha de faixa de áudio (`audioTracks` do webOS).
