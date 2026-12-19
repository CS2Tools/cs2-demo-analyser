// Regras do instalador do servidor (ADR 0014, secao 1). Roda SO no processo do instalador, o unico
// com rede, e so para a Valve. Aqui ficam as partes puras e testaveis; a janela e o download ficam no app.
import { createHash } from 'node:crypto';
import { win32 } from 'node:path';
import { pastaServidor } from './caminhos.js';

/** Unicos enderecos que o instalador pode acessar. O SteamCMD faz a propria rede, so com a Valve. */
export const HOSTS_PERMITIDOS = ['steamcdn-a.akamaihd.net'] as const;

export const URL_STEAMCMD = 'https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip';

/** App id do servidor dedicado (o mesmo do jogo; o login anonimo so baixa o servidor). */
export const APP_ID_SERVIDOR = '730';

export function urlPermitida(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (HOSTS_PERMITIDOS as readonly string[]).includes(u.hostname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** O SteamCMD fica dentro da pasta do servidor: remover o servidor remove tudo. */
export function pastaSteamcmd(pasta: string): string {
  return win32.join(pasta, 'steamcmd');
}

export function executavelSteamcmd(pasta: string): string {
  return win32.join(pastaSteamcmd(pasta), 'steamcmd.exe');
}

/**
 * Log do proprio SteamCMD, dentro da pasta do servidor. Ele grava o progresso a cada ~2 s; a saida
 * padrao, quando vai para outro programa, chega em blocos (a barra pulava de 0% para 14%).
 */
export function logDoSteamcmd(pasta: string): string {
  return win32.join(pastaSteamcmd(pasta), 'logs', 'console_log.txt');
}

export function argumentosSteamcmd(pasta: string): string[] {
  return ['+force_install_dir', pastaServidor(pasta), '+login', 'anonymous', '+app_update', APP_ID_SERVIDOR, 'validate', '+quit'];
}

export type FaseInstalacao = 'preparando' | 'baixando' | 'verificando' | 'aplicando' | 'concluido';

export interface Progresso {
  fase: FaseInstalacao;
  /** 0 a 100 */
  pct: number;
  baixado: number | null;
  total: number | null;
}

/** Le uma linha da saida do SteamCMD, ex.: "Update state (0x61) downloading, progress: 45.12 (31222 / 69000)". */
export function lerProgressoSteamcmd(linha: string): Progresso | null {
  const m = /Update state \(0x[0-9a-f]+\) ([a-z ,]+?), progress: ([\d.]+) \((\d+) \/ (\d+)\)/i.exec(linha);
  if (!m) return null;
  const estado = m[1]!.toLowerCase();
  const fase: FaseInstalacao = estado.includes('verif') ? 'verificando' : estado.includes('download') ? 'baixando' : 'preparando';
  return { fase, pct: Math.min(100, Number(m[2])), baixado: Number(m[3]), total: Number(m[4]) };
}

/** O SteamCMD as vezes sai com codigo 7 mesmo instalado; vale a frase de sucesso. */
export function steamcmdConcluiu(saida: string): boolean {
  return new RegExp(`Success! App '${APP_ID_SERVIDOR}' (fully installed|already up to date)`, 'i').test(saida);
}

/**
 * Confere a assinatura digital do steamcmd.exe antes de rodar. Recebe a saida JSON de
 * Get-AuthenticodeSignature (Status e Subject do certificado).
 */
export function assinaturaDaValve(saidaJson: string): boolean {
  try {
    const r = JSON.parse(saidaJson) as { Status?: unknown; Subject?: unknown };
    return (r.Status === 0 || r.Status === 'Valid') && typeof r.Subject === 'string' && /\bO=Valve\b/i.test(r.Subject);
  } catch {
    return false;
  }
}

/** Comando (PowerShell) que imprime Status e Subject da assinatura de um arquivo, em JSON. */
export function comandoAssinatura(arquivo: string): string[] {
  const seguro = arquivo.replaceAll("'", "''");
  return [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `$s = Get-AuthenticodeSignature -LiteralPath '${seguro}'; ` +
      `[pscustomobject]@{ Status = [string]$s.Status; Subject = [string]$s.SignerCertificate.Subject } | ConvertTo-Json -Compress`,
  ];
}

/** Um plugin embutido no app: arquivo e SHA-256 esperado (fixados no build). */
export interface PluginEmbutido {
  arquivo: string;
  sha256: string;
}

export function sha256(dados: Uint8Array): string {
  return createHash('sha256').update(dados).digest('hex');
}

/** Lista os plugins cujo conteudo nao bate com o hash fixado (vazio = todos conferem). */
export function pluginsAlterados(lista: PluginEmbutido[], ler: (arquivo: string) => Uint8Array | null): string[] {
  return lista.filter((p) => {
    const dados = ler(p.arquivo);
    return !dados || sha256(dados) !== p.sha256.toLowerCase();
  }).map((p) => p.arquivo);
}
