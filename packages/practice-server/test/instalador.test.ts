import { describe, expect, it } from 'vitest';
import {
  URL_STEAMCMD,
  argumentosSteamcmd,
  assinaturaDaValve,
  comandoAssinatura,
  lerProgressoSteamcmd,
  pluginsAlterados,
  sha256,
  steamcmdConcluiu,
  urlPermitida,
} from '../src/index.js';

describe('rede do instalador (ADR 0014, secao 1)', () => {
  it('so o CDN da Valve, so https', () => {
    expect(urlPermitida(URL_STEAMCMD)).toBe(true);
    for (const ruim of [
      'http://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip',
      'https://steamcdn-a.akamaihd.net.mal.com/x',
      'https://mal.com/?u=https://steamcdn-a.akamaihd.net',
      'https://user:pw@steamcdn-a.akamaihd.net/x',
      'https://github.com/x',
      'nada',
    ]) {
      expect(urlPermitida(ruim), ruim).toBe(false);
    }
  });
});

describe('SteamCMD', () => {
  it('login anonimo, so o servidor, na pasta escolhida', () => {
    expect(argumentosSteamcmd('D:\\Treino')).toEqual([
      '+force_install_dir', 'D:\\Treino\\servidor', '+login', 'anonymous', '+app_update', '730', 'validate', '+quit',
    ]);
  });

  it('le o progresso das linhas do SteamCMD', () => {
    expect(lerProgressoSteamcmd(' Update state (0x61) downloading, progress: 45.12 (31222 / 69000)')).toEqual({
      fase: 'baixando', pct: 45.12, baixado: 31222, total: 69000,
    });
    expect(lerProgressoSteamcmd(' Update state (0x81) verifying update, progress: 3.00 (3 / 100)')?.fase).toBe('verificando');
    expect(lerProgressoSteamcmd('Loading Steam API...OK')).toBeNull();
  });

  it('sucesso vale pela frase, nao pelo codigo de saida', () => {
    expect(steamcmdConcluiu("...\nSuccess! App '730' fully installed.\n")).toBe(true);
    expect(steamcmdConcluiu("Success! App '730' already up to date.")).toBe(true);
    expect(steamcmdConcluiu('Error! App state is 0x202 after update job.')).toBe(false);
  });

  it('so roda o steamcmd.exe assinado pela Valve', () => {
    const valve = 'CN="Valve Corp.", O="Valve Corp.", L=Bellevue, S=Washington, C=US';
    expect(assinaturaDaValve(JSON.stringify({ Status: 'Valid', Subject: 'CN=Valve, O=Valve, C=US' }))).toBe(true);
    expect(assinaturaDaValve(JSON.stringify({ Status: 'Valid', Subject: valve.replaceAll('"', '') }))).toBe(true);
    expect(assinaturaDaValve(JSON.stringify({ Status: 'HashMismatch', Subject: 'CN=Valve, O=Valve' }))).toBe(false);
    expect(assinaturaDaValve(JSON.stringify({ Status: 'Valid', Subject: 'CN=Outro, O=Outro' }))).toBe(false);
    expect(assinaturaDaValve('lixo')).toBe(false);
  });

  it('o caminho no comando de assinatura nao escapa das aspas', () => {
    const cmd = comandoAssinatura("D:\\it's\\steamcmd.exe").at(-1)!;
    expect(cmd).toContain("-LiteralPath 'D:\\it''s\\steamcmd.exe'");
  });
});

describe('plugins embutidos', () => {
  it('acusa arquivo ausente ou alterado', () => {
    const bom = new TextEncoder().encode('plugin');
    const lista = [
      { arquivo: 'a.zip', sha256: sha256(bom) },
      { arquivo: 'b.zip', sha256: sha256(bom) },
      { arquivo: 'c.zip', sha256: sha256(bom) },
    ];
    const ler = (f: string) => (f === 'a.zip' ? bom : f === 'b.zip' ? new TextEncoder().encode('mexido') : null);
    expect(pluginsAlterados(lista, ler)).toEqual(['b.zip', 'c.zip']);
  });
});
