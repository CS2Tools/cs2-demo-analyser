// Passo a passo da instalacao/atualizacao do servidor (ADR 0014, secao 1).
// Tudo que toca disco, rede ou processos vem por DependenciasInstalacao: aqui so a ordem e as regras.
import { win32 } from 'node:path';
import { caminhoExecutavel, MARCADOR, pastaCsgo, validarPasta, type MotivoRecusa, type SituacaoDaPasta } from './caminhos.js';
import {
  ajustarCoreJson,
  ajustarMatchZy,
  aplicarMetamodNoGameinfo,
  conteudoDoMarcador,
  pracOverrideCfg,
  serverCfg,
  type IdiomaServidor,
} from './configuracao.js';
import {
  URL_STEAMCMD,
  argumentosSteamcmd,
  executavelSteamcmd,
  lerProgressoSteamcmd,
  logDoSteamcmd,
  pastaSteamcmd,
  pluginsAlterados,
  steamcmdConcluiu,
  urlPermitida,
  type Progresso,
  type PluginEmbutido,
} from './instalador.js';

/** Plugins que vao junto com o app: zips extraidos em game/csgo, com SHA-256 fixado no build. */
export interface ManifestoPlugins {
  versao: string;
  itens: PluginEmbutido[];
}

export interface ProcessoSteamcmd {
  fim: Promise<number>;
  cancelar(): void;
}

export interface DependenciasInstalacao {
  medirPasta(pasta: string): Promise<SituacaoDaPasta>;
  criarPasta(pasta: string): Promise<void>;
  existe(caminho: string): boolean;
  /** baixa um arquivo; a implementacao tambem recusa enderecos fora da lista */
  baixar(url: string, destino: string): Promise<void>;
  extrairZip(zip: string, destino: string): Promise<void>;
  /** confere a assinatura digital (Valve) de um executavel */
  assinaturaValida(exe: string): Promise<boolean>;
  rodarSteamcmd(exe: string, args: string[], aoLinha: (linha: string) => void): ProcessoSteamcmd;
  /** segue as linhas NOVAS de um arquivo de log; devolve a funcao que para de seguir */
  vigiarLog?(arquivo: string, aoLinha: (linha: string) => void): () => void;
  lerTexto(caminho: string): Promise<string | null>;
  escreverTexto(caminho: string, texto: string): Promise<void>;
  lerBytes(caminho: string): Uint8Array | null;
  /** pasta dos plugins embutidos no app e o manifesto; null se este build nao os tem */
  plugins: { pasta: string; manifesto: ManifestoPlugins } | null;
  versaoApp: string;
  idioma: IdiomaServidor;
  agora(): Date;
}

export type CodigoErroInstalacao =
  | 'pasta-recusada'
  | 'download-recusado'
  | 'assinatura-invalida'
  | 'steamcmd-falhou'
  | 'plugins-ausentes'
  | 'plugins-alterados'
  | 'formato-do-servidor'
  | 'cancelado';

export class ErroInstalacao extends Error {
  constructor(
    readonly codigo: CodigoErroInstalacao,
    readonly detalhe?: string,
    readonly motivo?: MotivoRecusa,
  ) {
    super(`${codigo}${detalhe ? `: ${detalhe}` : ''}`);
  }
}

export interface Cancelamento {
  readonly cancelado: boolean;
  aoCancelar(fn: () => void): void;
}

export async function instalarServidor(
  pasta: string,
  deps: DependenciasInstalacao,
  aoProgresso: (p: Progresso) => void,
  cancelamento: Cancelamento,
): Promise<void> {
  const conferir = () => {
    if (cancelamento.cancelado) throw new ErroInstalacao('cancelado');
  };
  aoProgresso({ fase: 'preparando', pct: 0, baixado: null, total: null });

  // 1) pasta
  const situacao = await deps.medirPasta(pasta);
  const v = validarPasta(pasta, situacao, true);
  if (!v.ok) throw new ErroInstalacao('pasta-recusada', v.detalhe, v.motivo);
  if (!deps.plugins) throw new ErroInstalacao('plugins-ausentes');
  const alterados = pluginsAlterados(deps.plugins.manifesto.itens, (f) => deps.lerBytes(win32.join(deps.plugins!.pasta, f)));
  if (alterados.length > 0) throw new ErroInstalacao('plugins-alterados', alterados.join(', '));
  await deps.criarPasta(pasta);
  await deps.escreverTexto(win32.join(pasta, MARCADOR), conteudoDoMarcador(deps.versaoApp, deps.agora(), 'instalando'));
  conferir();

  // 2) SteamCMD oficial, conferido pela assinatura da Valve
  const exeSteamcmd = executavelSteamcmd(pasta);
  if (!deps.existe(exeSteamcmd)) {
    if (!urlPermitida(URL_STEAMCMD)) throw new ErroInstalacao('download-recusado', URL_STEAMCMD);
    await deps.criarPasta(pastaSteamcmd(pasta));
    const zip = win32.join(pastaSteamcmd(pasta), 'steamcmd.zip');
    await deps.baixar(URL_STEAMCMD, zip);
    await deps.extrairZip(zip, pastaSteamcmd(pasta));
  }
  if (!(await deps.assinaturaValida(exeSteamcmd))) throw new ErroInstalacao('assinatura-invalida');
  conferir();

  // 3) servidor da Valve (login anonimo). Na primeira vez o SteamCMD se atualiza e pode sair sem instalar:
  //    tenta mais uma vez antes de desistir.
  // O progresso vem de duas fontes (saida padrao, em blocos, e o log, a cada ~2 s): so repassa o que avanca.
  let ultimo: Progresso | null = null;
  const progresso = (linha: string) => {
    const p = lerProgressoSteamcmd(linha);
    if (!p) return;
    if (ultimo && ultimo.fase === p.fase && p.pct <= ultimo.pct) return;
    ultimo = p;
    aoProgresso(p);
  };
  let concluiu = false;
  for (let tentativa = 0; tentativa < 2 && !concluiu; tentativa++) {
    let saida = '';
    const pararLog = deps.vigiarLog?.(logDoSteamcmd(pasta), progresso);
    const proc = deps.rodarSteamcmd(exeSteamcmd, argumentosSteamcmd(pasta), (linha) => {
      saida = (saida + linha + '\n').slice(-20_000);
      progresso(linha);
    });
    cancelamento.aoCancelar(() => proc.cancelar());
    try {
      await proc.fim;
    } finally {
      pararLog?.();
    }
    conferir();
    concluiu = steamcmdConcluiu(saida);
  }
  if (!concluiu || !deps.existe(caminhoExecutavel(pasta))) throw new ErroInstalacao('steamcmd-falhou');

  // 4) plugins embutidos e configuracao travada (reaplicados a cada atualizacao)
  aoProgresso({ fase: 'aplicando', pct: 100, baixado: null, total: null });
  await aplicarPluginsEConfiguracao(pasta, deps);

  await deps.escreverTexto(win32.join(pasta, MARCADOR), conteudoDoMarcador(deps.versaoApp, deps.agora(), 'pronto'));
  aoProgresso({ fase: 'concluido', pct: 100, baixado: null, total: null });
}

export async function aplicarPluginsEConfiguracao(pasta: string, deps: DependenciasInstalacao): Promise<void> {
  const csgo = pastaCsgo(pasta);
  for (const item of deps.plugins!.manifesto.itens) {
    await deps.extrairZip(win32.join(deps.plugins!.pasta, item.arquivo), csgo);
  }

  const gameinfo = win32.join(csgo, 'gameinfo.gi');
  const textoGameinfo = await deps.lerTexto(gameinfo);
  if (textoGameinfo === null) throw new ErroInstalacao('formato-do-servidor', 'gameinfo');
  try {
    await deps.escreverTexto(gameinfo, aplicarMetamodNoGameinfo(textoGameinfo));
  } catch {
    throw new ErroInstalacao('formato-do-servidor', 'gameinfo');
  }

  const configs = win32.join(csgo, 'addons', 'counterstrikesharp', 'configs');
  const core =
    (await deps.lerTexto(win32.join(configs, 'core.json'))) ??
    (await deps.lerTexto(win32.join(configs, 'core.example.json')));
  if (core === null) throw new ErroInstalacao('formato-do-servidor', 'core.json');
  await deps.escreverTexto(win32.join(configs, 'core.json'), ajustarCoreJson(core, deps.idioma));

  const matchzy = win32.join(csgo, 'cfg', 'MatchZy', 'config.cfg');
  await deps.escreverTexto(matchzy, ajustarMatchZy((await deps.lerTexto(matchzy)) ?? ''));
  await deps.escreverTexto(win32.join(csgo, 'cfg', 'MatchZy', 'prac_override.cfg'), pracOverrideCfg());
  await deps.escreverTexto(win32.join(csgo, 'cfg', 'server.cfg'), serverCfg());
}
