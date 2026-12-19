// Caminhos do servidor de utilitarias e a recusa de pastas perigosas (ADR 0014, secao 1 e 2).
// Este e o unico pacote que conhece o executavel do servidor, e so pelo caminho relativo abaixo,
// dentro da pasta que o usuario escolheu. Nunca procura a instalacao do jogo nem da Steam.
import { win32 } from 'node:path';

/**
 * Dentro da pasta escolhida: <pasta>\\servidor (o servidor dedicado) e <pasta>\\steamcmd (o SteamCMD).
 * Lado a lado, nunca um dentro do outro: o SteamCMD ignora +force_install_dir quando o destino contem
 * a pasta dele ("Please set the game install path to something other than the Steam install folder")
 * e instala no lugar padrao.
 */
export const SUBPASTA_SERVIDOR = 'servidor';

export function pastaServidor(pasta: string): string {
  return win32.join(pasta, SUBPASTA_SERVIDOR);
}

/** O unico executavel que este pacote inicia, relativo a pasta do servidor. */
export const EXECUTAVEL_RELATIVO = 'game/bin/win64/cs2.exe';

/** Arquivo que marca uma pasta como "servidor instalado por este app". */
export const MARCADOR = '.servidor-de-utilitarias.json';

/** Espaco livre exigido para instalar (o servidor ocupa ~70 GB). */
export const ESPACO_MINIMO_BYTES = 80 * 1024 ** 3;

export const PASTA_SUGERIDA = 'C:\\CS2-Servidor-Treino';

export function caminhoExecutavel(pasta: string): string {
  return win32.join(pastaServidor(pasta), ...EXECUTAVEL_RELATIVO.split('/'));
}

export function pastaCsgo(pasta: string): string {
  return win32.join(pastaServidor(pasta), 'game', 'csgo');
}

export function pastaCanal(pasta: string): string {
  return win32.join(pastaCsgo(pasta), 'cfg', 'TreinoExtra', 'canal');
}

/** Pacote de mapa do servidor (so para conferir se o mapa existe antes de ligar). */
export function arquivoDoMapa(pasta: string, mapa: string): string {
  return win32.join(pastaCsgo(pasta), 'maps', `${mapa}.vpk`);
}

// Qualquer parte do caminho que lembre a Steam, a Valve, o jogo ou o sistema e recusada.
const PARTES_PROIBIDAS: RegExp[] = [
  /steam/i,
  /valve/i,
  /counter-strike/i,
  /^windows$/i,
  /^program files/i,
  /^programdata$/i,
  /^appdata$/i,
];

export type MotivoRecusa =
  | 'nao-absoluto'
  | 'raiz-do-disco'
  | 'pasta-proibida'
  | 'pasta-nao-vazia'
  | 'sem-espaco';

export interface SituacaoDaPasta {
  /** a pasta existe? (se nao existe, sera criada) */
  existe: boolean;
  /** a pasta esta vazia? */
  vazia: boolean;
  /** ja tem o marcador de um servidor nosso? */
  temMarcador: boolean;
  /** bytes livres no disco; null se nao deu para medir */
  livre: number | null;
}

export type ResultadoPasta = { ok: true } | { ok: false; motivo: MotivoRecusa; detalhe?: string };

/** Decide se a pasta pode receber (ou ja contem) o servidor. Funcao pura: a medicao fica com quem chama. */
export function validarPasta(pasta: string, situacao: SituacaoDaPasta, instalando = true): ResultadoPasta {
  if (!win32.isAbsolute(pasta) || !/^[a-z]:\\/i.test(pasta)) return { ok: false, motivo: 'nao-absoluto' };
  const normal = win32.normalize(pasta).replace(/\\+$/, '');
  const partes = normal.split('\\').slice(1).filter(Boolean);
  if (partes.length === 0) return { ok: false, motivo: 'raiz-do-disco' };
  for (const parte of partes) {
    const re = PARTES_PROIBIDAS.find((r) => r.test(parte));
    if (re) return { ok: false, motivo: 'pasta-proibida', detalhe: parte };
  }
  if (situacao.existe && !situacao.vazia && !situacao.temMarcador) return { ok: false, motivo: 'pasta-nao-vazia' };
  if (instalando && !situacao.temMarcador && situacao.livre !== null && situacao.livre < ESPACO_MINIMO_BYTES) {
    return { ok: false, motivo: 'sem-espaco' };
  }
  return { ok: true };
}
