// Ponte do Servidor de Utilitarias (ADR 0014). Implementa a PracticePort da API carregando o bundle
// practice-server.js SO em tempo de execucao: o main.js nunca contem o codigo do servidor.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { PracticePort, SettingsStore } from '@cs2/api';
import type { PracticeStatus } from '@cs2/contract';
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

  /** A pasta salva so vale se for um servidor instalado por este app e passar na recusa de pastas. */
  private pastaValida(): string | null {
    const pasta = this.opcoes.settings.get().practiceServerDir;
    if (!pasta) return null;
    const lib = this.carregar();
    const temMarcador = existsSync(join(pasta, lib.MARCADOR));
    const r = lib.validarPasta(pasta, { existe: true, vazia: false, temMarcador, livre: null }, false);
    return r.ok && temMarcador && existsSync(lib.caminhoExecutavel(pasta)) ? pasta : null;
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
    return {
      disponivel: true,
      pasta: pastaSalva,
      instalado: pasta !== null,
      status,
      mapa: estado?.mapa ?? null,
      jogadores: estado?.jogadores ?? [],
      plugin: estado?.plugin ?? null,
      semResposta: status === 'ligado' && !estado && Date.now() - this.ligouEm > SEM_RESPOSTA_MS,
    };
  }

  async start(mapa: string): Promise<PracticeStatus> {
    if (this.instalando) throw new Error('o instalador do servidor esta aberto');
    const pasta = this.pastaValida();
    if (!pasta) throw new Error('servidor nao instalado (ou pasta recusada)');
    this.servidorLocal().iniciar(pasta, mapa);
    return this.status();
  }

  async stop(): Promise<PracticeStatus> {
    await this.servidor?.desligar();
    return this.status();
  }

  /** Abre o instalador como processo a parte e espera ele fechar. O servidor precisa estar desligado. */
  async openInstaller(): Promise<boolean> {
    if (this.instalando) return false;
    if (this.servidor && this.servidor.status !== 'desligado') await this.servidor.desligar();
    this.instalando = true;
    try {
      const { exe, args } = this.opcoes.instalador;
      const filho = spawn(exe, args, { stdio: 'ignore', detached: false });
      await new Promise<void>((resolve) => {
        filho.once('exit', () => resolve());
        filho.once('error', () => resolve());
      });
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
