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
  semResposta: false,
};
