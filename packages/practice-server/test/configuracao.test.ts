import { describe, expect, it } from 'vitest';
import {
  ajustarCoreJson,
  ajustarMatchZy,
  aplicarMetamodNoGameinfo,
  idiomaDoServidor,
  serverCfg,
} from '../src/index.js';

const GAMEINFO = [
  '\tFileSystem',
  '\t{',
  '\t\tSearchPaths',
  '\t\t{',
  '\t\t\tGame_LowViolence\tcsgo_lv // Perfect World content override',
  '\t\t\tGame\tcsgo',
  '\t\t}',
  '\t}',
  '',
].join('\r\n');

describe('gameinfo do servidor', () => {
  it('poe o Metamod logo depois de Game_LowViolence, com o mesmo recuo', () => {
    const t = aplicarMetamodNoGameinfo(GAMEINFO);
    const linhas = t.split('\r\n');
    const i = linhas.findIndex((l) => l.includes('Game_LowViolence'));
    expect(linhas[i + 1]).toBe('\t\t\tGame\tcsgo/addons/metamod');
    expect(linhas[i + 2]).toBe('\t\t\tGame\tcsgo');
  });

  it('nao duplica se ja estiver aplicado', () => {
    const uma = aplicarMetamodNoGameinfo(GAMEINFO);
    expect(aplicarMetamodNoGameinfo(uma)).toBe(uma);
  });

  it('falha alto se o formato mudar', () => {
    expect(() => aplicarMetamodNoGameinfo('nada aqui')).toThrow();
  });
});

describe('CounterStrikeSharp', () => {
  it('desliga atualizacao pela internet e recarga a quente, e usa o idioma do app', () => {
    const j = JSON.parse(
      ajustarCoreJson(
        JSON.stringify({ AutoUpdateEnabled: true, PluginHotReloadEnabled: true, ServerLanguage: 'en', Outro: 1 }),
        'pt-BR',
      ),
    );
    expect(j).toMatchObject({
      AutoUpdateEnabled: false,
      PluginHotReloadEnabled: false,
      FollowCS2ServerGuidelines: true,
      ServerLanguage: 'pt-BR',
      Outro: 1,
    });
  });

  it('idioma do servidor segue o do app', () => {
    expect(idiomaDoServidor('pt-BR')).toBe('pt-BR');
    expect(idiomaDoServidor('en')).toBe('en');
    expect(idiomaDoServidor('en-US')).toBe('en');
  });
});

describe('MatchZy e server.cfg', () => {
  it('modo treino e admin local, trocando ou acrescentando', () => {
    expect(ajustarMatchZy('matchzy_autostart_mode 1\nmatchzy_everyone_is_admin false\n')).toBe(
      'matchzy_autostart_mode 2\nmatchzy_everyone_is_admin true\n',
    );
    expect(ajustarMatchZy('x 1\n')).toBe('x 1\nmatchzy_autostart_mode 2\nmatchzy_everyone_is_admin true\n');
  });

  it('server.cfg: so local e sem RCON', () => {
    const c = serverCfg();
    expect(c).toMatch(/^sv_lan 1/m);
    expect(c).toMatch(/^rcon_password ""/m);
    expect(c).toMatch(/^sv_visiblemaxplayers 1/m);
  });
});
