import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');

const GAME_TARGETING: [string, RegExp][] = [
  ['pasta da Steam', /steamapps/i],
  ['pasta do jogo', /counter-strike global offensive/i],
  ['processo do jogo', /\b(cs2|csgo)\.exe\b/i],
  ['protocolo da Steam', /steam:\/\//i],
  ['registro da Valve/Steam', /software\\+(valve|wow6432node\\+valve)/i],
  ['configuracao da Steam', /\b(libraryfolders\.vdf|gameinfo\.gi)\b/i],
];

const SOURCE_ONLY: [string, RegExp][] = [
  ['acesso a processo', /\b(OpenProcess|ReadProcessMemory|WriteProcessMemory|CreateRemoteThread|VirtualAllocEx)\b/],
  ['pacote do jogo', /\.vpk\b/i],
  ['caminho da Steam no registro', /\bSteamPath\b/],
];

// ADR 0014: o servidor de utilitarias vive SO em packages/practice-server (e no bundle
// dist/practice-server.js). La, o executavel do servidor e os arquivos DELE sao permitidos;
// o resto continua proibido, mais enumeracao de processos, parametro inseguro e RCON.
const PRACTICE_DIR = join('packages', 'practice-server');
const PRACTICE_BUNDLE = 'practice-server.js';
const SERVER_EXE = /game[\\/]+bin[\\/]+win64[\\/]+cs2\.exe/gi;

const PRACTICE_RULES: [string, RegExp][] = [
  ['pasta da Steam', /steamapps/i],
  ['pasta do jogo', /counter-strike global offensive/i],
  ['protocolo da Steam', /steam:\/\//i],
  ['registro da Valve/Steam', /software\\+(valve|wow6432node\\+valve)/i],
  ['configuracao da Steam', /\blibraryfolders\.vdf\b/i],
];
const PRACTICE_SOURCE_ONLY: [string, RegExp][] = [
  ['acesso a processo', /\b(OpenProcess|ReadProcessMemory|WriteProcessMemory|CreateRemoteThread|VirtualAllocEx)\b/],
  ['caminho da Steam no registro', /\bSteamPath\b/],
  ['enumeracao de processos', /\b(tasklist|Get-Process|wmic|EnumProcesses|CreateToolhelp32Snapshot|ps-list|find-process)\b/i],
];
const PRACTICE_SRC_ONLY: [string, RegExp][] = [
  ['parametro inseguro', /-insecure/i],
  ['RCON', /rcon_password\s+"[^"]+"|\+rcon/i],
];

/** Processo do jogo, exceto o executavel do servidor no caminho relativo permitido. */
function gameProcessOutsideServerExe(text: string): boolean {
  return /\b(cs2|csgo)\.exe\b/i.test(text.replace(SERVER_EXE, ''));
}

const SELF = basename(fileURLToPath(import.meta.url));

function walk(dir: string, exts: RegExp, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name === 'release') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, out);
    else if (exts.test(e.name)) out.push(p);
  }
  return out;
}

function practiceViolations(files: string[], rules: [string, RegExp][], binary = false): string[] {
  const found = violations(files, rules, binary);
  for (const f of files) {
    if (gameProcessOutsideServerExe(readFileSync(f, binary ? 'latin1' : 'utf8'))) {
      found.push(`${relative(ROOT, f)}: processo do jogo fora de game/bin/win64/cs2.exe`);
    }
  }
  return found;
}

function violations(files: string[], rules: [string, RegExp][], binary = false): string[] {
  const found: string[] = [];
  for (const f of files) {
    if (basename(f) === SELF) continue;
    const text = readFileSync(f, binary ? 'latin1' : 'utf8');
    for (const [label, re] of rules) {
      if (re.test(text)) found.push(`${relative(ROOT, f)}: ${label} (${re})`);
    }
  }
  return found;
}

describe('independencia do CS2', () => {
  const sources = [
    ...walk(join(ROOT, 'apps'), /\.(ts|tsx|mjs|js|html)$/),
    ...walk(join(ROOT, 'packages'), /\.(ts|tsx|mjs|js|sql|cs)$/),
    // ^ .cs: o plugin do servidor (packages/practice-server/plugin) tambem passa pelas regras
    ...walk(join(ROOT, 'scripts'), /\.(ts|mjs|js)$/),
  ];

  it('o teste enxerga o codigo de verdade', () => {

    expect(sources.length).toBeGreaterThan(80);
  });

  const isPractice = (f: string) => relative(ROOT, f).startsWith(PRACTICE_DIR);

  it('nenhum codigo-fonte aponta para o jogo, a Steam ou outro processo', () => {
    const general = sources.filter((f) => !isPractice(f));
    expect(violations(general, [...GAME_TARGETING, ...SOURCE_ONLY])).toEqual([]);
  });

  it('o pacote do servidor de utilitarias segue as regras proprias (ADR 0014)', () => {
    const practice = sources.filter(isPractice);
    expect(practice.length).toBeGreaterThan(0);
    expect(practiceViolations(practice, [...PRACTICE_RULES, ...PRACTICE_SOURCE_ONLY])).toEqual([]);
    const practiceSrc = practice.filter((f) => relative(ROOT, f).startsWith(join(PRACTICE_DIR, 'src')));
    expect(violations(practiceSrc, PRACTICE_SRC_ONLY)).toEqual([]);
  });

  it('as travas do pacote pegam uma violacao plantada', () => {
    const plant = (text: string) =>
      [...PRACTICE_RULES, ...PRACTICE_SOURCE_ONLY, ...PRACTICE_SRC_ONLY].some(([, re]) => re.test(text)) ||
      gameProcessOutsideServerExe(text);
    expect(plant("spawn('C:/x/game/bin/win64/cs2.exe')")).toBe(false);
    expect(plant("spawn('cs2.exe')")).toBe(true);
    expect(plant("exec('tasklist')")).toBe(true);
    expect(plant("args.push('-insecure')")).toBe(true);
    expect(plant("join(lib, 'steamapps')")).toBe(true);
  });

  it('nenhuma dependencia le arquivos do jogo ou fala com a Steam', () => {
    const manifests = [
      join(ROOT, 'package.json'),
      ...readdirSync(join(ROOT, 'apps')).map((a) => join(ROOT, 'apps', a, 'package.json')),
      ...readdirSync(join(ROOT, 'packages')).map((p) => join(ROOT, 'packages', p, 'package.json')),
    ].filter(existsSync);
    const bad: string[] = [];
    for (const m of manifests) {
      const pkg = JSON.parse(readFileSync(m, 'utf8')) as Record<string, Record<string, string> | undefined>;
      for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        for (const name of Object.keys(pkg[field] ?? {})) {
          if (/vpk|steam|valve|vdf|memoryjs|ffi-napi|node-ffi|process-memory/i.test(name)) {
            bad.push(`${relative(ROOT, m)}: ${name}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('bundles e binarios distribuidos nao apontam para o jogo', () => {
    const shipped: string[] = [];
    const practiceShipped: string[] = [];
    const dist = join(ROOT, 'apps', 'desktop', 'dist');
    if (existsSync(dist)) {
      for (const f of readdirSync(dist)) {
        if (!f.endsWith('.js')) continue;
        (f === PRACTICE_BUNDLE ? practiceShipped : shipped).push(join(dist, f));
      }
      const web = join(dist, 'web', 'assets');
      if (existsSync(web)) for (const f of readdirSync(web)) shipped.push(join(web, f));
    }
    const natives = [
      join(ROOT, 'vendor', 'csgo-voice-extractor', 'win32-x64'),
      join(ROOT, 'node_modules', '@laihoe', 'demoparser2-win32-x64-msvc'),
      join(ROOT, 'node_modules', '@duckdb', 'node-bindings-win32-x64'),
    ];
    for (const d of natives) {
      if (!existsSync(d)) continue;
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (/\.(exe|dll|node)$/i.test(f) && statSync(p).size > 0) shipped.push(p);
      }
    }
    expect(violations(shipped, GAME_TARGETING, true)).toEqual([]);
    expect(practiceViolations(practiceShipped, PRACTICE_RULES, true)).toEqual([]);
  });

  it('as DLLs da Valve exigidas pelo extrator de voz sao vazias', () => {

    const dir = join(ROOT, 'vendor', 'csgo-voice-extractor', 'win32-x64');
    for (const dll of ['tier0.dll', 'vaudio_celt.dll']) {
      const p = join(dir, dll);
      if (existsSync(p)) expect(statSync(p).size, dll).toBe(0);
    }
  });
});
