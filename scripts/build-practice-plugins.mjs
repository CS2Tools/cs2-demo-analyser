// Monta os plugins que o app leva para o Servidor de Utilitarias (ADR 0014).
//
//   node scripts/build-practice-plugins.mjs [pasta-com-os-zips]
//
// Os zips de terceiros tem versao, endereco e SHA-256 FIXADOS aqui: um zip diferente aborta o build.
// Com uma pasta, procura la um zip com o hash certo (qualquer nome) e nao acessa a rede. O plugin
// TreinoExtra e compilado do codigo deste repositorio (precisa do .NET SDK).
// Saida: vendor/practice-plugins/ (zips + manifesto.json), que o electron-builder leva em resources/.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'vendor', 'practice-plugins');
const PLUGIN_DIR = join(ROOT, 'packages', 'practice-server', 'plugin', 'TreinoExtra');

/** Ordem = ordem de extracao no servidor (o MatchZy vem depois do CounterStrikeSharp). */
export const FONTES = [
  {
    arquivo: 'metamod.zip',
    nome: 'Metamod:Source',
    versao: '2.0.0-git1494',
    licenca: 'zlib/libpng',
    url: 'https://mms.alliedmods.net/mmsdrop/2.0/mmsource-2.0.0-git1494-windows.zip',
    sha256: 'ee8d163a67aa17b524f50b3b747d65865ca3337bd1d08ea14634e4556ca13f10',
    deveTer: 'addons/metamod_x64.vdf',
  },
  {
    arquivo: 'counterstrikesharp.zip',
    nome: 'CounterStrikeSharp (com runtime .NET)',
    versao: '1.0.381',
    licenca: 'GPL-3.0',
    url: 'https://github.com/roflmuffin/CounterStrikeSharp/releases/download/v1.0.381/counterstrikesharp-with-runtime-windows-1.0.381.zip',
    sha256: 'df2167c937686b7f7e9612924f5ecf669be33a666dd7e4c690be6954d40944ac',
    deveTer: 'addons/counterstrikesharp/configs/core.example.json',
  },
  {
    arquivo: 'matchzy.zip',
    nome: 'MatchZy',
    versao: '0.9.3',
    licenca: 'MIT',
    url: 'https://github.com/shobhit-pathak/MatchZy/releases/download/0.9.3/MatchZy-0.9.3.zip',
    sha256: 'f5b7d59097f87e5136f37cbf22fb0aff9c6f72067b2ceef532cbd972cd5c60a3',
    deveTer: 'cfg/MatchZy/config.cfg',
  },
];

/** Textos das licencas (versionados em plugin/licencas, fixados por commit na origem). */
const LICENCAS_DIR = join(ROOT, 'packages', 'practice-server', 'plugin', 'licencas');
const LICENCAS = {
  'metamod-LICENSE.txt': '98fe1b07f3f65b98ddbee6e3af2c8ecedf5c75fe073fd41401a9f79a3206859b',
  'matchzy-LICENSE.txt': '704eaf4064be5b8ff2fe3b4a3200371dc97e80873589a090ac6d2d15c4f42694',
};

/** Nada de executar no Windows do usuario: so estes tipos de caminho podem estar nos zips. */
const PREFIXOS_PERMITIDOS = ['addons/', 'cfg/'];

/** Data fixa nos zips gerados: o mesmo codigo da o mesmo hash. */
const DATA_FIXA = new Date('2026-01-01T00:00:00Z');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const log = (s) => process.stdout.write(`${s}\n`);

function conferirConteudo(nome, dados, deveTer) {
  const entradas = Object.keys(unzipSync(new Uint8Array(dados)));
  const fora = entradas.filter((e) => !PREFIXOS_PERMITIDOS.some((p) => e.startsWith(p)) || e.includes('..'));
  if (fora.length > 0) throw new Error(`${nome}: caminhos fora de addons/ e cfg/: ${fora.slice(0, 3).join(', ')}`);
  if (deveTer && !entradas.includes(deveTer)) throw new Error(`${nome}: nao tem ${deveTer} (pacote errado?)`);
}

async function obterFonte(fonte, pastaLocal) {
  let dados;
  if (pastaLocal) {
    const achado = readdirSync(pastaLocal)
      .filter((f) => f.toLowerCase().endsWith('.zip'))
      .map((f) => ({ f, d: readFileSync(join(pastaLocal, f)) }))
      .find(({ d }) => sha256(d) === fonte.sha256);
    if (!achado) throw new Error(`${fonte.nome} ${fonte.versao}: nenhum zip com o hash ${fonte.sha256} em ${pastaLocal}`);
    dados = achado.d;
    log(`${fonte.nome} ${fonte.versao}: zip local ${achado.f}`);
  } else {
    log(`${fonte.nome} ${fonte.versao}: baixando ${fonte.url}`);
    const res = await fetch(fonte.url);
    if (!res.ok) throw new Error(`download falhou: HTTP ${res.status}`);
    dados = Buffer.from(await res.arrayBuffer());
  }
  const h = sha256(dados);
  if (h !== fonte.sha256) throw new Error(`${fonte.arquivo}: hash ${h} nao confere (esperado ${fonte.sha256}). Abortando.`);
  conferirConteudo(fonte.arquivo, dados, fonte.deveTer);
  return dados;
}

function compilarTreinoExtra() {
  log('TreinoExtra: compilando o plugin do repositorio (dotnet build -c Release)');
  execFileSync('dotnet', ['build', '-c', 'Release', '-nologo', '-v', 'quiet'], { cwd: PLUGIN_DIR, stdio: 'inherit' });
  const proj = readFileSync(join(PLUGIN_DIR, 'TreinoExtra.csproj'), 'utf8');
  const tf = /<TargetFramework>([^<]+)<\/TargetFramework>/.exec(proj)?.[1];
  if (!tf) throw new Error('TargetFramework nao encontrado no TreinoExtra.csproj');
  const bin = join(PLUGIN_DIR, 'bin', 'Release', tf);
  const destino = 'addons/counterstrikesharp/plugins/TreinoExtra/';
  const arquivos = {};
  for (const f of ['TreinoExtra.dll', 'TreinoExtra.deps.json']) {
    arquivos[destino + f] = [new Uint8Array(readFileSync(join(bin, f))), { mtime: DATA_FIXA }];
  }
  return Buffer.from(zipSync(arquivos, { level: 9 }));
}

const pastaLocal = process.argv[2] ?? null;
if (pastaLocal && !existsSync(pastaLocal)) throw new Error(`pasta nao encontrada: ${pastaLocal}`);

const pacotes = [];
for (const fonte of FONTES) pacotes.push({ fonte, dados: await obterFonte(fonte, pastaLocal) });

const treino = compilarTreinoExtra();
conferirConteudo('treinoextra.zip', treino, 'addons/counterstrikesharp/plugins/TreinoExtra/TreinoExtra.dll');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const itens = [];
for (const { fonte, dados } of pacotes) {
  writeFileSync(join(OUT, fonte.arquivo), dados);
  itens.push({ arquivo: fonte.arquivo, sha256: fonte.sha256, nome: fonte.nome, versao: fonte.versao, licenca: fonte.licenca, url: fonte.url });
}
writeFileSync(join(OUT, 'treinoextra.zip'), treino);
const versaoApp = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
itens.push({ arquivo: 'treinoextra.zip', sha256: sha256(treino), nome: 'TreinoExtra', versao: versaoApp, licenca: 'GPL-3.0-or-later', url: '' });

// Licencas: as dos terceiros (hash conferido) e a GPL-3.0 do repositorio (CounterStrikeSharp e TreinoExtra)
mkdirSync(join(OUT, 'licencas'), { recursive: true });
for (const [arquivo, hash] of Object.entries(LICENCAS)) {
  const dados = readFileSync(join(LICENCAS_DIR, arquivo));
  if (sha256(dados) !== hash) throw new Error(`licenca ${arquivo} alterada (hash nao confere). Abortando.`);
  writeFileSync(join(OUT, 'licencas', arquivo), dados);
}
writeFileSync(join(OUT, 'licencas', 'GPL-3.0.txt'), readFileSync(join(ROOT, 'LICENSE')));
writeFileSync(join(OUT, 'licencas', 'LEIA-ME.txt'), readFileSync(join(LICENCAS_DIR, 'README.md')));

const manifesto = { versao: versaoApp, itens };
writeFileSync(join(OUT, 'manifesto.json'), `${JSON.stringify(manifesto, null, 2)}\n`);
log(`plugins do servidor prontos em ${OUT}:`);
for (const i of itens) log(`  ${i.arquivo}  ${i.sha256}`);
