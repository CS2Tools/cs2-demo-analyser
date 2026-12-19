import { describe, expect, it } from 'vitest';
import { pastaInstalada } from '../src/practice.js';

describe('retorno do instalador para o app', () => {
  it('le a pasta da ultima linha de resultado', () => {
    expect(pastaInstalada('ruido\nSERVIDOR_INSTALADO {"pasta":"D:\\\\Treino"}\n')).toBe('D:\\Treino');
  });
  it('sem linha, json quebrado ou tipo errado: nada', () => {
    expect(pastaInstalada('')).toBeNull();
    expect(pastaInstalada('SERVIDOR_INSTALADO {quebrado')).toBeNull();
    expect(pastaInstalada('SERVIDOR_INSTALADO {"pasta":1}')).toBeNull();
  });
});
