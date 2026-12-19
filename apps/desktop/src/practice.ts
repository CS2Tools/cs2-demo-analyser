// Ponte do Servidor de Utilitarias (ADR 0014). Implementa a PracticePort da API carregando o bundle
// practice-server.js SO em tempo de execucao: o main.js nunca contem o codigo do servidor.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PracticePort, SettingsStore } from '@cs2/api';
import type { PracticeCommand, PracticeLineup, PracticeStatus } from '@cs2/contract';
import type * as Servidor from '@cs2/practice-server';

type Lib = typeof Servidor;

/** Ligou e o plugin nao respondeu em tanto tempo: provavel CS2 atualizado (servidor desatualizado). */
const SEM_RESPOSTA_MS = 90_000;

export interface OpcoesPonte {
  settings: SettingsStore;
  /** pasta onde esta o practice-server.js (a mesma do main.js) */
  distDir: string;
  /** como abrir o instalador: o proprio executavel com --practice-installer */
  instalador: { exe: string; args: string[] };
  /** idioma atual do app (o servidor segue o app) */
  idioma: () => string;
}

/** Le a linha "SERVIDOR_INSTALADO {...}" que o processo do instalador escreve ao fechar. */
export function pastaInstalada(saida: string): string | null {
  const linha = saida.split(/\r?\n/).reverse().find((l) => l.startsWith('SERVIDOR_INSTALADO '));
  if (!linha) return null;
  try {
    const j = JSON.parse(linha.slice('SERVIDOR_INSTALADO '.length)) as { pasta?: unknown };
    return typeof j.pasta === 'string' && j.pasta.length <= 260 ? j.pasta : null;
  } catch {
    return null;
  }
}

export class PracticeBridge implements PracticePort {
  private lib: Lib | null = null;
  private servidor: Servidor.ServidorLocal | null = null;
  private ligouEm = 0;
  private instalando = false;

  constructor(private readonly opcoes: OpcoesPonte) {}

  private carregar(): Lib {
    if (!this.lib) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      this.lib = require(join(this.opcoes.distDir, 'practice-server.js')) as Lib;
    }
    return this.lib;
  }

  private servidorLocal(): Servidor.ServidorLocal {
    if (!this.servidor) {
      const lib = this.carregar();
      this.servidor = new lib.ServidorLocal();
      this.servidor.aoMudar((s) => {
        if (s === 'ligado') this.ligouEm = Date.now();
      });
    }
    return this.servidor;
  }

  /** A pasta salva so vale se for um servidor instalado (e terminado) por este app e passar na recusa de pastas. */
  private pastaValida(): string | null {
    const pasta = this.opcoes.settings.get().practiceServerDir;
    if (!pasta) return null;
    const lib = this.carregar();
    let marcador: ReturnType<Lib['lerMarcador']> = null;
    try {
      marcador = lib.lerMarcador(readFileSync(join(pasta, lib.MARCADOR), 'utf8'));
    } catch {
      marcador = null;
    }
    const r = lib.validarPasta(pasta, { existe: true, vazia: false, temMarcador: marcador !== null, livre: null }, false);
    return r.ok && marcador?.estado === 'pronto' && existsSync(lib.caminhoExecutavel(pasta)) ? pasta : null;
  }

  async status(): Promise<PracticeStatus> {
    const pastaSalva = this.opcoes.settings.get().practiceServerDir;
    const pasta = this.pastaValida();
    const status = this.servidor?.status ?? 'desligado';
    let estado: Servidor.EstadoServidor | null = null;
    if (pasta && status !== 'desligado') {
      const lib = this.carregar();
      estado = await new lib.CanalServidor(lib.pastaCanal(pasta)).estado();
      if (estado && estado.idadeMs > lib.ESTADO_VIVO_MS) estado = null;
    }
    const lib = this.carregar();
    const mapas = pasta ? lib.MAPAS.filter((m) => existsSync(lib.arquivoDoMapa(pasta, m))) : [];
    return {
      disponivel: true,
      pasta: pastaSalva,
      instalado: pasta !== null,
      status,
      mapa: estado?.mapa ?? null,
      jogadores: estado?.jogadores ?? [],
      plugin: estado?.plugin ?? null,
      mapas: [...mapas],
      painel: estado
        ? {
            vivo: estado.vivo,
            grupos: estado.grupos,
            grupoAtivo: estado.grupoAtivo,
            ...estado.alternancias,
            forcaPredicao: estado.forcaPredicao,
            bots: estado.bots,
            lineups: estado.lineups,
          }
        : null,
      conectar: lib.COMANDO_CONECTAR,
      semResposta: status === 'ligado' && !estado && Date.now() - this.ligouEm > SEM_RESPOSTA_MS,
    };
  }

  async start(mapa: string): Promise<PracticeStatus> {
    if (this.instalando) throw new Error('o instalador do servidor esta aberto');
    const pasta = this.pastaValida();
    if (!pasta) throw new Error('servidor nao instalado (ou pasta recusada)');
    const lib = this.carregar();
    if (!existsSync(lib.arquivoDoMapa(pasta, mapa))) throw new Error(`mapa nao encontrado no servidor: ${mapa}`);
    this.servidorLocal().iniciar(pasta, mapa);
    return this.status();
  }

  async stop(): Promise<PracticeStatus> {
    await this.servidor?.desligar();
    return this.status();
  }

  /** Canal do servidor ligado; null se desligado. */
  private canalLigado(): Servidor.CanalServidor | null {
    const pasta = this.pastaValida();
    if (!pasta || this.servidor?.status !== 'ligado') return null;
    const lib = this.carregar();
    return new lib.CanalServidor(lib.pastaCanal(pasta));
  }

  async command(cmd: PracticeCommand): Promise<{ ok: boolean; erro: string | null }> {
    const canal = this.canalLigado();
    if (!canal) return { ok: false, erro: 'o servidor esta desligado' };
    const lib = this.carregar();
    if (cmd.tipo === 'mapa') {
      const pasta = this.pastaValida()!;
      if (!existsSync(lib.arquivoDoMapa(pasta, cmd.nome))) return { ok: false, erro: `mapa nao encontrado no servidor: ${cmd.nome}` };
    }
    let pedido: { comando: Servidor.Comando; args: string[] };
    try {
      pedido = lib.pedidoDoPainel(cmd.tipo, cmd.nome, cmd.args);
    } catch (e) {
      return { ok: false, erro: e instanceof Error ? e.message : String(e) };
    }
    try {
      const r = await canal.pedir(pedido.comando, pedido.args);
      return { ok: r.ok, erro: r.ok ? null : (r.erro ?? 'erro') };
    } catch (e) {
      return { ok: false, erro: e instanceof Error ? e.message : String(e) };
    }
  }

  async lineups(): Promise<PracticeLineup[]> {
    const canal = this.canalLigado();
    if (!canal) return [];
    try {
      const r = await canal.pedir<Array<{ Id?: unknown; Nome?: unknown; Tipo?: unknown; Grupos?: unknown; id?: unknown; nome?: unknown; tipo?: unknown; grupos?: unknown }>>('lineups');
      if (!r.ok || !Array.isArray(r.dados)) return [];
      return r.dados.slice(0, 500).map((l) => ({
        id: Number(l.id ?? l.Id ?? 0),
        nome: String(l.nome ?? l.Nome ?? ''),
        tipo: String(l.tipo ?? l.Tipo ?? ''),
        grupos: Array.isArray(l.grupos ?? l.Grupos) ? ((l.grupos ?? l.Grupos) as unknown[]).map(String) : [],
      }));
    } catch {
      return [];
    }
  }

  async settings(): Promise<Record<string, string | null>> {
    const canal = this.canalLigado();
    if (!canal) return {};
    try {
      const r = await canal.pedir<Record<string, unknown>>('ajustes');
      if (!r.ok || !r.dados) return {};
      const lib = this.carregar();
      return Object.fromEntries(
        Object.keys(lib.AJUSTES).map((k) => [k, r.dados![k] == null ? null : String(r.dados![k])]),
      );
    } catch {
      return {};
    }
  }

  /** Abre o instalador como processo a parte e espera ele fechar. O servidor precisa estar desligado. */
  async openInstaller(): Promise<boolean> {
    if (this.instalando) return false;
    if (this.servidor && this.servidor.status !== 'desligado') await this.servidor.desligar();
    this.instalando = true;
    try {
      const { exe, args } = this.opcoes.instalador;
      const pastaAtual = this.opcoes.settings.get().practiceServerDir;
      const extra = [`--idioma=${this.opcoes.idioma()}`, ...(pastaAtual ? [`--pasta=${pastaAtual}`] : [])];
      const filho = spawn(exe, [...args, ...extra], { stdio: ['ignore', 'pipe', 'ignore'], detached: false });
      let saida = '';
      filho.stdout?.on('data', (c: Buffer) => {
        saida = (saida + c.toString('utf8')).slice(-8192);
      });
      await new Promise<void>((resolve) => {
        filho.once('close', () => resolve());
        filho.once('error', () => resolve());
      });
      const pasta = pastaInstalada(saida);
      // so guarda se for mesmo uma pasta nossa e aceita pela recusa de pastas
      if (pasta) {
        const lib = this.carregar();
        const temMarcador = existsSync(join(pasta, lib.MARCADOR));
        if (temMarcador && lib.validarPasta(pasta, { existe: true, vazia: false, temMarcador, livre: null }, false).ok) {
          this.opcoes.settings.set({ practiceServerDir: pasta });
        }
      }
      return true;
    } finally {
      this.instalando = false;
    }
  }

  /** Ao abrir o app: um servidor orfao (app fechado a forca) e desligado pelo canal. */
  async desligarOrfao(): Promise<void> {
    const pasta = this.pastaValida();
    if (pasta) await this.servidorLocal().desligarOrfao(pasta);
  }

  /** Ao fechar o app: o servidor desliga junto (decisao do usuario). */
  async encerrar(): Promise<void> {
    await this.servidor?.desligar();
  }
}
