// Canal de arquivos entre o app e o plugin do servidor (ADR 0014, secao 4). Sem rede, sem RCON.
//   app    -> pedido_<id>.json   { "comando": "...", "args": ["..."] }
//   plugin -> resposta_<id>.json { "ok": true, "dados": ..., "erro": null }
//   plugin -> estado.json        (atualizado a cada ~2 s)
// O plugin aceita so uma lista fechada de comandos; o app recusa antes de escrever qualquer outro.
import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { win32 } from 'node:path';

export const COMANDOS = [
  'ping',
  'estado',
  'lineups',
  'mapa',
  'chat',
  'simular',
  'resultado_sim',
  'desligar',
] as const;
export type Comando = (typeof COMANDOS)[number];

export const MAX_ARGS = 16;
export const MAX_TAMANHO_ARG = 256;
export const MAX_TAMANHO_PEDIDO = 8 * 1024;

export interface RespostaCanal<T = unknown> {
  ok: boolean;
  dados: T | null;
  erro: string | null;
}

export interface EstadoServidor {
  plugin: string;
  mapa: string;
  jogadores: string[];
  bots: number;
  lineups: number;
  hora: string;
  /** idade do estado.json, em ms */
  idadeMs: number;
}

/** Operacoes de arquivo usadas pelo canal (trocaveis nos testes). */
export interface ArquivosCanal {
  escrever(caminho: string, texto: string): Promise<void>;
  renomear(de: string, para: string): Promise<void>;
  ler(caminho: string): Promise<string | null>;
  apagar(caminho: string): Promise<void>;
  modificadoEm(caminho: string): Promise<number | null>;
}

export const arquivosDoDisco: ArquivosCanal = {
  escrever: (c, t) => writeFile(c, t, 'utf8'),
  renomear: (de, para) => rename(de, para),
  ler: async (c) => {
    try {
      return await readFile(c, 'utf8');
    } catch {
      return null;
    }
  },
  apagar: (c) => rm(c, { force: true }),
  modificadoEm: async (c) => {
    try {
      return (await stat(c)).mtimeMs;
    } catch {
      return null;
    }
  },
};

export class ErroCanal extends Error {}

export class CanalServidor {
  constructor(
    private readonly pasta: string,
    private readonly arquivos: ArquivosCanal = arquivosDoDisco,
    private readonly agora: () => number = Date.now,
    private readonly esperar: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Monta e valida o pedido; lanca ErroCanal se o comando ou os argumentos nao forem aceitos. */
  static montarPedido(comando: string, args: string[]): string {
    if (!(COMANDOS as readonly string[]).includes(comando)) throw new ErroCanal(`comando fora da lista: ${comando}`);
    if (args.length > MAX_ARGS) throw new ErroCanal('argumentos demais');
    for (const a of args) {
      if (typeof a !== 'string' || a.length > MAX_TAMANHO_ARG) throw new ErroCanal('argumento invalido');
    }
    const texto = JSON.stringify({ comando, args });
    if (Buffer.byteLength(texto, 'utf8') > MAX_TAMANHO_PEDIDO) throw new ErroCanal('pedido grande demais');
    return texto;
  }

  /** Envia um pedido e espera a resposta do plugin. */
  async pedir<T = unknown>(comando: Comando, args: string[] = [], timeoutMs = 5000): Promise<RespostaCanal<T>> {
    const texto = CanalServidor.montarPedido(comando, args);
    const id = randomUUID().replaceAll('-', '');
    const pedido = win32.join(this.pasta, `pedido_${id}.json`);
    const resposta = win32.join(this.pasta, `resposta_${id}.json`);
    // escreve com outro nome e renomeia: o plugin nunca le um pedido pela metade
    await this.arquivos.escrever(`${pedido}.tmp`, texto);
    await this.arquivos.renomear(`${pedido}.tmp`, pedido);

    const limite = this.agora() + timeoutMs;
    while (this.agora() < limite) {
      const bruto = await this.arquivos.ler(resposta);
      if (bruto !== null) {
        await this.arquivos.apagar(resposta);
        try {
          return JSON.parse(bruto) as RespostaCanal<T>;
        } catch {
          throw new ErroCanal('resposta ilegivel do servidor');
        }
      }
      await this.esperar(50);
    }
    await this.arquivos.apagar(pedido); // o servidor nao estava ouvindo; nao deixa pedido velho para tras
    throw new ErroCanal(`sem resposta do servidor em ${timeoutMs} ms`);
  }

  /** Le o estado.json (sem enviar pedido). null se nao existe ou esta ilegivel. */
  async estado(): Promise<EstadoServidor | null> {
    const caminho = win32.join(this.pasta, 'estado.json');
    const [bruto, mtime] = [await this.arquivos.ler(caminho), await this.arquivos.modificadoEm(caminho)];
    if (bruto === null || mtime === null) return null;
    try {
      const r = JSON.parse(bruto) as Partial<EstadoServidor> & { dados?: Partial<EstadoServidor> };
      const e = r.dados ?? r;
      if (typeof e.mapa !== 'string') return null;
      return {
        plugin: String(e.plugin ?? ''),
        mapa: e.mapa,
        jogadores: Array.isArray(e.jogadores) ? e.jogadores.map(String) : [],
        bots: Number(e.bots ?? 0),
        lineups: Number(e.lineups ?? 0),
        hora: String(e.hora ?? ''),
        idadeMs: Math.max(0, this.agora() - mtime),
      };
    } catch {
      return null;
    }
  }
}
