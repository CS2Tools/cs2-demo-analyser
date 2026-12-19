import { describe, expect, it } from 'vitest';
import {
  ErroInstalacao,
  MARCADOR,
  URL_STEAMCMD,
  instalarServidor,
  lerMarcador,
  sha256,
  type DependenciasInstalacao,
  type Progresso,
  type SituacaoDaPasta,
} from '../src/index.js';

const PASTA = 'D:\\Treino';
const ZIP = new TextEncoder().encode('zip-dos-plugins');
const GAMEINFO = 'GameInfo\n{\n\tFileSystem\n\t{\n\t\tSearchPaths\n\t\t{\n\t\t\tGame_LowViolence\tcsgo_lv\n\t\t\tGame\tcsgo\n\t\t}\n\t}\n}\n';

function montar(opcoes: {
  situacao?: Partial<SituacaoDaPasta>;
  assinatura?: boolean;
  saidas?: string[];
  pluginBytes?: Uint8Array | null;
  semPlugins?: boolean;
} = {}) {
  const arquivos = new Map<string, string>();
  const existentes = new Set<string>();
  const log: string[] = [];
  const saidas = [...(opcoes.saidas ?? ["Update state (0x61) downloading, progress: 50.00 (1 / 2)\nSuccess! App '730' fully installed."])];
  arquivos.set(`${PASTA}\\servidor\\game\\csgo\\gameinfo.gi`, GAMEINFO);
  arquivos.set(`${PASTA}\\servidor\\game\\csgo\\addons\\counterstrikesharp\\configs\\core.example.json`, '{"PluginHotReloadEnabled": true}');

  const deps: DependenciasInstalacao = {
    medirPasta: async () => ({ existe: false, vazia: true, temMarcador: false, livre: 200 * 1024 ** 3, ...opcoes.situacao }),
    criarPasta: async (p) => void log.push(`mkdir ${p}`),
    existe: (p) => existentes.has(p),
    baixar: async (url, destino) => {
      log.push(`baixar ${url}`);
      existentes.add(destino);
    },
    extrairZip: async (zip, destino) => {
      log.push(`extrair ${zip.split('\\').pop()} -> ${destino}`);
      if (zip.endsWith('steamcmd.zip')) existentes.add(`${PASTA}\\steamcmd\\steamcmd.exe`);
    },
    assinaturaValida: async () => opcoes.assinatura ?? true,
    rodarSteamcmd: (exe, args, aoLinha) => {
      log.push(`steamcmd ${args.join(' ')}`);
      const linha = saidas.shift() ?? '';
      return {
        fim: (async () => {
          for (const l of linha.split('\n')) aoLinha(l);
          if (/Success!/.test(linha)) existentes.add(`${PASTA}\\servidor\\game\\bin\\win64\\cs2.exe`);
          return 0;
        })(),
        cancelar: () => log.push('cancelar'),
      };
    },
    lerTexto: async (p) => arquivos.get(p) ?? null,
    escreverTexto: async (p, t) => void arquivos.set(p, t),
    lerBytes: () => (opcoes.pluginBytes === undefined ? ZIP : opcoes.pluginBytes),
    plugins: opcoes.semPlugins ? null : { pasta: 'R:\\plugins', manifesto: { versao: '1', itens: [{ arquivo: 'plugins.zip', sha256: sha256(ZIP) }] } },
    versaoApp: '1.3.0',
    idioma: 'en',
    agora: () => new Date('2026-12-19T12:00:00Z'),
  };
  const progresso: Progresso[] = [];
  const naoCancelado = { cancelado: false, aoCancelar: () => {} };
  return { deps, arquivos, log, progresso, naoCancelado };
}

async function erroDe(p: Promise<unknown>): Promise<ErroInstalacao> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ErroInstalacao) return e;
    throw e;
  }
  throw new Error('esperava erro');
}

describe('instalacao do servidor (ADR 0014, secao 1)', () => {
  it('instala na ordem: pasta, SteamCMD da Valve, servidor anonimo, plugins e configuracao', async () => {
    const t = montar();
    await instalarServidor(PASTA, t.deps, (p) => t.progresso.push(p), t.naoCancelado);
    expect(t.log).toEqual([
      `mkdir ${PASTA}`,
      `mkdir ${PASTA}\\steamcmd`,
      `baixar ${URL_STEAMCMD}`,
      `extrair steamcmd.zip -> ${PASTA}\\steamcmd`,
      `steamcmd +force_install_dir ${PASTA}\\servidor +login anonymous +app_update 730 validate +quit`,
      `extrair plugins.zip -> ${PASTA}\\servidor\\game\\csgo`,
    ]);
    expect(t.arquivos.get(`${PASTA}\\servidor\\game\\csgo\\gameinfo.gi`)).toContain('Game\tcsgo/addons/metamod');
    expect(t.arquivos.get(`${PASTA}\\servidor\\game\\csgo\\addons\\counterstrikesharp\\configs\\core.json`)).toContain('"en"');
    expect(t.arquivos.get(`${PASTA}\\servidor\\game\\csgo\\cfg\\server.cfg`)).toContain('sv_lan 1');
    expect(lerMarcador(t.arquivos.get(`${PASTA}\\${MARCADOR}`) ?? null)).toEqual({ estado: 'pronto', versao: '1.3.0' });
    expect(t.progresso.map((p) => p.fase)).toEqual(['preparando', 'baixando', 'aplicando', 'concluido']);
  });

  it('recusa a pasta antes de baixar qualquer coisa', async () => {
    const t = montar();
    const e = await erroDe(instalarServidor('C:\\Program Files (x86)\\Steam\\x', t.deps, () => {}, t.naoCancelado));
    expect(e.codigo).toBe('pasta-recusada');
    expect(e.motivo).toBe('pasta-proibida');
    expect(t.log).toEqual([]);
  });

  it('sem espaco: recusa', async () => {
    const t = montar({ situacao: { livre: 10 * 1024 ** 3 } });
    expect((await erroDe(instalarServidor(PASTA, t.deps, () => {}, t.naoCancelado))).motivo).toBe('sem-espaco');
  });

  it('plugins ausentes ou mexidos: para antes do download de 60 GB', async () => {
    const a = montar({ semPlugins: true });
    expect((await erroDe(instalarServidor(PASTA, a.deps, () => {}, a.naoCancelado))).codigo).toBe('plugins-ausentes');
    const b = montar({ pluginBytes: new TextEncoder().encode('outro') });
    expect((await erroDe(instalarServidor(PASTA, b.deps, () => {}, b.naoCancelado))).codigo).toBe('plugins-alterados');
    expect([...a.log, ...b.log]).toEqual([]);
  });

  it('SteamCMD sem a assinatura da Valve nunca roda', async () => {
    const t = montar({ assinatura: false });
    expect((await erroDe(instalarServidor(PASTA, t.deps, () => {}, t.naoCancelado))).codigo).toBe('assinatura-invalida');
    expect(t.log.some((l) => l.startsWith('steamcmd'))).toBe(false);
  });

  it('o SteamCMD se atualiza na primeira vez: tenta de novo uma vez', async () => {
    const t = montar({ saidas: ['Update complete, launching Steamcmd...', "Success! App '730' fully installed."] });
    await instalarServidor(PASTA, t.deps, () => {}, t.naoCancelado);
    expect(t.log.filter((l) => l.startsWith('steamcmd'))).toHaveLength(2);
  });

  it('falha do SteamCMD: erro claro e marcador continua "instalando"', async () => {
    const t = montar({ saidas: ['Error! App state is 0x202', 'Error! App state is 0x202'] });
    expect((await erroDe(instalarServidor(PASTA, t.deps, () => {}, t.naoCancelado))).codigo).toBe('steamcmd-falhou');
    expect(lerMarcador(t.arquivos.get(`${PASTA}\\${MARCADOR}`) ?? null)?.estado).toBe('instalando');
  });

  it('atualizar uma pasta nossa ja instalada e permitido', async () => {
    const t = montar({ situacao: { existe: true, vazia: false, temMarcador: true, livre: 1 } });
    await instalarServidor(PASTA, t.deps, () => {}, t.naoCancelado);
    expect(lerMarcador(t.arquivos.get(`${PASTA}\\${MARCADOR}`) ?? null)?.estado).toBe('pronto');
  });

  it('progresso do log (a cada 2 s) e da saida (em blocos) juntos: so avanca, sem repetir', async () => {
    const t = montar({ saidas: [
      "Update state (0x61) downloading, progress: 10.00 (10 / 100)\nUpdate state (0x61) downloading, progress: 30.00 (30 / 100)\nSuccess! App '730' fully installed.",
    ] });
    t.deps.vigiarLog = (arquivo, aoLinha) => {
      expect(arquivo).toBe(`${PASTA}\\steamcmd\\logs\\console_log.txt`);
      for (const pct of [10, 20, 30]) aoLinha(`[2026-12-19 12:32:53]  Update state (0x61) downloading, progress: ${pct}.00 (${pct} / 100)`);
      return () => {};
    };
    await instalarServidor(PASTA, t.deps, (p) => t.progresso.push(p), t.naoCancelado);
    expect(t.progresso.filter((p) => p.fase === 'baixando').map((p) => p.pct)).toEqual([10, 20, 30]);
  });

  it('cancelar interrompe o SteamCMD', async () => {
    const t = montar();
    let cancelar = () => {};
    const c = {
      cancelado: false,
      aoCancelar(fn: () => void) {
        cancelar = () => {
          this.cancelado = true;
          fn();
        };
      },
    };
    t.deps.rodarSteamcmd = (_exe, _args, _aoLinha) => ({
      fim: new Promise<number>((resolve) => setTimeout(() => resolve(1), 5)),
      cancelar: () => t.log.push('cancelar'),
    });
    const p = instalarServidor(PASTA, t.deps, () => {}, c);
    setTimeout(() => cancelar(), 1);
    expect((await erroDe(p)).codigo).toBe('cancelado');
    expect(t.log).toContain('cancelar');
  });
});
