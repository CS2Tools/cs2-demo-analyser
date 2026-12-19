// Servidor de Utilitarias (ADR 0014): formatos trocados entre a UI e o processo principal.
import { z } from 'zod';

export const practiceStatusKindSchema = z.enum(['desligado', 'ligando', 'ligado', 'desligando']);
export type PracticeStatusKind = z.infer<typeof practiceStatusKindSchema>;

export const practiceStatusSchema = z.object({
  /** a ponte do servidor existe neste app (so no app de desktop) */
  disponivel: z.boolean(),
  /** pasta escolhida nas configuracoes (null = nunca instalado) */
  pasta: z.string().nullable(),
  /** o executavel do servidor existe nessa pasta */
  instalado: z.boolean(),
  status: practiceStatusKindSchema,
  /** dados do estado.json do plugin, quando o servidor responde */
  mapa: z.string().nullable(),
  jogadores: z.array(z.string()),
  plugin: z.string().nullable(),
  /** mapas do servidor instalado (os da lista conhecida que existem na pasta) */
  mapas: z.array(z.string()),
  /** comando para colar no console do jogo */
  conectar: z.string(),
  /** ligou, mas o plugin nunca respondeu: provavel versao nova do CS2 (atualize o servidor) */
  semResposta: z.boolean(),
});
export type PracticeStatus = z.infer<typeof practiceStatusSchema>;

export const practiceMapSchema = z.string().regex(/^[a-z0-9_]{2,40}$/);

export const PRACTICE_DISPONIVEL_NAO: PracticeStatus = {
  disponivel: false,
  pasta: null,
  instalado: false,
  status: 'desligado',
  mapa: null,
  jogadores: [],
  plugin: null,
  mapas: [],
  conectar: 'connect 127.0.0.1',
  semResposta: false,
};
