# Observações sobre o servidor VIDYA

Sugestões para o fork [`rafaelcruzmartins/vidya`](https://github.com/rafaelcruzmartins/vidya).
Nada aqui foi alterado lá. Os números de linha são do commit `c8cc0bb`.

O app da TV não depende de nenhuma destas mudanças. Elas só tornam o servidor mais robusto.

## 1. `Content-Type` fixo em `video/mp4` no stream

`backend/routes/course.js:235` e `:244` respondem `Content-Type: video/mp4` para qualquer arquivo,
inclusive `.mkv`, `.avi` e `.mov`. O Chromium do navegador costuma ignorar isso e detectar o formato
pelo conteúdo. Já o player nativo do webOS pode confiar no MIME e recusar um MKV anunciado como MP4.

**Se os MKV falharem na TV e os MP4 funcionarem**, a correção sugerida é usar o MIME pela extensão:

```js
// backend/routes/course.js, dentro da rota /stream/:LectureId
const VIDEO_MIME = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mkv": "video/x-matroska",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".avi": "video/x-msvideo",
};
const contentType = VIDEO_MIME[path.extname(videoPath).toLowerCase()] || "application/octet-stream";
// ... e trocar os dois "Content-Type": "video/mp4" por "Content-Type": contentType
```

Para confirmar antes de mexer no servidor: toque na TV um `.mkv` e a cópia `.tv.mp4` que o
`tools/fix-media.sh` gera dele. Se só o MP4 tocar, o problema é o contêiner ou o MIME, não o codec.

## 2. `JWT_SECRET` fixo no código

`backend/routes/auth.js:7` e `backend/middleware/owner.js:4` usam `"your-jwt-secret-key"`. Quem conhece
esse valor (está no GitHub) consegue forjar um token de qualquer usuário, inclusive do admin.

- Na LAN o risco é baixo.
- **Se o servidor for exposto à internet**, troque por um segredo gerado e guardado, como o servidor
  já faz com o `expressSecret` em `backend/index.js`, que é gerado na primeira execução e salvo no
  arquivo de chaves. Por exemplo, um `jwtSecret` no mesmo arquivo, importado pelos dois módulos.

Trocar o segredo invalida os tokens emitidos. No app da TV isso aparece como "Sua sessão expirou"
e basta entrar de novo. O app não depende do valor do segredo.

## 3. Legenda sem autenticação

`GET /api/course/subtitle/:subtitleId` (`backend/routes/course.js:351`) não exige token. Quem tem o
`pathId` baixa a legenda. O risco é baixo (os ids são UUIDs e o conteúdo é só legenda), então fica
apenas anotado. Se um dia exigir autenticação, aceite também `?token=` (com `verifyQueryToken`). O app
da TV baixa a legenda com `fetch`, então dá para mandar o cabeçalho `Authorization` sem mudar a tag
`<track>`.

## Outros pontos encontrados ao ler o código

Nada disso bloqueia o app. O app tem timeout de 15 s e trata erros, mas o servidor pode ficar com
requisições penduradas:

- `POST /api/course/player`: o `catch` só faz `console.error` e não responde. A requisição fica
  aberta até o cliente desistir. Sugestão: `res.status(500).json({ error: "..." })`.
- `POST /api/course/progress/*`: os `catch` fazem `res.status(500)` sem `.send()`/`.end()`, então a
  resposta nunca termina.
- `GET /api/course/stream/:LectureId`: se o `LectureId` não existe, `lecture.path` lança `TypeError`
  numa função `async` sem `try/catch`. O Express 4 não captura isso e a requisição fica pendurada. Também
  não limita o `end` do `Range` a `fileSize - 1` nem responde `416` para intervalo inválido.
- O `cors` reflete qualquer origem com `credentials: true`. É isso que permite o app da TV (origem
  `null`, via `file://`) falar com o servidor. Se um dia restringir as origens, inclua `null` ou
  o app da TV para de funcionar.
