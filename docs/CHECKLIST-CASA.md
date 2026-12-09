# Checklist para fazer em casa (TV + servidor)

Tudo o que dependia da sua rede ficou para cá. Siga na ordem e marque os itens.
Se quiser delegar a um Claude Code rodando na rede da TV, use o [prompt pronto](PROMPT-CLAUDE-CASA.md).
Comandos `ares-*` rodam no PC. `tv` é o nome que você vai dar à TV no passo 2.

## 1. Modo Desenvolvedor na TV

- [ ] Crie uma conta em <https://webostv.developer.lge.com> (LG Developer). Use a mesma conta LG na TV.
- [ ] Na TV, abra a **LG Content Store**, busque **Developer Mode** e instale.
- [ ] Abra o app Developer Mode, entre com a conta LG Developer e ligue **Dev Mode Status**. A TV reinicia.
- [ ] Abra o app de novo e ligue **Key Server**. Anote o **IP** e a **passphrase** que ele mostra.
- [ ] Repare no contador **Remaining Session Time**. Quando ele zera, o Dev Mode desliga e **o app
      instalado some**. A renovação automática está no passo 7.

## 2. Ferramentas no PC

- [ ] Instale o Node.js 18+ e depois:
  ```bash
  npm install -g @webos-tools/cli
  ares-setup-device --version
  ```
- [ ] Cadastre a TV (troque o IP):
  ```bash
  ares-setup-device -a tv -i "host=192.168.1.60" -i "port=9922" -i "username=prisoner"
  ```
  O modo interativo também serve: rode `ares-setup-device`, escolha *add*, nome `tv`, o IP, a porta `9922` e o usuário `prisoner`.
- [ ] Baixe a chave SSH da TV, com o Key Server ligado:
  ```bash
  ares-novacom --device tv --getkey
  ```
  Quando pedir, digite a **passphrase** que aparece no app Developer Mode (diferencia maiúsculas).
- [ ] Teste a conexão:
  ```bash
  ares-device --device tv --system-info
  ```

## 3. Instalar e abrir o app

- [ ] No PC, dentro deste repositório:
  ```bash
  ares-install --device tv dist/com.rafael.vidya_0.2.0_all.ipk
  ares-launch  --device tv com.rafael.vidya
  ```
  Para gerar o `.ipk` de novo depois de mudar o código: `npm ci && npm run package`.
- [ ] O app também aparece na lista de apps da TV como **VIDYA**.
- [ ] Na primeira tela, digite o endereço do servidor (ex.: `192.168.1.50:31415`) e entre com seu usuário.

### Depuração (DevTools remoto)

```bash
ares-inspect --device tv --app com.rafael.vidya --open
```

Abre o Web Inspector do app rodando na TV, com console, rede (veja as chamadas `/api/...`) e elementos.
Sem `--open`, ele mostra a URL para colar no Chrome do PC. O log do sistema sai em `ares-log --device tv`.

### Opcional: testar primeiro com o servidor mock

Se quiser separar "problema do app" de "problema do servidor ou dos arquivos", rode o mock no PC
(usa vídeos H.264/AAC, que a TV toca) e aponte a TV para ele:

```bash
npm ci
MOCK_CODEC=h264 npm run mock      # escuta em 0.0.0.0:31415
```

Na TV, use `IP-DO-PC:31415`, usuário `rafael` e senha `senha123`. Se o firewall do PC bloquear, libere a porta 31415.

## 4. Auditar os vídeos do servidor

No host do servidor VIDYA (precisa do `ffmpeg`/`ffprobe`):

- [ ] Copie a pasta `tools/` deste repositório para lá e rode:
  ```bash
  tools/audit-media.sh /caminho/da/pasta/de/cursos ./relatorio-midia
  ```
- [ ] Leia `relatorio-midia/media-audit-resumo.txt`:
  - **OK**: H.264 8 bits, HEVC, VP9 ou AV1 com áudio AAC/AC3/E-AC3/MP3 em MP4/MKV/MOV. Deve tocar.
  - **INCOMPATIVEL**: não toca no A1. Os casos mais comuns são **áudio DTS** na faixa principal e **H.264 10 bits** (perfil High 10).
  - **INCERTO**: pode tocar ou não (AVI, DivX/Xvid, MPEG-2, Opus, FLAC, DTS só numa faixa secundária). Teste na TV.
- [ ] Abra o `media-audit.csv` numa planilha para filtrar por curso e por codec.
- [ ] Opcional: gere cópias compatíveis. O script **nunca apaga nem sobrescreve** e, por padrão, só simula:
  ```bash
  tools/fix-media.sh /caminho/da/pasta/de/cursos                 # mostra o que faria
  tools/fix-media.sh --apply "/caminho/do/curso problemático"    # converte de verdade
  ```
  Ele grava `<nome>.tv.mp4` ao lado do original. Remux é rápido. Recodificar vídeo (10 bits ou AVI antigo) demora.
  **Atenção:** o VIDYA agrupa os arquivos de uma pasta pelo número inicial do nome. Com
  `01 Aula.mkv` e `01 Aula.tv.mp4` lado a lado, só um deles vira aula. Depois de conferir a cópia,
  mova o original para fora da pasta do curso e mande o VIDYA reescanear. Se preferir não mexer
  nas pastas dos cursos, use `--out-dir /outra/pasta`.

## 5. Testar três aulas reais

- [ ] **Um MP4** (status OK no audit): toca, a legenda aparece e ←/→ avançam e voltam.
- [ ] **Um MKV** (status OK no audit): se não tocar e o MP4 tocar, veja `docs/SERVIDOR.md` §1 (MIME do stream).
- [ ] **O pior caso do audit** (ex.: MKV com DTS ou AVI): deve aparecer a tela "Não foi possível
      reproduzir" com o botão "Pular para a próxima aula". Depois teste a cópia `.tv.mp4` dele.

Anote o código do erro mostrado na tela (2 = rede, 3 = decodificação, 4 = formato não suportado).

## 6. Verificação funcional na TV

Controle comum:
- [ ] Setas movem o foco e a borda amarela fica sempre visível. A lista rola acompanhando o foco.
- [ ] OK abre cursos e aulas. Na aula PDF/ZIP aparece "não disponível na TV".
- [ ] **Voltar** volta uma tela. No início, pede confirmação para sair, e "Sair" fecha o app.
- [ ] O teclado virtual aparece nos campos de servidor, usuário, senha e busca. Enter no usuário leva à senha.
- [ ] No player: OK pausa e retoma. ←/→ pulam 10 s, e segurar acelera (20, 30, 60 s). ↑/↓ abrem o menu
      (Anterior, Pausar, Próxima, Legendas, Sair). Voltar fecha o menu e, de novo, sai do player.
- [ ] Teclas de mídia do controle: Play (415), Pause (19), Stop (413), Avançar (417) e Retroceder (412).
- [ ] Legenda: começa no idioma preferido do usuário. A troca pelo menu vale para as próximas aulas.
- [ ] Retomada: assista mais de 10 s de uma aula, saia com Voltar e abra de novo. Deve oferecer "Retomar em m:ss".
      Confira no navegador do PC (player web) que a posição é a mesma.
- [ ] Fim da aula: aparece "A seguir" com contagem de 5 s, pulando PDFs. A aula fica "Concluída" na lista.
- [ ] "Continuar assistindo" no início leva direto à última aula.
- [ ] Início: "Meus cursos" só com os cursos inscritos e "Explorar cursos" com o resto. Num curso de
      Explorar, "Inscrever-se" leva o curso para Meus cursos; "Sair do curso" devolve, sem perder o progresso.
- [ ] Capas: as `.avif` da 1.5.0 não abrem no navegador da TV; o cartão deve mostrar o nome do curso, sem ícone quebrado.
- [ ] Botão Home do controle no meio de um vídeo: ao voltar ao app, o vídeo está pausado e a posição foi salva.
- [ ] Teclas coloridas no início: vermelho = Buscar, azul = Configurações.

Magic Remote:
- [ ] O ponteiro sobre um item move o foco para ele, e o clique abre.
- [ ] A rodinha rola as listas.
- [ ] Mexer o ponteiro no player mostra a barra de progresso.
- [ ] Alternar entre ponteiro e setas não deixa o foco perdido.

Sessão:
- [ ] Em Configurações → "Sair", o app volta ao login e não abre mais sem senha.
- [ ] Token vencido (7 dias) ou servidor com segredo trocado leva ao login com "Sua sessão expirou".

## 7. Renovação automática do Dev Mode

Veja também `tools/devmode-renew/README.md`.

- [ ] Pegue o token da sessão (com a TV ligada e o Dev Mode ativo):
  ```bash
  ares-novacom --device tv --run "cat /var/luna/preferences/devmode_enabled"
  ```
  Se o seu CLI não tiver `--run`, use SSH direto (a chave é a que o `--getkey` salvou em `~/.ssh/tv_webos`):
  ```bash
  ssh -i ~/.ssh/tv_webos -p 9922 prisoner@192.168.1.60 cat /var/luna/preferences/devmode_enabled
  ```
- [ ] No servidor de casa:
  ```bash
  cd tools/devmode-renew
  cp .env.example .env    # cole o token em DEVMODE_TOKEN (o .env não vai para o git)
  docker compose up -d --build
  docker compose logs -f  # deve aparecer "ok: sessão renovada"
  ```
- [ ] No dia seguinte, confira na TV que o **Remaining Session Time** voltou ao máximo.
- [ ] Se o log disser "ok" mas o contador da TV continuar caindo (há relato disso), use o método
      oficial, que precisa do PC na rede:
  ```bash
  ares-launch --device tv com.palmdts.devmode -p '{"extend":true}'
  ```
  Ou aperte "Extend" no app Developer Mode. Hoje a LG documenta sessões de até 1000 h, então
  renovar uma vez por mês já costuma bastar.
