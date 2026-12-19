import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { baixarPermitido, extrairZipSeguro, lerManifestoPlugins, pluginsAlterados } from '../src/index.js';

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

// Quando os plugins ja foram montados (npm run fetch:practice-plugins), confere o pacote de verdade.
const VENDOR = join(__dirname, '..', '..', '..', 'vendor', 'practice-plugins');
describe.skipIf(!existsSync(join(VENDOR, 'manifesto.json')))('plugins montados de verdade', () => {
  it('o manifesto confere com os zips, na ordem certa, e o plugin extrai', async () => {
    const lido = lerManifestoPlugins(VENDOR);
    expect(lido).not.toBeNull();
    expect(lido!.manifesto.itens.map((i) => i.arquivo)).toEqual([
      'metamod.zip',
      'counterstrikesharp.zip',
      'matchzy.zip',
      'treinoextra.zip',
    ]);
    expect(pluginsAlterados(lido!.manifesto.itens, (f) => new Uint8Array(readFileSync(join(VENDOR, f))))).toEqual([]);
    const t = temp();
    await extrairZipSeguro(join(VENDOR, 'treinoextra.zip'), t);
    expect(existsSync(join(t, 'addons', 'counterstrikesharp', 'plugins', 'TreinoExtra', 'TreinoExtra.dll'))).toBe(true);
  });
});

describe('vigiar o log do SteamCMD', () => {
  it('entrega so as linhas novas, inteiras, e para quando pedido', async () => {
    const { appendFileSync } = await import('node:fs');
    const { vigiarLog } = await import('../src/index.js');
    const t = temp();
    const log = join(t, 'console_log.txt');
    writeFileSync(log, 'linha antiga de outra execucao\n');
    const vistas: string[] = [];
    const parar = vigiarLog(log, (l) => vistas.push(l), 10);
    appendFileSync(log, 'progress: 1.00 (1 / 100)\nprogress: 2.');
    await new Promise((r) => setTimeout(r, 40));
    appendFileSync(log, '00 (2 / 100)\n');
    await new Promise((r) => setTimeout(r, 40));
    parar();
    appendFileSync(log, 'depois de parar\n');
    await new Promise((r) => setTimeout(r, 40));
    expect(vistas).toEqual(['progress: 1.00 (1 / 100)', 'progress: 2.00 (2 / 100)']);
  });
});
