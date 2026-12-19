import { describe, expect, it } from 'vitest';
import { ACOES_TREINO, AJUSTES, COMANDOS, ErroPainel, pedidoDoPainel } from '../src/index.js';

describe('painel: so listas fechadas chegam ao servidor (F6.2)', () => {
  it('acao do TreinoExtra vira pedido "acao" com os argumentos', () => {
    expect(pedidoDoPainel('acao', 'mapsave', ['fumaça', 'janela'])).toEqual({ comando: 'acao', args: ['mapsave', 'fumaça', 'janela'] });
    expect(pedidoDoPainel('acao', 'mapgo', ['3'])).toEqual({ comando: 'acao', args: ['mapgo', '3'] });
  });

  it('recusa acao fora da lista e argumentos com simbolos', () => {
    expect(() => pedidoDoPainel('acao', 'quit', [])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('acao', 'constructor', [])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('acao', 'mapsave', ['a;quit'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('acao', 'mapsave', ['a b'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('acao', 'mapsave', Array(9).fill('x'))).toThrow(ErroPainel);
  });

  it('MatchZy: so comandos de treino, so numeros pequenos', () => {
    expect(pedidoDoPainel('matchzy', 'ctspawn', ['2'])).toEqual({ comando: 'matchzy', args: ['ctspawn', '2'] });
    expect(() => pedidoDoPainel('matchzy', 'rcon', ['quit'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('matchzy', 'endmatch', [])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('matchzy', 'bot', ['1'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('matchzy', 'spawn', ['123'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('matchzy', 'toString', [])).toThrow(ErroPainel);
  });

  it('ajustes: so variaveis da lista e dentro da faixa', () => {
    expect(pedidoDoPainel('ajuste', 'host_timescale', ['0.5'])).toEqual({ comando: 'ajuste', args: ['host_timescale', '0.5'] });
    expect(() => pedidoDoPainel('ajuste', 'host_timescale', ['5'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('ajuste', 'sv_cheats', ['1'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('ajuste', 'rcon_password', ['x'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('ajuste', 'sv_lan', ['0'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('ajuste', 'mp_freezetime', ['1e3'])).toThrow(ErroPainel);
    expect(() => pedidoDoPainel('ajuste', 'mp_freezetime', [])).toThrow(ErroPainel);
  });

  it('nenhum ajuste mexe na rede, senha, RCON ou cheats', () => {
    for (const nome of Object.keys(AJUSTES)) expect(nome).not.toMatch(/(^|_)(lan|password|rcon|cheats|ip|port|net|exec|plugin|hostport)(_|$)/);
  });

  it('mapa e chat', () => {
    expect(pedidoDoPainel('mapa', 'de_inferno', [])).toEqual({ comando: 'mapa', args: ['de_inferno'] });
    expect(() => pedidoDoPainel('mapa', '../x', [])).toThrow(ErroPainel);
    expect(pedidoDoPainel('chat', 'chat', ['oi\ntodos'])).toEqual({ comando: 'chat', args: ['oi todos'] });
    expect(() => pedidoDoPainel('chat', 'chat', [''])).toThrow(ErroPainel);
  });

  it('os comandos do painel existem no canal e nao incluem comandos perigosos do chat', () => {
    for (const c of ['acao', 'matchzy', 'ajuste', 'ajustes']) expect(COMANDOS).toContain(c);
    expect(ACOES_TREINO).not.toContain('ajuda');
  });
});
