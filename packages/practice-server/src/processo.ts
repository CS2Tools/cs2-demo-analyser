// Liga e desliga o servidor (ADR 0014, secoes 2 e 5).
// So conhece o processo que ELE criou (o ChildProcess do spawn). Nunca procura processos pelo nome,
// nunca abre outro processo. Desligar e pedir "desligar" pelo canal; matar o filho e so a reserva.
import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { existsSync } from 'node:fs';
import { win32 } from 'node:path';
import { montarArgumentos } from './argumentos.js';
import { arquivoDoMapa, caminhoExecutavel, pastaCanal } from './caminhos.js';
import { CanalServidor } from './canal.js';

export type StatusServidor = 'desligado' | 'ligando' | 'ligado' | 'desligando';

export interface DependenciasProcesso {
  spawn: (exe: string, args: string[], opcoes: SpawnOptions) => ChildProcess;
  existe: (caminho: string) => boolean;
  canal: (pasta: string) => CanalServidor;
  esperar: (ms: number) => Promise<void>;
}

const padrao: DependenciasProcesso = {
  spawn: (exe, args, opcoes) => spawn(exe, args, opcoes),
  existe: existsSync,
  canal: (pasta) => new CanalServidor(pastaCanal(pasta)),
  esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/** Estado recente o bastante para dizer que um servidor (talvez orfao) esta rodando. */
export const ESTADO_VIVO_MS = 10_000;

export class ServidorLocal {
  private filho: ChildProcess | null = null;
  private pasta: string | null = null;
  private _status: StatusServidor = 'desligado';
  private readonly ouvintes = new Set<(s: StatusServidor) => void>();

  constructor(private readonly deps: DependenciasProcesso = padrao) {}

  get status(): StatusServidor {
    return this._status;
  }

  aoMudar(fn: (s: StatusServidor) => void): () => void {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  private mudar(s: StatusServidor): void {
    this._status = s;
    for (const fn of this.ouvintes) fn(s);
  }

  /** Liga o servidor da pasta escolhida no mapa pedido. */
  iniciar(pasta: string, mapa: string): void {
    if (this.filho) throw new Error('o servidor ja esta ligado');
    const exe = caminhoExecutavel(pasta);
    if (!this.deps.existe(exe)) throw new Error('servidor nao instalado nesta pasta');
    const args = montarArgumentos(mapa); // valida o nome do mapa
    if (!this.deps.existe(arquivoDoMapa(pasta, mapa))) throw new Error(`mapa nao encontrado no servidor: ${mapa}`);

    const filho = this.deps.spawn(exe, args, {
      cwd: win32.dirname(exe),
      stdio: 'ignore',
      // sem janela de console: um clique nela congelava o servidor (modo "Selecionar" do Windows)
      windowsHide: true,
      detached: false,
    });
    this.filho = filho;
    this.pasta = pasta;
    this.mudar('ligando');
    // so vira "ligado" se ainda estiver ligando: um pedido de desligar ou a saida podem chegar antes
    filho.once('spawn', () => {
      if (this.filho === filho && this._status === 'ligando') this.mudar('ligado');
    });
    filho.once('exit', () => {
      this.filho = null;
      this.mudar('desligado');
    });
    filho.once('error', () => {
      this.filho = null;
      this.mudar('desligado');
    });
  }

  /** Desliga pedindo ao proprio servidor; se ele nao sair a tempo, encerra o processo que criamos. */
  async desligar(timeoutMs = 15_000): Promise<void> {
    const filho = this.filho;
    if (!filho || !this.pasta) return;
    this.mudar('desligando');
    try {
      await this.deps.canal(this.pasta).pedir('desligar', [], 3000);
    } catch {
      /* servidor travado ou ainda carregando: cai na reserva abaixo */
    }
    const saiu = await this.esperarSaida(filho, timeoutMs);
    if (!saiu) filho.kill();
  }

  private async esperarSaida(filho: ChildProcess, timeoutMs: number): Promise<boolean> {
    const passo = 100;
    for (let t = 0; t < timeoutMs; t += passo) {
      if (filho.exitCode !== null || filho.signalCode !== null || this.filho !== filho) return true;
      await this.deps.esperar(passo);
    }
    return false;
  }

  /**
   * Servidor orfao (o app fechou a forca): se o estado.json esta recente, pede para ele sair pelo canal.
   * Nada de procurar processos.
   */
  async desligarOrfao(pasta: string): Promise<boolean> {
    if (this.filho) return false;
    const canal = this.deps.canal(pasta);
    const estado = await canal.estado();
    if (!estado || estado.idadeMs > ESTADO_VIVO_MS) return false;
    try {
      await canal.pedir('desligar', [], 3000);
      return true;
    } catch {
      return false;
    }
  }
}
