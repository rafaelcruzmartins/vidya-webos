# Prompt para o Claude Code na rede da TV

Abra o Claude Code num PC da mesma rede da TV e do servidor VIDYA (de preferência o próprio host do
servidor, para ele também rodar a auditoria dos vídeos). Antes, no terminal, defina a senha para ela
não passar pelo chat:

```bash
export VIDYA_PASS='sua-senha'
```

Depois cole o texto abaixo, trocando os três valores entre `<>`.

---

```text
Você vai testar na TV real o app webOS "VIDYA" (cliente de TV do meu servidor VIDYA de cursos).
Ele foi desenvolvido numa sessão sem acesso à minha rede; agora você está na rede da TV.

Dados:
- TV: LG OLED65A1 (webOS 6), IP <IP-DA-TV>
- Servidor VIDYA: <http://IP-DO-SERVIDOR:31415>, usuário <USUARIO>
- A senha está na variável de ambiente VIDYA_PASS. Não me peça a senha e nunca a imprima.

1. Preparação
   git clone https://github.com/rafaelcruzmartins/vidya-webos.git
   cd vidya-webos && npm ci
   Leia README.md, docs/CHECKLIST-CASA.md e docs/SERVIDOR.md.
   Exporte: TV_IP=<IP-DA-TV> VIDYA_URL=<http://IP-DO-SERVIDOR:31415> VIDYA_USER=<USUARIO>
   Rode `tools/tv-test.sh check` e me diga o que falta.
   (Opcional: `npx playwright install chromium && npm test` confirma que a base passa nesta máquina.)

2. Servidor (sem TV)
   `tools/tv-test.sh api`: confere o contrato da API no servidor real. Só leitura.

3. Conectar à TV. Eu faço a parte física quando você pedir, numa mensagem só:
   - instalar e abrir o app "Developer Mode" na TV, ligar Dev Mode Status (a TV reinicia) e Key Server;
   - ler a passphrase na tela da TV.
   Depois: `tools/tv-test.sh setup $TV_IP`, `tools/tv-test.sh key` e `tools/tv-test.sh install`.
   Configure o servidor e faça o login no app pelo DevTools, sem o controle:
   `tools/tv-test.sh drive type "<IP-DO-SERVIDOR>:31415"`, `drive keys Enter`, `drive type "$VIDYA_USER"`,
   `drive keys Enter` e, para a senha, `node tools/tv-drive.mjs --device tv type "$VIDYA_PASS" >/dev/null`
   seguido de `drive keys Enter` (confira com `drive state`). Se a senha for vazia, pule o `type` e só mande o Enter. Se preferir, peça para eu fazer pelo controle.

4. Testes automáticos na TV (pelo DevTools remoto, sem controle na mão)
   - `tools/tv-test.sh smoke`: abre curso, toca, Play/Pause, menu, Voltar. Grava alguns segundos de progresso na primeira aula do primeiro curso de "Meus cursos" (ou de "Explorar cursos", se a conta não tiver inscrição).
   - `tools/tv-test.sh probe --limit 3`: testa o decodificador da TV em até 3 aulas de vídeo por curso e gera tv-results/probe.csv. Se fizer sentido, rode sem --limit (demora).
   - `tools/tv-test.sh drive state | keys ... | screenshot`: para investigar.
   Se algo falhar, use `ares-inspect --device tv --app com.rafael.vidya` e o DevTools para ver console e rede.

5. Auditoria dos vídeos (no host do servidor; me pergunte onde ficam as pastas dos cursos)
   `tools/audit-media.sh <pasta-dos-cursos> ./relatorio-midia`
   Cruze com tv-results/probe.csv: o que o audit marca INCOMPATIVEL/INCERTO e falhou ou passou de verdade na TV.
   `tools/fix-media.sh` só em modo simulação. Não rode com --apply sem eu aprovar a lista.
   Escolha comigo 3 aulas para teste manual: um MP4, um MKV e o pior caso do audit.

6. O que só eu consigo ver
   Junte numa lista curta de perguntas sim/não os itens do docs/CHECKLIST-CASA.md §6 que o DevTools não
   confirma: imagem e som saindo, legenda visível e legível, foco visível do sofá, teclado virtual,
   Magic Remote (ponteiro, clique, rodinha), botão Home no meio do vídeo, teclas coloridas.
   Guie-me item a item e anote as respostas.

7. Renovação do Dev Mode
   `tools/tv-test.sh token` grava o token em tools/devmode-renew/.env (fora do git; não mostre o token).
   Me pergunte antes de subir o container (`docker compose up -d --build` em tools/devmode-renew).

Regras
- Não altere o repositório do servidor (rafaelcruzmartins/vidya) nem os arquivos de vídeo.
- Nunca imprima nem faça commit de senha ou token.
- Nada destrutivo na TV ou no servidor sem me perguntar.
- Se achar um bug no app, corrija na main, rode `npm test` e `npm run package`,
  reinstale com `tools/tv-test.sh install`, repita o teste e faça commit. Pergunte antes de dar push.

Entrega
Crie docs/RELATORIO-TV.md com:
- tabela de cada item do checklist com OK / FALHA / NÃO TESTADO e a evidência (saída do comando, screenshot em tv-results/ ou minha resposta);
- resultado do `api`, do `smoke` e o resumo do `probe` cruzado com o audit;
- bugs encontrados, o que você corrigiu e o que ficou pendente.
Faça commit do relatório (sem tv-results/ e sem relatorio-midia/, que podem ter nomes dos meus cursos)
e me pergunte antes do push. No fim, me dê um resumo curto.
```

---

## O que as ferramentas fazem

| Comando | Precisa de | Grava algo? |
|---|---|---|
| `tools/tv-test.sh check` | nada | não |
| `tools/tv-test.sh api` | `VIDYA_URL`, `VIDYA_USER`, `VIDYA_PASS` | não (só leitura) |
| `tools/tv-test.sh setup/key/install` | TV com Dev Mode e Key Server | instala o app na TV |
| `tools/tv-test.sh smoke` | app aberto e logado na TV | alguns segundos de progresso numa aula |
| `tools/tv-test.sh probe` | app aberto e logado na TV, fora do player | não (só lê o stream) |
| `tools/tv-test.sh drive type/keys/state` | app aberto na TV | o que as teclas fizerem no app |
| `tools/tv-test.sh token` | TV com Dev Mode | `tools/devmode-renew/.env` (fora do git) |

`smoke` e `probe` usam o DevTools remoto que o `ares-inspect` abre (protocolo CDP): leem a tela,
apertam teclas e testam `<video>` dentro do app rodando na TV. O `probe` cria um `<video>` escondido
para cada aula e anota se ela carregou, tocou, a resolução e o código de erro. Os contadores de bytes
de áudio e vídeo decodificados são do Chromium e podem não funcionar no player do webOS. Por isso,
"SEM_AUDIO?" sai com interrogação.

Os dois foram testados contra um Chromium local que fazia o papel da TV, com o servidor mock. Na TV
real não foram testados.
