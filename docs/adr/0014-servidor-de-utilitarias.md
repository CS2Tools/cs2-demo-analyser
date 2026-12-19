# ADR 0014 — Servidor de Utilitárias: exceção restrita aos ADRs 0004 e 0008

**Status:** aceito (F6.0). Complementa o ADR 0004 e o ADR 0008; não os revoga.

## Requisito do usuário

> "não gostaria de abrir um server online, algo 100% offline que apenas seja
> controlado pelo app — de forma alguma pode ser prejudicial ou dar ban no cs2
> (vac, faceit, etc...)"

> "a segurança, não estar conectado ao cs2 e o cuidado para não ter risco
> principalmente de ban tem que ser em primeiro lugar"

E o requisito do ADR 0008 continua de pé: o analisador funciona sem o CS2
instalado e jamais tem risco de ban.

## Contexto

O usuário quer treinar granadas num servidor local, no estilo do NADR da
Refrag, controlado pelo app: instalar, ligar, desligar, trocar mapa, ajustes de
treino, bots, e levar para o servidor as utilitárias salvas no app (e trazer
de volta as feitas no servidor).

Isso esbarra em duas regras:

- **ADR 0004:** o app não usa rede. Mas o servidor dedicado (~70 GB) só existe
  como download da Valve, via SteamCMD.
- **ADR 0008:** o código não pode citar `cs2.exe` nem `gameinfo.gi`, e o
  `independence.test.ts` verifica isso no código, nas dependências e nos
  bundles. Mas o servidor dedicado **é** um `cs2.exe` — um segundo, em outra
  pasta, que não é o jogo do usuário.

A F6 foi prototipada fora do repositório (servidor em pasta própria, plugins
Metamod + CounterStrikeSharp + MatchZy + TreinoExtra) e validada em jogo antes
deste ADR: preditor e finder de granadas com erro de 0 a 3 unidades.

## Por que continua sem risco de ban

O que o VAC e os anti-cheats de terceiros vigiam é o **cliente do jogo**:
programas que abrem o processo `cs2.exe` do jogo, leem/escrevem a memória dele,
injetam código ou alteram os arquivos da instalação. Nada disso muda:

| O que | Antes | Com o servidor |
|---|---|---|
| Processo do jogo | nunca aberto, procurado nem enumerado | igual |
| Instalação do CS2 / Steam | nunca lida nem escrita | igual — o servidor vive em outra pasta, escolhida pelo usuário, e o app **recusa** pastas da Steam ou do jogo |
| Cliente do jogo | nenhum mod, nenhum parâmetro | igual — sem `-insecure`, sem plugin no cliente |
| Comunicação com o jogo | nenhuma | nenhuma — quem conecta é o usuário, digitando `connect 127.0.0.1` no console (o app só copia o texto, como já faz com `setpos`) |
| Servidor dedicado | — | outro programa, da Valve, com plugins **só nele**; o jogo se conecta a ele como a qualquer servidor comunitário |

Plugins de servidor (Metamod, CounterStrikeSharp) rodam no servidor, não no
jogo; servidores comunitários usam exatamente isso todos os dias.

**Limite honesto:** anti-cheats de terceiros com driver de kernel (FACEIT,
ESEA) estão sempre carregados e têm regras próprias que não
controlamos. O app **não** os detecta nem mexe neles; orienta o usuário a
fechar o cliente deles antes de treinar (ver "Avisos").

## Decisão

### 1. Dois papéis, dois processos

| Papel | Processo | Rede |
|---|---|---|
| **Analisador** (tudo que existe hoje + a página "Servidor de Utilitárias") | o de sempre | **nenhuma** — o bloqueio do ADR 0004 continua igual |
| **Instalador do servidor** | o mesmo executável, aberto com `--practice-installer`, numa janela e num processo à parte | **só** os endereços da Valve usados pelo SteamCMD; o resto é cancelado e registrado, como no ADR 0004 |

O analisador nunca baixa nada. O botão "Instalar/atualizar servidor" só abre o
instalador como processo filho e espera ele terminar.

O instalador:

1. mostra antes o tamanho (~70 GB), por que é pesado (é o servidor completo
   da Valve, com todos os mapas) e os avisos de segurança;
2. pede a pasta, confere espaço livre (~80 GB) e **recusa** pastas da Steam
   ou do jogo e pastas não vazias que não sejam um servidor nosso;
3. baixa o SteamCMD do endereço oficial da Valve e confere a assinatura
   digital do executável (Valve) antes de rodar;
4. roda `steamcmd +login anonymous +app_update 730 validate`;
5. aplica os plugins **embutidos no app**, com versões fixas e SHA-256
   conferidos (nada de plugin baixado da internet);
6. aplica a configuração travada (seção 3).

O SteamCMD é um programa da Valve e faz a própria rede; o bloqueio do Electron
não o alcança. Isso é aceito: ele só fala com a Valve, só roda dentro do
instalador e só quando o usuário pede.

### 2. Um pacote isolado: `@cs2/practice-server`

É o **único** código que pode citar o executável do servidor e os arquivos
dele. Vira um bundle próprio, `dist/practice-server.js`, carregado pelo
processo principal só quando a página do servidor é usada. O `main.js` e a UI
continuam passando nas regras de sempre.

O pacote pode:

- iniciar **apenas** `<pasta escolhida>/game/bin/win64/cs2.exe`, por `spawn`,
  com argumentos montados por uma função testada (seção 3);
- ler e escrever **apenas** dentro da pasta escolhida (configs, plugins, o
  `gameinfo.gi` **do servidor** para carregar o Metamod, o canal de arquivos);
- desligar o servidor pelo canal (comando `quit` do próprio servidor) e, como
  reserva, pelo `ChildProcess` que ele mesmo criou.

O pacote não pode — e o teste verifica:

- citar `steamapps`, `steam://`, registro da Valve, `libraryfolders.vdf`, a
  pasta do jogo;
- usar APIs de acesso a outro processo (`OpenProcess`, `ReadProcessMemory`…);
- **enumerar processos** (`tasklist`, `Get-Process`, `wmic`, bibliotecas de
  lista de processos). Ele nunca procura nada pelo nome: só conhece o processo
  que criou;
- passar `-insecure`, abrir RCON ou escutar fora do loopback.

### 3. Configuração travada do servidor

Argumentos fixos: `-dedicated -ip 127.0.0.1 -port 27015 +sv_lan 1`, mapa
validado por `^[a-z0-9_]+$` e pela existência do mapa na pasta do servidor.
`server.cfg`: `sv_lan 1`, `rcon_password ""`, `sv_visiblemaxplayers 1`.
CounterStrikeSharp com `AutoUpdateEnabled false` (não busca nada na internet) e
`PluginHotReloadEnabled false`.

O servidor abre um socket UDP em `127.0.0.1` — é outro processo, da Valve, só
acessível da própria máquina. O analisador continua sem nenhum socket.

### 4. Canal de arquivos (como o app conversa com o servidor)

Sem rede e sem RCON. Uma pasta dentro do servidor (`cfg/TreinoExtra/canal`):

- o app escreve `pedido_<id>.json` (`{comando, args}`);
- o plugin responde em `resposta_<id>.json` e mantém `estado.json` atualizado;
- **lista fechada** de comandos no plugin; nome de arquivo validado por regex;
  tamanho máximo; JSON inválido vira erro, não ação.

Granadas: **o banco do app é a lista oficial**. O app envia ao servidor as do
mapa carregado; o que é salvo no jogo volta pelo canal e entra no banco.

### 5. Ciclo de vida

- Fechar o app desliga o servidor.
- Se o app fechar à força, o servidor fica órfão: na próxima abertura, se o
  `estado.json` estiver recente, o app pede `quit` pelo canal. Nada de procurar
  processos.
- Atualizar: botão no painel, que abre o instalador. Quando o servidor falhar
  ao carregar (versão nova do CS2), o painel mostra "não conecta? atualize o
  servidor".
- Plugins quebrados por atualização do CS2 só são trocados por **nova versão
  do app**, com as versões novas testadas e os hashes atualizados. Até lá, o
  painel diz "servidor incompatível com a versão atual do CS2".
- Remover: botão no painel, com confirmação e o tamanho; apaga só a pasta do
  servidor. As granadas ficam no banco. O desinstalador do app pergunta se
  quer remover o servidor também.

### 6. Avisos ao usuário

- **Antes de instalar:** tamanho, por que é pesado, onde fica, o que é
  instalado, o que o app nunca faz.
- **Toda vez que liga:** feche o cliente do FACEIT/outros anti-cheats; conecte
  com `connect 127.0.0.1`; nunca use `-insecure`; se o Windows perguntar sobre o
  firewall para o servidor, clique em **Cancelar** (ele só precisa do
  loopback).
- **Página fixa "Segurança"**, com este ADR em linguagem simples.

Idioma (pt-BR/en) segue o do app, inclusive nas mensagens do servidor.

## Travas automáticas (a implementar junto com a F6.1)

`independence.test.ts` passa a ter:

1. **Código-fonte:** as regras atuais valem para tudo, **menos**
   `packages/practice-server`. Para ele, regras próprias: `cs2.exe` só no
   caminho relativo `game/bin/win64/cs2.exe`; `gameinfo.gi` e `.vpk` (os do
   servidor: o mapa é conferido antes de ligar) permitidos; tudo o mais proibido
   continua proibido, mais enumeração de processos, `-insecure` e RCON.
2. **Dependências:** a mesma regra de hoje, para todos os pacotes.
3. **Bundles:** `main.js` e `web/assets` com as regras de sempre;
   `practice-server.js` com as regras do pacote.
4. **Argumentos e configuração:** teste da função que monta os argumentos
   (`-ip 127.0.0.1`, `+sv_lan 1`, sem `-insecure`, mapa validado) e da
   configuração gerada.
5. **Pasta:** teste da recusa de pastas da Steam e do jogo.
6. **Rede do instalador:** teste da lista de endereços permitidos.

## Consequências

- O analisador continua sem rede e sem socket; quem quiser só analisar demos
  nunca baixa nada nem vê o servidor.
- O ADR 0008 ganha uma exceção **com fronteira de código**: um pacote, um
  bundle, regras de teste próprias. Fora dele, nada muda.
- O instalador do app cresce só os plugins embutidos (~100 MB); o servidor
  (~70 GB) é opcional e fica fora dele.
- Cada atualização do CS2 que quebrar os plugins exige uma nova versão do app.

## Entrega

1. **F6.1:** este ADR, o pacote, o instalador, ligar/desligar e os avisos.
2. **F6.2:** painel completo (mapa, ajustes, bots, granadas e grupos).
3. **F6.3:** sincronia de utilitárias (grupos e tipo de arremesso no banco) e
   "Testar no servidor" em qualquer granada de demo.
4. **F6.4:** pt-BR/en no servidor, **guia de comandos** (a "wiki" do servidor:
   cada comando, o que faz e como usar, no app e no jogo) e acabamento.
