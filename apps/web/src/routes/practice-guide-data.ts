// Guia de comandos do Servidor de Utilitarias (F6.4): o "wiki" do servidor, dentro do app.
// Textos nas duas linguas aqui mesmo: sao muitos e longos, e so esta pagina usa.
// Fonte: os comandos registrados no TreinoExtra (plugin/TreinoExtra) e os de treino do MatchZy 0.9.3.

export type Lingua = 'pt' | 'en';
type Texto = Record<Lingua, string>;

export type Categoria = 'granadas' | 'predicao' | 'lineups' | 'finder' | 'jogador' | 'bots' | 'spawns' | 'visual' | 'modo';
export type Origem = 'TreinoExtra' | 'MatchZy';

export interface Comando {
  cmd: string;
  args?: string;
  /** outros nomes que fazem o mesmo */
  apelidos?: string[];
  categoria: Categoria;
  origem: Origem;
  texto: Texto;
}

export const CATEGORIAS: Record<Categoria, Texto> = {
  granadas: { pt: 'Granadas e arremessos', en: 'Grenades and throws' },
  predicao: { pt: 'Predição', en: 'Prediction' },
  lineups: { pt: 'Lineups e grupos', en: 'Lineups and groups' },
  finder: { pt: 'Localizador de granadas', en: 'Grenade finder' },
  jogador: { pt: 'Jogador e armas', en: 'Player and weapons' },
  bots: { pt: 'Bots', en: 'Bots' },
  spawns: { pt: 'Spawns', en: 'Spawns' },
  visual: { pt: 'Visualização', en: 'View' },
  modo: { pt: 'Modo de treino', en: 'Practice mode' },
};

const c = (
  cmd: string,
  categoria: Categoria,
  origem: Origem,
  pt: string,
  en: string,
  extra: { args?: string; apelidos?: string[] } = {},
): Comando => ({ cmd, categoria, origem, texto: { pt, en }, ...extra });

export const COMANDOS_GUIA: Comando[] = [
  // granadas
  c('.rethrow', 'granadas', 'MatchZy', 'Joga de novo a sua última granada, do mesmo lugar e com a mesma trajetória.', 'Throws your last grenade again, from the same spot with the same trajectory.', { apelidos: ['.throw'] }),
  c('.rethrowsmoke', 'granadas', 'MatchZy', 'Joga de novo a sua última smoke (também .rethrowflash, .rethrowgrenade, .rethrowmolotov, .rethrowdecoy).', 'Throws your last smoke again (also .rethrowflash, .rethrowgrenade, .rethrowmolotov, .rethrowdecoy).'),
  c('.last', 'granadas', 'MatchZy', 'Volta para o lugar e a mira de onde você jogou a última granada.', 'Takes you back to the spot and aim of your last throw.'),
  c('.back', 'granadas', 'MatchZy', 'Volta N granadas no seu histórico de arremessos (posição e mira).', 'Goes back N grenades in your throw history (position and aim).', { args: 'N' }),
  c('.throwindex', 'granadas', 'MatchZy', 'Joga de novo a granada número N do seu histórico.', 'Rethrows grenade number N from your history.', { args: 'N', apelidos: ['.throwidx'] }),
  c('.lastindex', 'granadas', 'MatchZy', 'Mostra o número da sua última granada no histórico.', 'Shows the number of your last grenade in the history.'),
  c('.delay', 'granadas', 'MatchZy', 'Põe um atraso (em segundos) na sua última granada, usado pelo .rethrow — útil para treinar execuções com tempo.', 'Sets a delay (in seconds) on your last grenade, used by .rethrow — handy for timed executes.', { args: 'segundos' }),
  c('.replay', 'granadas', 'TreinoExtra', 'Um bot refaz o seu último arremesso: anda o mesmo caminho e solta a mesma granada. Precisa de um bot (.bot).', 'A bot redoes your last throw: walks the same path and releases the same grenade. Needs a bot (.bot).'),
  c('.clear', 'granadas', 'MatchZy', 'Apaga as smokes e molotovs que estão no mapa.', 'Removes the smokes and molotovs on the map.'),
  c('.autoclear', 'granadas', 'TreinoExtra', 'Liga/desliga: smokes e molotovs antigas somem quando você joga outra granada.', 'On/off: old smokes and molotovs disappear when you throw another grenade.'),
  c('.fastforward', 'granadas', 'MatchZy', 'Avança o tempo do servidor em 20 segundos (para ver a smoke assentar ou a molotov apagar).', 'Fast-forwards server time by 20 seconds (to see the smoke settle or the molotov burn out).', { apelidos: ['.ff'] }),
  c('.timer', 'granadas', 'MatchZy', 'Cronômetro: começa na hora; digite .timer de novo para parar e ver o tempo.', 'Timer: starts right away; type .timer again to stop it and see the time.'),
  c('.noflash', 'granadas', 'MatchZy', 'Liga/desliga: as flashes não cegam você.', 'On/off: flashes do not blind you.', { apelidos: ['.noblind'] }),
  c('.break', 'granadas', 'MatchZy', 'Quebra os vidros e portas quebráveis do mapa.', 'Breaks the map\u2019s breakable glass and doors.'),
  // predicao
  c('Segurar E', 'predicao', 'TreinoExtra', 'Com uma granada na mão, segure E: aparece a linha de onde ela vai cair e um X no ponto de queda.', 'With a grenade in hand, hold E: a line shows where it will land, with an X at the landing spot.'),
  c('E duas vezes', 'predicao', 'TreinoExtra', 'Dois toques rápidos no E trocam o modo: normal ou pulo (jump throw).', 'Two quick taps on E switch the mode: normal or jump throw.'),
  c('.predforca', 'predicao', 'TreinoExtra', 'Troca a força prevista: clique esquerdo (forte), os dois (médio) ou direito (fraco).', 'Switches the predicted strength: left click (full), both (medium) or right click (short).'),
  c('.prediction', 'predicao', 'TreinoExtra', 'Liga/desliga a predição.', 'Turns the prediction on/off.'),
  // lineups
  c('.mapsave', 'lineups', 'TreinoExtra', 'Salva a última granada (espere ela estourar) como lineup deste mapa, com o nome que você quiser.', 'Saves your last grenade (wait for it to pop) as a lineup for this map, with any name.', { args: 'nome' }),
  c('.maplist', 'lineups', 'TreinoExtra', 'Lista as lineups do mapa (do grupo ativo), com o número de cada uma.', 'Lists the map\u2019s lineups (of the active group), with their numbers.'),
  c('.mapgo', 'lineups', 'TreinoExtra', 'Vai até a lineup N, já com a mira certa.', 'Goes to lineup N, already aimed.', { args: 'N' }),
  c('.mapdel', 'lineups', 'TreinoExtra', 'Apaga a lineup N.', 'Deletes lineup N.', { args: 'N' }),
  c('.mapgrenades', 'lineups', 'TreinoExtra', 'Mostra/esconde os marcadores das lineups no mapa. Mire num marcador e aperte E para ir até a lineup.', 'Shows/hides lineup markers on the map. Aim at a marker and press E to go to that lineup.'),
  c('.creategroup', 'lineups', 'TreinoExtra', 'Cria um grupo de lineups (ex.: execute_b).', 'Creates a lineup group (e.g. b_execute).', { args: 'grupo' }),
  c('.addtogroup', 'lineups', 'TreinoExtra', 'Põe a lineup N no grupo.', 'Adds lineup N to the group.', { args: 'N grupo' }),
  c('.removefromgroup', 'lineups', 'TreinoExtra', 'Tira a lineup N do grupo.', 'Removes lineup N from the group.', { args: 'N grupo' }),
  c('.groups', 'lineups', 'TreinoExtra', 'Lista os grupos do mapa e quantas lineups cada um tem.', 'Lists the map\u2019s groups and how many lineups each has.'),
  c('.loadgroup', 'lineups', 'TreinoExtra', 'Mostra só as lineups do grupo (ou "todos" para voltar a mostrar tudo).', 'Shows only the group\u2019s lineups ("todos" shows all again).', { args: 'grupo | todos' }),
  c('.savenade', 'lineups', 'MatchZy', 'Lineups do MatchZy: salva a sua posição e mira com um nome (.loadnade, .deletenade, .listnades).', 'MatchZy lineups: saves your position and aim with a name (.loadnade, .deletenade, .listnades).', { args: 'nome', apelidos: ['.sn'] }),
  // finder
  c('.draw', 'finder', 'TreinoExtra', 'Fique onde a granada deve cair e marque o alvo (um círculo no chão). O raio é opcional; ".draw off" apaga.', 'Stand where the grenade should land and mark the target (a circle on the ground). Radius is optional; ".draw off" clears it.', { args: '[raio | off]' }),
  c('.find', 'finder', 'TreinoExtra', 'Do lugar de onde quer jogar, procura miras que fazem a granada cair no alvo. Sem tipo, usa a granada na mão.', 'From where you want to throw, searches aims that land the grenade on the target. Without a type, uses the grenade in hand.', { args: '[smoke | flash | he | molotov]' }),
  c('.findgo', 'finder', 'TreinoExtra', 'Vai para o resultado N da busca, com a mira certa e a trajetória desenhada.', 'Goes to search result N, aimed, with the trajectory drawn.', { args: 'N' }),
  c('.findstop', 'finder', 'TreinoExtra', 'Cancela a busca.', 'Cancels the search.'),
  // jogador
  c('.gun', 'jogador', 'TreinoExtra', 'Dá uma arma ou granada: ak47, m4a1s, awp, deagle, smoke, flash, molly, he...', 'Gives a weapon or grenade: ak47, m4a1s, awp, deagle, smoke, flash, molly, he...', { args: 'arma', apelidos: ['.arma'] }),
  c('.r', 'jogador', 'TreinoExtra', 'Renasce.', 'Respawns you.', { apelidos: ['.respawn'] }),
  c('.savepos', 'jogador', 'TreinoExtra', 'Guarda a sua posição e mira.', 'Saves your position and aim.'),
  c('.goto', 'jogador', 'TreinoExtra', 'Volta à posição guardada com .savepos.', 'Goes back to the position saved with .savepos.'),
  c('.god', 'jogador', 'MatchZy', 'Liga/desliga: você não leva dano.', 'On/off: you take no damage.'),
  c('.bhop', 'jogador', 'TreinoExtra', 'Liga/desliga o bunny hop automático.', 'Turns automatic bunny hop on/off.'),
  c('.t', 'jogador', 'MatchZy', 'Vai para o time T (.ct para CT, .spec para espectador).', 'Joins T (.ct for CT, .spec for spectator).'),
  c('.observeme', 'jogador', 'TreinoExtra', 'Manda os outros jogadores para o espectador, assistindo você. .restore devolve.', 'Sends the other players to spectate you. .restore puts them back.'),
  c('.restore', 'jogador', 'TreinoExtra', 'Devolve os jogadores mandados ao espectador pelo .observeme.', 'Returns the players sent to spectator by .observeme.'),
  // bots
  c('.bot', 'bots', 'MatchZy', 'Põe um bot onde você está, olhando para onde você olha.', 'Places a bot where you stand, facing where you face.'),
  c('.crouchbot', 'bots', 'MatchZy', 'Põe um bot agachado onde você está.', 'Places a crouching bot where you stand.', { apelidos: ['.cbot'] }),
  c('.boost', 'bots', 'MatchZy', 'Põe um bot embaixo de você (boost). .crouchboost: bot agachado.', 'Places a bot under you (boost). .crouchboost: crouching bot.'),
  c('.nobots', 'bots', 'MatchZy', 'Remove todos os bots.', 'Removes all bots.'),
  c('.bring', 'bots', 'TreinoExtra', 'Traz o bot (o da sua mira, ou o mais perto) para onde você está. .bringaim: e olhando para onde você olha.', 'Brings the bot (the one you aim at, or the nearest) to you. .bringaim: also facing where you face.'),
  c('.dismiss', 'bots', 'TreinoExtra', 'Remove o bot da sua mira.', 'Removes the bot you are aiming at.'),
  c('.jump', 'bots', 'TreinoExtra', 'O bot da sua mira pula.', 'The bot you aim at jumps.'),
  c('.botgun', 'bots', 'TreinoExtra', 'Dá uma arma ao bot da sua mira.', 'Gives a weapon to the bot you aim at.', { args: 'arma' }),
  c('.kevlar', 'bots', 'TreinoExtra', 'Dá colete e capacete ao bot da sua mira.', 'Gives kevlar and helmet to the bot you aim at.', { apelidos: ['.armor'] }),
  c('.botstakedamage', 'bots', 'TreinoExtra', 'Liga/desliga: bots levam dano (para testar dano de HE e molotov).', 'On/off: bots take damage (to test HE and molotov damage).'),
  c('.xray', 'bots', 'TreinoExtra', 'Liga/desliga o contorno dos bots, visível através das paredes.', 'Turns the bot outline on/off, visible through walls.'),
  // spawns
  c('.spawn', 'spawns', 'MatchZy', 'Vai para o spawn N do seu time (.ctspawn N e .tspawn N para escolher o time).', 'Goes to spawn N of your team (.ctspawn N and .tspawn N pick the team).', { args: 'N' }),
  c('.bestspawn', 'spawns', 'MatchZy', 'Vai para o spawn mais perto de onde você está (.worstspawn: o mais longe; também .bestctspawn, .besttspawn...).', 'Goes to the spawn nearest to you (.worstspawn: the farthest; also .bestctspawn, .besttspawn...).'),
  c('.showspawns', 'spawns', 'MatchZy', 'Mostra os spawns no mapa (.hidespawns esconde).', 'Shows the spawns on the map (.hidespawns hides them).'),
  c('.atspawn', 'spawns', 'TreinoExtra', 'Vai ao spawn T número N já com a mira do spawn (.actspawn N para CT).', 'Goes to T spawn number N with the spawn\u2019s aim (.actspawn N for CT).', { args: 'N' }),
  c('.rspawn', 'spawns', 'TreinoExtra', 'Spawn aleatório (.rtspawn só T, .rctspawn só CT).', 'Random spawn (.rtspawn T only, .rctspawn CT only).'),
  // visual
  c('.impacts', 'visual', 'MatchZy', 'Liga/desliga a marca dos impactos de tiro.', 'Turns bullet impact markers on/off.'),
  c('.traj', 'visual', 'MatchZy', 'Liga/desliga o rastro da trajetória das granadas.', 'Turns the grenade trajectory trail on/off.'),
  c('.pip', 'visual', 'MatchZy', 'Liga/desliga a janelinha que segue a granada no ar.', 'Turns the picture-in-picture that follows the grenade on/off.'),
  // modo
  c('.prac', 'modo', 'MatchZy', 'Liga o modo de treino (o servidor já começa nele).', 'Turns practice mode on (the server already starts in it).'),
  c('.exitprac', 'modo', 'MatchZy', 'Sai do modo de treino.', 'Leaves practice mode.'),
  c('.dryrun', 'modo', 'MatchZy', 'Simula um round de verdade (tempo, dinheiro e compra normais) sem sair do treino.', 'Simulates a real round (normal time, money and buying) without leaving practice.', { apelidos: ['.dry'] }),
  c('.ajuda', 'modo', 'TreinoExtra', 'Mostra no chat o resumo dos comandos do TreinoExtra (.help mostra os do MatchZy).', 'Shows a summary of the TreinoExtra commands in chat (.help shows MatchZy\u2019s).', { apelidos: ['.extras'] }),
];

export interface Tutorial {
  titulo: Texto;
  passos: Texto[];
}

export const TUTORIAIS: Tutorial[] = [
  {
    titulo: { pt: 'Entrar no servidor', en: 'Join the server' },
    passos: [
      { pt: 'Feche o cliente do FACEIT e outros anti-cheats de terceiros.', en: 'Close the FACEIT client and other third-party anti-cheats.' },
      { pt: 'Ligue o servidor nesta página e escolha o mapa.', en: 'Start the server on this page and pick the map.' },
      { pt: 'Se o Windows perguntar se o "Counter-Strike 2" (o servidor, não o seu jogo) pode acessar redes, clique em Cancelar.', en: 'If Windows asks whether "Counter-Strike 2" (the server, not your game) can access networks, click Cancel.' },
      { pt: 'Abra o CS2 normalmente, abra o console (tecla ~) e digite connect 127.0.0.1.', en: 'Open CS2 normally, open the console (~ key) and type connect 127.0.0.1.' },
    ],
  },
  {
    titulo: { pt: 'Treinar uma granada', en: 'Practise a grenade' },
    passos: [
      { pt: 'Pegue a granada: .gun smoke (ou flash, molly, he), ou pelo painel.', en: 'Get the grenade: .gun smoke (or flash, molly, he), or from the panel.' },
      { pt: 'Segure E para ver onde ela cai antes de jogar.', en: 'Hold E to see where it lands before throwing.' },
      { pt: 'Jogou e quer ver de novo? .rethrow. Quer voltar ao lugar? .last.', en: 'Threw it and want to see it again? .rethrow. Back to the spot? .last.' },
      { pt: '.clear apaga as granadas do mapa; .ff acelera o tempo.', en: '.clear removes grenades from the map; .ff speeds up time.' },
    ],
  },
  {
    titulo: { pt: 'Salvar e organizar lineups', en: 'Save and organise lineups' },
    passos: [
      { pt: 'Jogue a granada e espere ela estourar.', en: 'Throw the grenade and wait for it to pop.' },
      { pt: '.mapsave nome salva a lineup; aparece um marcador no mapa.', en: '.mapsave name saves the lineup; a marker appears on the map.' },
      { pt: 'Mire num marcador e aperte E para ir até ele, ou use .mapgo N.', en: 'Aim at a marker and press E to go there, or use .mapgo N.' },
      { pt: 'Agrupe com .addtogroup N grupo e mostre só um grupo com .loadgroup grupo.', en: 'Group them with .addtogroup N group and show one group with .loadgroup group.' },
    ],
  },
  {
    titulo: { pt: 'Achar uma lineup nova (localizador)', en: 'Find a new lineup (finder)' },
    passos: [
      { pt: 'Vá até onde a granada deve cair e digite .draw.', en: 'Go where the grenade should land and type .draw.' },
      { pt: 'Vá até de onde você quer jogar, com a granada na mão, e digite .find.', en: 'Go to where you want to throw from, grenade in hand, and type .find.' },
      { pt: 'Use .findgo N para ir ao resultado com a mira pronta.', en: 'Use .findgo N to go to a result with the aim ready.' },
    ],
  },
  {
    titulo: { pt: 'Ver a granada do ponto de vista do inimigo', en: 'See the grenade from the enemy\u2019s view' },
    passos: [
      { pt: 'Ponha um bot com .bot e jogue a granada.', en: 'Place a bot with .bot and throw the grenade.' },
      { pt: '.replay: o bot refaz o seu arremesso enquanto você assiste de onde quiser.', en: '.replay: the bot redoes your throw while you watch from anywhere.' },
      { pt: '.botstakedamage liga o dano para testar HE e molotov.', en: '.botstakedamage turns on damage to test HE and molotov.' },
    ],
  },
];
