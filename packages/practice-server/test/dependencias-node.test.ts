import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { baixarPermitido, extrairZipSeguro, lerManifestoPlugins } from '../src/index.js';

const pastas: string[] = [];
function temp(): string {
  const p = mkdtempSync(join(tmpdir(), 'cs2-practice-'));
  pastas.push(p);
  return p;
}
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

describe('zip dos plugins e do SteamCMD', () => {
  it('extrai dentro da pasta de destino', async () => {
    const t = temp();
    writeFileSync(join(t, 'a.zip'), zipSync({ 'addons/x.txt': new TextEncoder().encode('ok') }));
    await extrairZipSeguro(join(t, 'a.zip'), join(t, 'destino'));
    expect(readFileSync(join(t, 'destino', 'addons', 'x.txt'), 'utf8')).toBe('ok');
  });

  it('recusa arquivo que tenta sair da pasta (zip slip)', async () => {
    const t = temp();
    writeFileSync(join(t, 'mal.zip'), zipSync({ '../fora.txt': new TextEncoder().encode('x') }));
    await expect(extrairZipSeguro(join(t, 'mal.zip'), join(t, 'destino'))).rejects.toThrow(/caminho invalido/);
    expect(existsSync(join(t, 'fora.txt'))).toBe(false);
  });
});

describe('download', () => {
  it('nem abre conexao para endereco fora da lista', async () => {
    const t = temp();
    await expect(baixarPermitido('https://exemplo.com/steamcmd.zip', join(t, 'x'))).rejects.toThrow(/fora da lista/);
  });
});

describe('manifesto dos plugins embutidos', () => {
  it('sem manifesto (build sem plugins): null', () => {
    expect(lerManifestoPlugins(temp())).toBeNull();
  });
});
