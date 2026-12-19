// Implementacao real das DependenciasInstalacao (disco, download, zip, assinatura, SteamCMD).
// Fica neste pacote, e portanto so no bundle practice-server.js, que so o processo do instalador carrega.
import { spawn } from 'node:child_process';
import { closeSync, createWriteStream, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { mkdir, readFile, rename, rm, statfs, writeFile } from 'node:fs/promises';
import { get } from 'node:https';
import { dirname, win32 } from 'node:path';
import { unzipSync } from 'fflate';
import { MARCADOR, type SituacaoDaPasta } from './caminhos.js';
import type { IdiomaServidor } from './configuracao.js';
import { assinaturaDaValve, comandoAssinatura, urlPermitida } from './instalador.js';
import type { DependenciasInstalacao, ManifestoPlugins, ProcessoSteamcmd } from './instalacao.js';

const MAX_REDIRECIONAMENTOS = 5;
const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024; // o steamcmd.zip tem uns 4 MB

/** Baixa so de enderecos da lista, seguindo redirecionamentos que tambem estejam nela. */
export function baixarPermitido(url: string, destino: string, saltos = 0): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!urlPermitida(url)) return reject(new Error(`endereco fora da lista: ${url}`));
    const req = get(url, { timeout: 30_000 }, (res) => {
      const { statusCode = 0, headers } = res;
      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        res.resume();
        if (saltos >= MAX_REDIRECIONAMENTOS) return reject(new Error('redirecionamentos demais'));
        const proximo = new URL(headers.location, url).toString();
        return void baixarPermitido(proximo, destino, saltos + 1).then(resolve, reject);
      }
      if (statusCode !== 200) {
        res.resume();
        return reject(new Error(`download falhou: HTTP ${statusCode}`));
      }
      const tmp = `${destino}.parcial`;
      const out = createWriteStream(tmp);
      let total = 0;
      res.on('data', (c: Buffer) => {
        total += c.length;
        if (total > MAX_DOWNLOAD_BYTES) req.destroy(new Error('arquivo grande demais'));
      });
      res.pipe(out);
      out.on('finish', () => void rename(tmp, destino).then(resolve, reject));
      out.on('error', reject);
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('tempo esgotado')));
    req.on('error', reject);
  });
}

/** Extrai um zip sem deixar nenhum arquivo escapar da pasta de destino. */
export async function extrairZipSeguro(zip: string, destino: string): Promise<void> {
  const raiz = win32.resolve(destino);
  const arquivos = unzipSync(new Uint8Array(await readFile(zip)));
  for (const [nome, dados] of Object.entries(arquivos)) {
    if (nome.endsWith('/')) continue;
    const alvo = win32.resolve(raiz, nome);
    if (!alvo.startsWith(raiz + '\\')) throw new Error(`zip com caminho invalido: ${nome}`);
    await mkdir(dirname(alvo), { recursive: true });
    await writeFile(alvo, dados);
  }
}

async function medirPasta(pasta: string): Promise<SituacaoDaPasta> {
  let existe = false;
  let vazia = true;
  try {
    vazia = readdirSync(pasta).length === 0;
    existe = true;
  } catch {
    /* nao existe */
  }
  let livre: number | null = null;
  try {
    // mede no disco da pasta (ou da raiz do disco, se a pasta ainda nao existe)
    const s = await statfs(existe ? pasta : win32.parse(pasta).root);
    livre = Number(s.bavail) * Number(s.bsize);
  } catch {
    livre = null;
  }
  return { existe, vazia, temMarcador: existe && existsSync(win32.join(pasta, MARCADOR)), livre };
}

function assinaturaValida(exe: string): Promise<boolean> {
  return new Promise((resolve) => {
    const ps = spawn('powershell.exe', comandoAssinatura(exe), { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let saida = '';
    ps.stdout.on('data', (c: Buffer) => (saida += c.toString('utf8')));
    ps.on('error', () => resolve(false));
    ps.on('close', () => resolve(assinaturaDaValve(saida.trim())));
  });
}

function rodarSteamcmd(exe: string, args: string[], aoLinha: (linha: string) => void): ProcessoSteamcmd {
  const filho = spawn(exe, args, { cwd: dirname(exe), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let resto = '';
  const ler = (c: Buffer) => {
    const linhas = (resto + c.toString('utf8')).split(/\r?\n/);
    resto = linhas.pop() ?? '';
    for (const l of linhas) aoLinha(l);
  };
  filho.stdout.on('data', ler);
  filho.stderr.on('data', ler);
  const fim = new Promise<number>((resolve) => {
    filho.on('error', () => resolve(-1));
    filho.on('close', (codigo) => {
      if (resto) aoLinha(resto);
      resolve(codigo ?? -1);
    });
  });
  // so o processo que este instalador criou
  return { fim, cancelar: () => void filho.kill() };
}

/**
 * Segue as linhas novas de um arquivo de log (como tail -f), checando a cada intervalo. Comeca do fim
 * atual: linhas de execucoes anteriores nao contam. Se o arquivo encolher (recriado), volta ao inicio.
 */
export function vigiarLog(arquivo: string, aoLinha: (linha: string) => void, intervaloMs = 1000): () => void {
  const tamanho = () => {
    try {
      return statSync(arquivo).size;
    } catch {
      return 0;
    }
  };
  let pos = tamanho();
  let resto = '';
  const ler = () => {
    const fim = tamanho();
    if (fim < pos) {
      pos = 0;
      resto = '';
    }
    if (fim === pos) return;
    let fd: number | null = null;
    try {
      fd = openSync(arquivo, 'r');
      const buf = Buffer.alloc(Math.min(fim - pos, 1024 * 1024));
      const n = readSync(fd, buf, 0, buf.length, pos);
      pos += n;
      const linhas = (resto + buf.subarray(0, n).toString('utf8')).split(/\r?\n/);
      resto = linhas.pop() ?? '';
      for (const l of linhas) aoLinha(l);
    } catch {
      /* o SteamCMD pode estar escrevendo; tenta de novo no proximo ciclo */
    } finally {
      if (fd !== null) closeSync(fd);
    }
  };
  const id = setInterval(ler, intervaloMs);
  return () => {
    clearInterval(id);
    ler();
  };
}

export function lerManifestoPlugins(pasta: string): { pasta: string; manifesto: ManifestoPlugins } | null {
  try {
    const manifesto = JSON.parse(readFileSync(win32.join(pasta, 'manifesto.json'), 'utf8')) as ManifestoPlugins;
    if (!Array.isArray(manifesto.itens) || manifesto.itens.length === 0) return null;
    return { pasta, manifesto };
  } catch {
    return null;
  }
}

export function dependenciasDoNode(opcoes: { pastaPlugins: string; versaoApp: string; idioma: IdiomaServidor }): DependenciasInstalacao {
  return {
    medirPasta,
    criarPasta: async (p) => void (await mkdir(p, { recursive: true })),
    existe: (p) => existsSync(p),
    baixar: baixarPermitido,
    extrairZip: extrairZipSeguro,
    assinaturaValida,
    rodarSteamcmd,
    vigiarLog: (arquivo, aoLinha) => vigiarLog(arquivo, aoLinha),
    lerTexto: async (p) => {
      try {
        return await readFile(p, 'utf8');
      } catch {
        return null;
      }
    },
    escreverTexto: async (p, t) => {
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, t, 'utf8');
    },
    lerBytes: (p) => {
      try {
        return new Uint8Array(readFileSync(p));
      } catch {
        return null;
      }
    },
    plugins: lerManifestoPlugins(opcoes.pastaPlugins),
    versaoApp: opcoes.versaoApp,
    idioma: opcoes.idioma,
    agora: () => new Date(),
  };
}

/** Remove o servidor: so uma pasta com o marcador deste app. */
export async function removerServidor(pasta: string): Promise<boolean> {
  if (!existsSync(win32.join(pasta, MARCADOR))) return false;
  await rm(pasta, { recursive: true, force: true });
  return true;
}
