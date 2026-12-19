import { describe, expect, it } from 'vitest';
import {
  COMANDO_CONECTAR,
  ESPACO_MINIMO_BYTES,
  EXECUTAVEL_RELATIVO,
  caminhoExecutavel,
  montarArgumentos,
  pastaCanal,
  validarPasta,
  type SituacaoDaPasta,
  pastaServidor,
  pastaSteamcmd,
} from '../src/index.js';

const vazia: SituacaoDaPasta = { existe: false, vazia: true, temMarcador: false, livre: 200 * 1024 ** 3 };

describe('argumentos do servidor (ADR 0014, secao 3)', () => {
  it('so escuta no loopback, com sv_lan 1', () => {
    const a = montarArgumentos('de_mirage');
    expect(a.slice(a.indexOf('-ip'), a.indexOf('-ip') + 2)).toEqual(['-ip', '127.0.0.1']);
    expect(a.slice(a.indexOf('+sv_lan'), a.indexOf('+sv_lan') + 2)).toEqual(['+sv_lan', '1']);
    expect(a).toContain('-dedicated');
    expect(a.at(-1)).toBe('de_mirage');
  });

  it('nunca passa parametro inseguro, RCON ou comando livre', () => {
    const a = montarArgumentos('de_inferno').join(' ');
    expect(a).not.toMatch(/insecure|rcon|\+exec|\+quit|\+connect/i);
  });

  it('recusa nome de mapa que nao seja so letras minusculas, numeros e _', () => {
    for (const ruim of ['de_mirage;quit', 'de_mirage +exec x', '../de_mirage', 'De_Mirage', '', 'a']) {
      expect(() => montarArgumentos(ruim), ruim).toThrow();
    }
  });

  it('o texto de conectar e so o loopback', () => {
    expect(COMANDO_CONECTAR).toBe('connect 127.0.0.1');
  });
});

describe('caminhos (ADR 0014, secao 2)', () => {
  it('o executavel fica sempre dentro da pasta escolhida', () => {
    expect(caminhoExecutavel('D:\\Treino')).toBe(`D:\\Treino\\servidor\\${EXECUTAVEL_RELATIVO.replaceAll('/', '\\')}`);
    expect(pastaCanal('D:\\Treino')).toBe('D:\\Treino\\servidor\\game\\csgo\\cfg\\TreinoExtra\\canal');
    // SteamCMD e servidor lado a lado: o SteamCMD ignora um destino que contem a pasta dele
    expect(pastaServidor('D:\\Treino').startsWith(pastaSteamcmd('D:\\Treino') + '\\')).toBe(false);
    expect(pastaSteamcmd('D:\\Treino').startsWith(pastaServidor('D:\\Treino') + '\\')).toBe(false);
  });
});

describe('recusa de pastas (ADR 0014, secao 1)', () => {
  it('aceita uma pasta nova e normal', () => {
    expect(validarPasta('C:\\CS2-Servidor-Treino', vazia)).toEqual({ ok: true });
    expect(validarPasta('E:\\Jogos\\Servidor de Treino', vazia)).toEqual({ ok: true });
  });

  it('recusa qualquer pasta que lembre a Steam, a Valve ou o jogo', () => {
    for (const p of [
      'D:\\SteamLibrary\\algo',
      'C:\\Program Files (x86)\\Steam\\x',
      'C:\\Jogos\\Valve\\servidor',
      'C:\\Jogos\\Counter-Strike 2\\servidor',
    ]) {
      const r = validarPasta(p, vazia);
      expect(r.ok, p).toBe(false);
      if (!r.ok) expect(r.motivo).toBe('pasta-proibida');
    }
  });

  it('recusa pastas do sistema, a raiz do disco e caminho relativo', () => {
    expect(validarPasta('C:\\Windows\\Treino', vazia)).toMatchObject({ ok: false, motivo: 'pasta-proibida' });
    expect(validarPasta('C:\\Users\\x\\AppData\\Treino', vazia)).toMatchObject({ ok: false, motivo: 'pasta-proibida' });
    expect(validarPasta('C:\\', vazia)).toMatchObject({ ok: false, motivo: 'raiz-do-disco' });
    expect(validarPasta('Treino', vazia)).toMatchObject({ ok: false, motivo: 'nao-absoluto' });
    expect(validarPasta('\\\\rede\\pasta', vazia)).toMatchObject({ ok: false, motivo: 'nao-absoluto' });
  });

  it('recusa pasta com outros arquivos, mas aceita a de um servidor nosso', () => {
    const cheia = { existe: true, vazia: false, temMarcador: false, livre: null };
    expect(validarPasta('D:\\Treino', cheia)).toMatchObject({ ok: false, motivo: 'pasta-nao-vazia' });
    expect(validarPasta('D:\\Treino', { ...cheia, temMarcador: true })).toEqual({ ok: true });
  });

  it('exige ~80 GB livres para instalar', () => {
    const pouco = { ...vazia, livre: ESPACO_MINIMO_BYTES - 1 };
    expect(validarPasta('D:\\Treino', pouco)).toMatchObject({ ok: false, motivo: 'sem-espaco' });
    expect(validarPasta('D:\\Treino', pouco, false)).toEqual({ ok: true });
  });
});
