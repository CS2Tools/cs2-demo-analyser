// Servidor de Utilitarias (ADR 0014): formatos trocados entre a UI e o processo principal.
import { z } from 'zod';

export const practiceStatusKindSchema = z.enum(['desligado', 'ligando', 'ligado', 'desligando']);
export type PracticeStatusKind = z.infer<typeof practiceStatusKindSchema>;

export const practicePanelSchema = z.object({
  /** o jogador conectado esta vivo */
  vivo: z.boolean(),
  grupos: z.array(z.string()),
  grupoAtivo: z.string().nullable(),
  xray: z.boolean(),
  bhop: z.boolean(),
  autoClear: z.boolean(),
  botsLevamDano: z.boolean(),
  predicao: z.boolean(),
  marcadores: z.boolean(),
  /** 1 = clique esquerdo, 0.5 = os dois, 0 = direito */
  forcaPredicao: z.number(),
  bots: z.number().int(),
  lineups: z.number().int(),
});
export type PracticePanel = z.infer<typeof practicePanelSchema>;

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
  /** estado vivo do plugin para o painel (null com o servidor desligado ou sem resposta) */
  painel: practicePanelSchema.nullable(),
  /** comando para colar no console do jogo */
  conectar: z.string(),
  /** ligou, mas o plugin nunca respondeu: provavel versao nova do CS2 (atualize o servidor) */
  semResposta: z.boolean(),
});
export type PracticeStatus = z.infer<typeof practiceStatusSchema>;

const ARG_PAINEL = z.string().regex(/^[\p{L}\p{N}_.-]{1,64}$/u);

/** Uma acao do painel. O processo principal e o plugin conferem cada uma contra listas fechadas. */
export const practiceCommandSchema = z.object({
  tipo: z.enum(['acao', 'matchzy', 'ajuste', 'mapa', 'chat']),
  nome: z.string().max(64),
  /** chat: o texto vai em args (palavras); demais: argumentos simples */
  args: z.array(z.string().max(200)).max(8).default([]),
}).superRefine((c, ctx) => {
  if (c.tipo !== 'chat' && !c.args.every((a) => ARG_PAINEL.safeParse(a).success)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'argumento invalido' });
  }
});
export type PracticeCommand = z.infer<typeof practiceCommandSchema>;

export const practiceLineupSchema = z.object({
  id: z.number().int(),
  nome: z.string(),
  tipo: z.string(),
  grupos: z.array(z.string()),
});
export type PracticeLineup = z.infer<typeof practiceLineupSchema>;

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
  painel: null,
  conectar: 'connect 127.0.0.1',
  semResposta: false,
};
