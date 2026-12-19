// @cs2/practice-server — Servidor de Utilitarias (ADR 0014).
// Unico pacote autorizado a ligar/desligar o servidor dedicado local. Vira um bundle proprio
// (dist/practice-server.js) com regras proprias no independence.test.ts.
export * from './argumentos.js';
export * from './caminhos.js';
export * from './canal.js';
export * from './configuracao.js';
export * from './instalador.js';
export * from './instalacao.js';
export * from './dependencias-node.js';
export * from './processo.js';
export * from './painel.js';
