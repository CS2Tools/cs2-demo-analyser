import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { CanalServidor, ErroCanal, ServidorLocal, type ArquivosCanal } from '../src/index.js';

/** Disco falso: guarda arquivos num Map e deixa o teste fazer o papel do plugin. */
function discoFalso(plugin?: (nome: string, texto: string, disco: Map<string, string>) => void) {
  const disco = new Map<string, string>();
  const mtimes = new Map<string, number>();
  const arquivos: ArquivosCanal = {
    escrever: async (c, t) => void (disco.set(c, t), mtimes.set(c, 0)),
    renomear: async (de, para) => {
      const t = disco.get(de)!;
      disco.delete(de);
      disco.set(para, t);
      plugin?.(para, t, disco);
    },
    ler: async (c) => disco.get(c) ?? null,
    apagar: async (c) => void disco.delete(c),
    modificadoEm: async (c) => (disco.has(c) ? (mtimes.get(c) ?? 0) : null),
  };
  return { disco, arquivos, mtimes };
}

const semEspera = async () => {};

describe('canal de arquivos (ADR 0014, secao 4)', () => {
  it('so aceita comandos da lista fechada e argumentos pequenos', () => {
    expect(() => CanalServidor.montarPedido('exec', [])).toThrow(ErroCanal);
    expect(() => CanalServidor.montarPedido('ping', Array(17).fill('x'))).toThrow(ErroCanal);
    expect(() => CanalServidor.montarPedido('chat', ['x'.repeat(257)])).toThrow(ErroCanal);
    expect(JSON.parse(CanalServidor.montarPedido('mapa', ['de_nuke']))).toEqual({ comando: 'mapa', args: ['de_nuke'] });
  });

  it('escreve o pedido completo de uma vez e le a resposta do plugin', async () => {
    const { arquivos, disco } = discoFalso((nome, texto, d) => {
      const id = /pedido_(\w+)\.json$/.exec(nome)?.[1];
      if (id) d.set(nome.replace(`pedido_${id}`, `resposta_${id}`), JSON.stringify({ ok: true, dados: JSON.parse(texto).comando, erro: null }));
    });
    const canal = new CanalServidor('C:\\S\\canal', arquivos, Date.now, semEspera);
    await expect(canal.pedir('ping')).resolves.toEqual({ ok: true, dados: 'ping', erro: null });
    expect([...disco.keys()].some((k) => k.includes('resposta_'))).toBe(false); // resposta consumida
    expect([...disco.keys()].some((k) => k.endsWith('.tmp'))).toBe(false);
  });

  it('sem resposta: erro claro e nao deixa pedido velho', async () => {
    const { arquivos, disco } = discoFalso();
    let t = 0;
    const canal = new CanalServidor('C:\\S\\canal', arquivos, () => (t += 100), semEspera);
    await expect(canal.pedir('ping', [], 1000)).rejects.toThrow(/sem resposta/);
    expect(disco.size).toBe(0);
  });

  it('le o estado com a idade do arquivo', async () => {
    const { arquivos, disco, mtimes } = discoFalso();
    disco.set('C:\\S\\canal\\estado.json', JSON.stringify({ ok: true, dados: { plugin: '0.3.0', mapa: 'de_mirage', jogadores: ['a'], bots: 0, lineups: 3 } }));
    mtimes.set('C:\\S\\canal\\estado.json', 1000);
    const canal = new CanalServidor('C:\\S\\canal', arquivos, () => 4000, semEspera);
    await expect(canal.estado()).resolves.toMatchObject({ mapa: 'de_mirage', jogadores: ['a'], lineups: 3, idadeMs: 3000 });
  });
});

class FilhoFalso extends EventEmitter {
  exitCode: number | null = null;
  signalCode: string | null = null;
  mortes = 0;
  kill() {
    this.mortes++;
    this.sair();
    return true;
  }
  sair() {
    this.exitCode = 0;
    this.emit('exit', 0, null);
  }
}

function servidorFalso(opcoes: { canalResponde: boolean; instalado?: boolean }) {
  const chamadas: { exe: string; args: string[]; opcoes: unknown }[] = [];
  const filho = new FilhoFalso();
  const pedidos: string[] = [];
  const servidor = new ServidorLocal({
    spawn: (exe, args, o) => {
      chamadas.push({ exe, args, opcoes: o });
      queueMicrotask(() => filho.emit('spawn'));
      return filho as unknown as ChildProcess;
    },
    existe: () => opcoes.instalado ?? true,
    canal: () =>
      ({
        pedir: async (c: string) => {
          pedidos.push(c);
          if (!opcoes.canalResponde) throw new ErroCanal('sem resposta');
          filho.sair();
          return { ok: true, dados: null, erro: null };
        },
        estado: async () => ({ mapa: 'de_mirage', idadeMs: 1000 }),
      }) as unknown as CanalServidor,
    esperar: semEspera,
  });
  return { servidor, chamadas, filho, pedidos };
}

describe('liga e desliga so o processo que criou (ADR 0014, secoes 2 e 5)', () => {
  it('inicia o executavel da pasta escolhida, sem janela, com os argumentos travados', () => {
    const { servidor, chamadas } = servidorFalso({ canalResponde: true });
    servidor.iniciar('D:\\Treino', 'de_mirage');
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]!.exe).toBe('D:\\Treino\\servidor\\game\\bin\\win64\\cs2.exe');
    expect(chamadas[0]!.args).toContain('127.0.0.1');
    expect(chamadas[0]!.opcoes).toMatchObject({ windowsHide: true, stdio: 'ignore', cwd: 'D:\\Treino\\servidor\\game\\bin\\win64' });
    expect(() => servidor.iniciar('D:\\Treino', 'de_mirage')).toThrow(/ja esta ligado/);
  });

  it('nao inicia sem servidor instalado ou com mapa invalido', () => {
    expect(() => servidorFalso({ canalResponde: true, instalado: false }).servidor.iniciar('D:\\T', 'de_mirage')).toThrow();
    expect(() => servidorFalso({ canalResponde: true }).servidor.iniciar('D:\\T', 'x;quit')).toThrow();
  });

  it('desliga pedindo ao servidor, sem matar o processo', async () => {
    const { servidor, filho, pedidos } = servidorFalso({ canalResponde: true });
    servidor.iniciar('D:\\Treino', 'de_mirage');
    await servidor.desligar(1000);
    expect(pedidos).toEqual(['desligar']);
    expect(filho.mortes).toBe(0);
    expect(servidor.status).toBe('desligado');
  });

  it('servidor travado: encerra o processo que ele mesmo criou', async () => {
    const { servidor, filho } = servidorFalso({ canalResponde: false });
    servidor.iniciar('D:\\Treino', 'de_mirage');
    await servidor.desligar(300);
    expect(filho.mortes).toBe(1);
    expect(servidor.status).toBe('desligado');
  });

  it('servidor orfao com estado recente: pede para sair pelo canal', async () => {
    const { servidor, pedidos } = servidorFalso({ canalResponde: true });
    await expect(servidor.desligarOrfao('D:\\Treino')).resolves.toBe(true);
    expect(pedidos).toEqual(['desligar']);
  });
});
