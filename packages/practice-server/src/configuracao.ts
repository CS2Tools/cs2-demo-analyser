// Configuracao travada do servidor (ADR 0014, secao 3). Funcoes puras: recebem o texto atual e
// devolvem o novo; quem le e grava os arquivos (sempre dentro da pasta do servidor) e o instalador.

export type IdiomaServidor = 'pt-BR' | 'en';

export function idiomaDoServidor(locale: string): IdiomaServidor {
  return locale.toLowerCase().startsWith('pt') ? 'pt-BR' : 'en';
}

const LINHA_METAMOD = 'csgo/addons/metamod';

/**
 * Faz o gameinfo.gi DO SERVIDOR carregar o Metamod, logo depois da linha Game_LowViolence.
 * Atualizacoes do servidor desfazem isso; o instalador reaplica a cada atualizacao.
 */
export function aplicarMetamodNoGameinfo(texto: string): string {
  if (texto.includes(LINHA_METAMOD)) return texto;
  const re = /^([ \t]*)(Game_LowViolence[ \t]+csgo_lv[^\r\n]*)(\r?\n)/m;
  const m = re.exec(texto);
  if (!m) throw new Error('linha Game_LowViolence nao encontrada no gameinfo.gi do servidor');
  const [, recuo, linha, quebra] = m;
  return texto.replace(re, `${recuo}${linha}${quebra}${recuo}Game\t${LINHA_METAMOD}${quebra}`);
}

/** CounterStrikeSharp: nada de internet, nada de recarga a quente, idioma do app. */
export function ajustarCoreJson(texto: string, idioma: IdiomaServidor): string {
  const json = JSON.parse(texto) as Record<string, unknown>;
  json.AutoUpdateEnabled = false;
  json.FollowCS2ServerGuidelines = true;
  json.PluginHotReloadEnabled = false; // recarregar com o servidor ligado deixava copias antigas do plugin ativas
  json.ServerLanguage = idioma;
  return `${JSON.stringify(json, null, 2)}\n`;
}

/** MatchZy: comeca no modo treino e o unico jogador (local) e admin. */
export function ajustarMatchZy(texto: string): string {
  let t = texto;
  t = trocarOuAcrescentar(t, 'matchzy_autostart_mode', '2');
  t = trocarOuAcrescentar(t, 'matchzy_everyone_is_admin', 'true');
  return t;
}

function trocarOuAcrescentar(texto: string, cvar: string, valor: string): string {
  const re = new RegExp(`^${cvar}[ \\t]+\\S+`, 'm');
  if (re.test(texto)) return texto.replace(re, `${cvar} ${valor}`);
  const quebra = texto.includes('\r\n') ? '\r\n' : '\n';
  return `${texto}${texto.endsWith(quebra) || texto === '' ? '' : quebra}${cvar} ${valor}${quebra}`;
}

export function serverCfg(): string {
  return [
    '// Servidor de Utilitarias - 100% local (gerado pelo CS2 Demo Analyser; nao edite)',
    'hostname "Servidor de Utilitarias"',
    'sv_lan 1                    // nao se anuncia nem aceita conexoes de fora',
    'sv_password ""',
    'rcon_password ""            // RCON desligado',
    'sv_hibernate_when_empty 0',
    'sv_visiblemaxplayers 1',
    '',
  ].join('\n');
}

export function pracOverrideCfg(): string {
  return [
    '// Ajustes do modo treino (executado depois do prac.cfg do MatchZy)',
    'sv_grenade_trajectory_prac_trailtime 8',
    'sv_showimpacts_time 10',
    '',
  ].join('\n');
}

export type EstadoMarcador = 'instalando' | 'pronto';

/** Conteudo do marcador da pasta: identifica um servidor instalado por este app e se terminou. */
export function conteudoDoMarcador(versaoDoApp: string, agora: Date, estado: EstadoMarcador): string {
  return `${JSON.stringify({ app: 'cs2-demo-analyser', versao: versaoDoApp, estado, data: agora.toISOString() }, null, 2)}\n`;
}

/** Le o marcador; null se nao for um marcador deste app. */
export function lerMarcador(texto: string | null): { estado: EstadoMarcador; versao: string } | null {
  if (!texto) return null;
  try {
    const j = JSON.parse(texto) as { app?: unknown; estado?: unknown; versao?: unknown };
    if (j.app !== 'cs2-demo-analyser' || (j.estado !== 'instalando' && j.estado !== 'pronto')) return null;
    return { estado: j.estado, versao: String(j.versao ?? '') };
  } catch {
    return null;
  }
}
