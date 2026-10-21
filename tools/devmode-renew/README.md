# Renovação do Developer Mode (LG webOS)

A sessão do Developer Mode da TV tem prazo. Historicamente eram 50 h; a LG hoje documenta até 1000 h.
Quando expira, o Dev Mode desliga e **os apps instalados por `ares-install` são removidos**.
Este container chama periodicamente o endpoint que reinicia o contador.

## Endpoint (confirmado em fontes da comunidade, out/2026)

```
GET https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=<token>
GET https://developer.lge.com/secure/CheckDevModeSession.dev?sessionToken=<token>   (consulta)
```

- O mesmo URL e o mesmo parâmetro `sessionToken` aparecem no script oficial do webosbrew
  ([dev-utils/scripts/devmode-reset.sh](https://github.com/webosbrew/dev-utils/blob/main/scripts/devmode-reset.sh)),
  em [um gist com Cloudflare Worker](https://gist.github.com/leocb/f8180729590f75e465fb32754f02f40a) e no
  [webosbrew/dev-manager-desktop#256](https://github.com/webosbrew/dev-manager-desktop/issues/256).
- Resposta observada: `{"result":"success"|"fail","errorCode":"...","errorMsg":"..."}`. Com o nome
  errado do parâmetro, vem `ERR_006 "Check sessionToken"`
  ([dev-manager-desktop#173](https://github.com/webosbrew/dev-manager-desktop/issues/173)).
- **Não foi possível chamar o endpoint desta sessão de desenvolvimento**: o proxy dela bloqueia
  developer.lge.com. O script foi testado contra um servidor local que imita as duas respostas.
- Em [dev-manager-desktop#256](https://github.com/webosbrew/dev-manager-desktop/issues/256), um
  usuário relatou que o GET respondia sucesso sem reiniciar o contador na TV dele. O que funcionou
  foi o método oficial, que precisa do PC na rede da TV:
  `ares-launch --device tv com.palmdts.devmode -p '{"extend":true}'`.
  Confira o contador na TV no dia seguinte à primeira renovação.

## Token

O token fica num arquivo da TV. Pegue-o com a TV ligada e o Dev Mode ativo:

```bash
ares-novacom --device tv --run "cat /var/luna/preferences/devmode_enabled"
# ou, por SSH, com a chave baixada pelo `ares-novacom --getkey`:
ssh -i ~/.ssh/tv_webos -p 9922 prisoner@IP_DA_TV cat /var/luna/preferences/devmode_enabled
```

O token muda quando o Dev Mode é desligado e ligado de novo. Nesse caso, atualize o `.env`.
Uma alternativa é deixar o container reler o token da TV a cada ciclo (veja `TV_HOST` abaixo).

**Nunca faça commit do token.** O `.env` está no `.gitignore` desta pasta.

## Uso

```bash
cp .env.example .env          # preencha DEVMODE_TOKEN
docker compose up -d --build
docker compose logs -f        # "ok: sessão renovada (token abcd…)"
```

Teste rápido sem deixar rodando:

```bash
docker compose run --rm -e RUN_ONCE=1 devmode-renew
```

Sem Docker, o mesmo script roda via cron (precisa de `sh` e `curl`):

```cron
17 4 * * *  DEVMODE_TOKEN=xxxx RUN_ONCE=1 /caminho/tools/devmode-renew/renew.sh >> /var/log/devmode-renew.log 2>&1
```

| Variável | Padrão | Para quê |
|---|---|---|
| `DEVMODE_TOKEN` | (vazio) | token da sessão |
| `DEVMODE_TOKEN_FILE` | (vazio) | alternativa: arquivo com o token (Docker secret) |
| `TV_HOST` | (vazio) | IP da TV. Com a chave montada em `/ssh/tv_webos`, o token é relido por SSH a cada ciclo |
| `INTERVAL_HOURS` | `24` | intervalo entre renovações |
| `RETRY_MINUTES` | `60` | espera após uma falha |
| `RUN_ONCE` | `0` | `1` renova uma vez e sai (código de saída 0 ou 1) |

O log mostra só os 4 primeiros caracteres do token.

Com `TV_HOST`, o container roda como usuário sem privilégios e precisa conseguir ler a chave montada.
Se o log disser que não leu o token da TV, adicione `user: root` ao serviço no `docker-compose.yml`
ou ajuste o dono da cópia da chave.
