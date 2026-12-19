// Impressoes digitais antigas das migracoes (texto inteiro, COM comentarios), de versoes ja distribuidas.
//
// Ate a 1.2.0, a impressao era o SHA-256 do arquivo .sql inteiro. Os arquivos publicados no repositorio
// perderam os comentarios, e o SQL continuou identico, mas a impressao mudou: um app novo recusava abrir
// a biblioteca de quem usa a 1.2.0. Desde entao a impressao e do SQL normalizado (sem comentarios, espacos
// colapsados) e estas impressoes antigas valem como equivalentes. Ao reconhecer uma, o migrate() troca o
// registro pela impressao nova. SQL diferente de verdade continua sendo recusado.
//
// 1.2.0: extraidas do app.asar do instalador 1.2.0 (as 21 conferidas: sem comentarios, SQL identico).
export const CHECKSUMS_EQUIVALENTES: Readonly<Record<number, readonly string[]>> = {
  1: ['1da4431280737386'], // 001_init.sql
  2: ['527b7ad74c4aa658'], // 002_team_score.sql
  3: ['3a9891e8cfecc92a'], // 003_aim_duels_guns_only.sql
  4: ['ad1f3ad9b6a2142a'], // 004_voice_rounds.sql
  5: ['39b85d25981ebc91'], // 005_stored_demo.sql
  6: ['feb86b729f3f58f7'], // 006_hud_data.sql
  7: ['146c5c26e8f07160'], // 007_utility_deep.sql
  8: ['3f662c290893a6cf'], // 008_flash_distance.sql
  9: ['94f599034ea36710'], // 009_event_ids.sql
  10: ['e0a44a519228be21'], // 010_utility_throws.sql
  11: ['8e9148a5dd99cfb9'], // 011_saved_queries.sql
  12: ['ee769412680874c8'], // 012_demo_build.sql
  13: ['76beee2b71a191d5'], // 013_metrics_version.sql
  14: ['9e067bb077318f23'], // 014_hitgroup.sql
  15: ['db2d84e3a858f631'], // 015_round_stats_version.sql
  16: ['100258d40964d328'], // 016_round_states.sql
  17: ['b6c4199618f51656'], // 017_team_color.sql
  18: ['56fb2bedfb598441'], // 018_played_at_source.sql
  19: ['101c41ba93b46d02'], // 019_drop_players_of_interest.sql
  20: ['bcd54a8a128ee20e'], // 020_roster_complete.sql
  21: ['7fba384946d630cc'], // 021_drop_absent_round_rows.sql
};
