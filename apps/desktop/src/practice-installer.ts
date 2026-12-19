// Processo do instalador do Servidor de Utilitarias (ADR 0014, secao 1).
// E este mesmo executavel aberto com --practice-installer: outra janela, outro processo, sem banco.
// Toda a parte de rede/disco/SteamCMD vem do bundle practice-server.js, carregado so aqui.
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { join } from 'node:path';
import type * as Servidor from '@cs2/practice-server';

type Lib = typeof Servidor;

/** Linha que o processo do app le na saida do instalador para guardar a pasta. */
export const PREFIXO_RESULTADO = 'SERVIDOR_INSTALADO ';

export interface OpcoesInstalador {
  distDir: string;
  pastaPlugins: string;
  preload: string;
  icone: string;
}

export interface InfoInstalador {
  idioma: 'pt-BR' | 'en';
  pastaAtual: string | null;
  pastaSugerida: string;
  espacoMinimoBytes: number;
  pluginsOk: boolean;
}

export type ResultadoVerificacao =
  | { ok: true; livre: number | null; atualizacao: boolean }
  | { ok: false; motivo: string; detalhe?: string; livre: number | null };

export type ResultadoInstalacao = { ok: true } | { ok: false; codigo: string; motivo?: string; detalhe?: string };

function argumento(nome: string): string | null {
  const prefixo = `--${nome}=`;
  const a = process.argv.find((x) => x.startsWith(prefixo));
  return a ? a.slice(prefixo.length) : null;
}

export async function iniciarInstalador(opcoes: OpcoesInstalador): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const lib = require(join(opcoes.distDir, 'practice-server.js')) as Lib;
  const idioma = lib.idiomaDoServidor(argumento('idioma') ?? 'pt-BR');
  const pastaAtual = argumento('pasta');
  const deps = lib.dependenciasDoNode({ pastaPlugins: opcoes.pastaPlugins, versaoApp: app.getVersion(), idioma });

  let instalando = false;
  let cancelado = false;
  let aoCancelar: (() => void) | null = null;
  let concluida: string | null = null;

  const janela = new BrowserWindow({
    width: 820,
    height: 720,
    resizable: false,
    backgroundColor: '#0a0a0a',
    icon: opcoes.icone,
    title: idioma === 'en' ? 'Utility Server - installer' : 'Servidor de Utilitárias - instalador',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: opcoes.preload, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  janela.once('ready-to-show', () => janela.show());
  // mantem o titulo do instalador (a pagina web tem o <title> do analisador)
  janela.on('page-title-updated', (e) => e.preventDefault());
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  janela.webContents.on('will-navigate', (e) => e.preventDefault());

  const cancelar = () => {
    cancelado = true;
    aoCancelar?.();
  };

  janela.on('close', (e) => {
    if (!instalando) return;
    e.preventDefault();
    const r = dialog.showMessageBoxSync(janela, {
      type: 'warning',
      buttons: idioma === 'en' ? ['Keep installing', 'Cancel and close'] : ['Continuar instalando', 'Cancelar e fechar'],
      defaultId: 0,
      cancelId: 0,
      message: idioma === 'en' ? 'The download is still running.' : 'O download ainda está em andamento.',
      detail:
        idioma === 'en'
          ? 'If you close now, the next install continues from where it stopped.'
          : 'Se fechar agora, a próxima instalação continua de onde parou.',
    });
    if (r === 1) {
      cancelar();
      instalando = false;
      janela.destroy();
    }
  });
  janela.on('closed', () => {
    if (concluida) process.stdout.write(`${PREFIXO_RESULTADO}${JSON.stringify({ pasta: concluida })}\n`);
    app.quit();
  });

  ipcMain.handle('instalador:info', (): InfoInstalador => ({
    idioma,
    pastaAtual,
    pastaSugerida: pastaAtual ?? lib.PASTA_SUGERIDA,
    espacoMinimoBytes: lib.ESPACO_MINIMO_BYTES,
    pluginsOk: deps.plugins !== null,
  }));

  ipcMain.handle('instalador:escolher', async () => {
    const r = await dialog.showOpenDialog(janela, {
      title: idioma === 'en' ? 'Folder for the server' : 'Pasta do servidor',
      properties: ['openDirectory', 'createDirectory'],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });

  ipcMain.handle('instalador:verificar', async (_e, pasta: unknown): Promise<ResultadoVerificacao> => {
    if (typeof pasta !== 'string' || pasta.length > 260) return { ok: false, motivo: 'nao-absoluto', livre: null };
    const situacao = await deps.medirPasta(pasta);
    const r = lib.validarPasta(pasta, situacao, true);
    return r.ok
      ? { ok: true, livre: situacao.livre, atualizacao: situacao.temMarcador }
      : { ok: false, motivo: r.motivo, ...(r.detalhe ? { detalhe: r.detalhe } : {}), livre: situacao.livre };
  });

  ipcMain.handle('instalador:instalar', async (_e, pasta: unknown): Promise<ResultadoInstalacao> => {
    if (instalando) return { ok: false, codigo: 'ocupado' };
    if (typeof pasta !== 'string' || pasta.length > 260) return { ok: false, codigo: 'pasta-recusada', motivo: 'nao-absoluto' };
    instalando = true;
    cancelado = false;
    try {
      await lib.instalarServidor(
        pasta,
        deps,
        (p) => {
          if (!janela.isDestroyed()) janela.webContents.send('channel:instalador', p);
        },
        {
          get cancelado() {
            return cancelado;
          },
          aoCancelar: (fn) => {
            aoCancelar = fn;
          },
        },
      );
      concluida = pasta;
      return { ok: true };
    } catch (e) {
      if (e instanceof lib.ErroInstalacao) {
        return {
          ok: false,
          codigo: e.codigo,
          ...(e.motivo ? { motivo: e.motivo } : {}),
          ...(e.detalhe ? { detalhe: e.detalhe } : {}),
        };
      }
      return { ok: false, codigo: 'inesperado', detalhe: e instanceof Error ? e.message : String(e) };
    } finally {
      instalando = false;
      aoCancelar = null;
    }
  });

  ipcMain.handle('instalador:cancelar', () => cancelar());
  ipcMain.handle('instalador:fechar', () => janela.close());

  await janela.loadURL('app://cs2/index.html#instalador');
}
