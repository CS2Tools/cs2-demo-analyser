import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checksum, DuckDb, migrate, normalizeSql } from '../src/index.js';
import { CHECKSUMS_EQUIVALENTES } from '../src/migration-checksums.js';

const SCHEMA = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'src', 'schema');
const sha16 = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 16);

describe('impressao digital das migracoes', () => {
  it('comentarios e formatacao nao mudam a impressao', () => {
    const a = 'CREATE TABLE t (\n  x INTEGER, -- comentario; com ponto e virgula\n  y VARCHAR\n);';
    const b = '-- cabecalho novo\nCREATE TABLE t ( /* bloco */ x INTEGER,\n\n\ty VARCHAR );\n';
    expect(normalizeSql(a)).toBe('CREATE TABLE t ( x INTEGER, y VARCHAR );');
    expect(checksum(a)).toBe(checksum(b));
  });

  it('o conteudo de strings e preservado (espacos, -- e /* dentro de aspas)', () => {
    const a = "INSERT INTO t VALUES ('a  b -- nao e comentario /* nem isto */', 'it''s');";
    expect(normalizeSql(a)).toBe(a);
    expect(checksum(a)).not.toBe(checksum("INSERT INTO t VALUES ('a b', 'it''s');"));
  });

  it('SQL diferente de verdade muda a impressao', () => {
    expect(checksum('CREATE TABLE t (x INTEGER);')).not.toBe(checksum('CREATE TABLE t (x BIGINT);'));
  });

  it('ha impressao da 1.2.0 para todas as migracoes ate a 21', () => {
    for (let v = 1; v <= 21; v++) expect(CHECKSUMS_EQUIVALENTES[v]?.length, `migracao ${v}`).toBeGreaterThan(0);
  });
});

describe('biblioteca criada por versao antiga', () => {
  let dir: string;
  let db: DuckDb;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'cs2db-'));
    db = await DuckDb.open(join(dir, 'test.duckdb'));
  });
  afterEach(async () => {
    await db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const gravadas = async () =>
    new Map((await db.query<{ version: number; checksum: string }>('SELECT version, checksum FROM schema_migrations')).map((r) => [Number(r.version), r.checksum]));

  it('impressao da 1.2.0 (arquivo com comentarios): abre e atualiza o registro', async () => {
    await migrate(db);
    await db.exec('UPDATE schema_migrations SET checksum = ? WHERE version = 1', [CHECKSUMS_EQUIVALENTES[1]![0]!]);
    const r = await migrate(db);
    expect(r.applied).toEqual([]);
    expect((await gravadas()).get(1)).toBe(checksum(readFileSync(join(SCHEMA, '001_init.sql'), 'utf8')));
  });

  it('impressao do texto inteiro do arquivo atual (formato antigo): abre e atualiza', async () => {
    await migrate(db);
    const texto = readFileSync(join(SCHEMA, '002_team_score.sql'), 'utf8');
    await db.exec('UPDATE schema_migrations SET checksum = ? WHERE version = 2', [sha16(texto)]);
    await migrate(db);
    expect((await gravadas()).get(2)).toBe(checksum(texto));
  });

  it('impressao desconhecida continua sendo recusada', async () => {
    await migrate(db);
    await db.exec("UPDATE schema_migrations SET checksum = 'deadbeefdeadbeef' WHERE version = 3");
    await expect(migrate(db)).rejects.toThrow(/migracao 3 .* mudou depois de aplicada/);
  });
});
