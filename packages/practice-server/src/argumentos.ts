// Argumentos de inicializacao do servidor: fixos e travados (ADR 0014, secao 3).
// So loopback, sv_lan 1, sem RCON, sem nenhum parametro vindo de fora alem do mapa validado.

export const IP_LOOPBACK = '127.0.0.1';
export const PORTA = 27015;
export const MAPA_VALIDO = /^[a-z0-9_]{2,40}$/;

/** Mapas oferecidos no painel (o servidor completo da Valve tem todos eles). */
export const MAPAS = [
  'de_mirage',
  'de_inferno',
  'de_dust2',
  'de_nuke',
  'de_ancient',
  'de_anubis',
  'de_train',
  'de_overpass',
  'de_vertigo',
  'de_cache',
] as const;

export function montarArgumentos(mapa: string): string[] {
  if (!MAPA_VALIDO.test(mapa)) throw new Error(`mapa invalido: ${JSON.stringify(mapa)}`);
  return [
    '-dedicated',
    '-condebug',
    '-ip', IP_LOOPBACK,
    '-port', String(PORTA),
    '+sv_lan', '1',
    '+game_type', '0',
    '+game_mode', '1',
    '+map', mapa,
  ];
}

/** O texto que o app copia para o usuario colar no console do jogo (nunca e enviado ao jogo pelo app). */
export const COMANDO_CONECTAR = `connect ${IP_LOOPBACK}`;
