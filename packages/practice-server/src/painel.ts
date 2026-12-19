// Painel do app (F6.2): as acoes que o app pode pedir ao servidor LIGADO, pelo canal de arquivos.
// As mesmas listas fechadas existem no plugin (Painel.cs); aqui o app recusa antes de escrever o pedido.
import type { Comando } from './canal.js';

/** Comandos do TreinoExtra (os mesmos do chat), executados como o jogador conectado. */
export const ACOES_TREINO = [
  'gun', 'r', 'savepos', 'goto', 'bhop', 'autoclear',
  'dismiss', 'bring', 'bringaim', 'botgun', 'kevlar', 'botstakedamage', 'jump', 'observeme', 'restore',
  'atspawn', 'actspawn', 'rtspawn', 'rctspawn', 'rspawn',
  'creategroup', 'addtogroup', 'removefromgroup', 'loadgroup',
  'mapsave', 'mapgo', 'mapdel', 'mapgrenades',
  'prediction', 'predforca', 'replay', 'xray',
  'draw', 'find', 'findgo', 'findstop',
] as const;

/** Comandos de treino do MatchZy e quantos argumentos numericos (0..99) aceitam. */
export const COMANDOS_MATCHZY: Readonly<Record<string, number>> = {
  bot: 0, crouchbot: 0, boost: 0, crouchboost: 0, nobots: 0,
  clear: 0, fastforward: 0, noflash: 0, god: 0, break: 0,
  throw: 0, rethrow: 0, last: 0, timer: 0, back: 1,
  spawn: 1, ctspawn: 1, tspawn: 1, bestspawn: 0, worstspawn: 0,
  showspawns: 0, hidespawns: 0, dryrun: 0,
};

/** Variaveis do servidor que o painel pode mudar, com a faixa aceita. */
export const AJUSTES: Readonly<Record<string, readonly [number, number]>> = {
  sv_infinite_ammo: [0, 2],
  sv_grenade_trajectory_prac_pipreview: [0, 1],
  sv_grenade_trajectory_prac_trailtime: [0, 20],
  sv_showimpacts: [0, 3],
  sv_showimpacts_time: [0, 30],
  mp_buy_anywhere: [0, 1],
  mp_buytime: [0, 999999],
  mp_roundtime_defuse: [0, 60],
  mp_freezetime: [0, 60],
  host_timescale: [0.1, 1],
  bot_stop: [0, 1],
  bot_crouch: [0, 1],
  mp_respawn_on_death_ct: [0, 1],
  mp_respawn_on_death_t: [0, 1],
};

export type TipoPainel = 'acao' | 'matchzy' | 'ajuste' | 'mapa' | 'chat';

const ARG = /^[\p{L}\p{N}_.-]{1,64}$/u;
const MAPA = /^[a-z0-9_]{2,40}$/;

export class ErroPainel extends Error {}

/** Confere uma acao do painel e devolve o pedido do canal. Lanca ErroPainel se nao for permitida. */
export function pedidoDoPainel(tipo: TipoPainel, nome: string, args: readonly string[]): { comando: Comando; args: string[] } {
  if (args.length > 8) throw new ErroPainel('argumentos demais');
  switch (tipo) {
    case 'acao': {
      if (!(ACOES_TREINO as readonly string[]).includes(nome)) throw new ErroPainel(`acao nao permitida: ${nome}`);
      for (const a of args) if (!ARG.test(a)) throw new ErroPainel(`argumento invalido: ${a}`);
      return { comando: 'acao', args: [nome, ...args] };
    }
    case 'matchzy': {
      const max = COMANDOS_MATCHZY[nome];
      if (max === undefined || !Object.prototype.hasOwnProperty.call(COMANDOS_MATCHZY, nome)) {
        throw new ErroPainel(`comando nao permitido: ${nome}`);
      }
      if (args.length > max || args.some((a) => !/^\d{1,2}$/.test(a))) throw new ErroPainel('argumento invalido');
      return { comando: 'matchzy', args: [nome, ...args] };
    }
    case 'ajuste': {
      const faixa = Object.prototype.hasOwnProperty.call(AJUSTES, nome) ? AJUSTES[nome] : undefined;
      if (!faixa) throw new ErroPainel(`ajuste nao permitido: ${nome}`);
      const v = Number(args[0]);
      if (args.length !== 1 || !/^-?\d+(\.\d+)?$/.test(args[0] ?? '') || v < faixa[0] || v > faixa[1]) {
        throw new ErroPainel(`valor fora da faixa ${faixa[0]}..${faixa[1]}`);
      }
      return { comando: 'ajuste', args: [nome, String(v)] };
    }
    case 'mapa': {
      if (!MAPA.test(nome)) throw new ErroPainel('mapa invalido');
      return { comando: 'mapa', args: [nome] };
    }
    case 'chat': {
      const texto = args.join(' ').replace(/[\r\n]+/g, ' ').trim();
      if (!texto || texto.length > 200) throw new ErroPainel('mensagem vazia ou longa demais');
      return { comando: 'chat', args: [texto] };
    }
  }
}
