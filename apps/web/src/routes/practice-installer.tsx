// Janela do instalador do Servidor de Utilitarias (ADR 0014). So aparece no processo --practice-installer,
// aberto pelo app em app://cs2/index.html#instalador. Fala com o processo pelo preload (installer.*).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, FolderOpen, HardDrive, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';

interface InfoInstalador {
  idioma: 'pt-BR' | 'en';
  pastaAtual: string | null;
  pastaSugerida: string;
  espacoMinimoBytes: number;
  pluginsOk: boolean;
}
type Verificacao =
  | { ok: true; livre: number | null; atualizacao: boolean }
  | { ok: false; motivo: string; detalhe?: string; livre: number | null };
type Resultado = { ok: true } | { ok: false; codigo: string; motivo?: string; detalhe?: string };
interface Progresso {
  fase: 'preparando' | 'baixando' | 'verificando' | 'aplicando' | 'concluido';
  pct: number;
  baixado: number | null;
  total: number | null;
}
interface PonteInstalador {
  info(): Promise<InfoInstalador>;
  escolher(): Promise<string | null>;
  verificar(pasta: string): Promise<Verificacao>;
  instalar(pasta: string): Promise<Resultado>;
  cancelar(): Promise<void>;
  fechar(): Promise<void>;
}
interface PonteComInstalador {
  installer?: PonteInstalador;
  on(channel: string, cb: (msg: unknown) => void): () => void;
}

function ponte(): PonteComInstalador | null {
  return ((window as unknown as { __cs2Bridge?: PonteComInstalador }).__cs2Bridge ?? null);
}

export function isInstallerWindow(): boolean {
  return window.location.hash === '#instalador' && !!ponte()?.installer;
}

function bytes(n: number, locale: string): string {
  const gb = n / 1024 ** 3;
  return gb >= 1
    ? `${gb.toLocaleString(locale, { maximumFractionDigits: 1 })} GB`
    : `${(n / 1024 ** 2).toLocaleString(locale, { maximumFractionDigits: 0 })} MB`;
}

type Passo = 'porque' | 'seguranca' | 'pasta' | 'baixar' | 'pronto';

export function PracticeInstaller() {
  const { t, i18n } = useTranslation();
  const api = ponte()?.installer ?? null;
  const [info, setInfo] = useState<InfoInstalador | null>(null);
  const [passo, setPasso] = useState<Passo>('porque');
  const [pasta, setPasta] = useState<string | null>(null);
  const [verif, setVerif] = useState<Verificacao | null>(null);
  const [progresso, setProgresso] = useState<Progresso | null>(null);
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState<Resultado | null>(null);

  useEffect(() => {
    if (!api) return;
    void api.info().then(async (i) => {
      if (i.idioma !== i18n.language) await i18n.changeLanguage(i.idioma);
      document.documentElement.lang = i.idioma;
      setInfo(i);
      setPasta(i.pastaSugerida);
    });
    return ponte()?.on('instalador', (msg) => setProgresso(msg as Progresso));
  }, [api, i18n]);

  useEffect(() => {
    if (!api || !pasta) return;
    let vivo = true;
    void api.verificar(pasta).then((v) => vivo && setVerif(v));
    return () => {
      vivo = false;
    };
  }, [api, pasta]);

  if (!api || !info) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const min = bytes(info.espacoMinimoBytes, i18n.language);

  const instalar = async () => {
    if (!pasta) return;
    setErro(null);
    setProgresso(null);
    setRodando(true);
    const r = await api.instalar(pasta);
    setRodando(false);
    if (r.ok) setPasso('pronto');
    else setErro(r);
  };

  const detalheErro = (r: Exclude<Resultado, { ok: true }>) =>
    r.codigo === 'pasta-recusada' && r.motivo
      ? t(`practiceInstaller.folder.reason.${r.motivo}`, { detail: r.detalhe ?? '', min })
      : t(`practiceInstaller.error.${r.codigo}`, { detail: r.detalhe ?? '', defaultValue: r.codigo });

  return (
    <div className="mx-auto flex h-screen max-w-3xl flex-col gap-4 overflow-y-auto p-6">
      <header>
        <h1 className="text-xl font-semibold">{t('practiceInstaller.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('practiceInstaller.subtitle')}</p>
      </header>

      {passo === 'porque' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HardDrive className="size-4" /> {t('practiceInstaller.why.heading')}
            </CardTitle>
            <CardDescription>{t('practiceInstaller.why.size', { min })}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p>{t('practiceInstaller.why.body1')}</p>
            <p>{t('practiceInstaller.why.body2')}</p>
            <p>{t('practiceInstaller.why.body3')}</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => void api.fechar()}>
                {t('practiceInstaller.close')}
              </Button>
              <Button onClick={() => setPasso('seguranca')}>{t('practiceInstaller.next')}</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {passo === 'seguranca' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4" /> {t('practiceInstaller.safety.heading')}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <ul className="flex list-disc flex-col gap-2 pl-5">
              <li>{t('practiceInstaller.safety.local')}</li>
              <li>{t('practiceInstaller.safety.game')}</li>
              <li>{t('practiceInstaller.safety.network')}</li>
              <li>{t('practiceInstaller.safety.plugins')}</li>
            </ul>
            <Alert>
              <TriangleAlert />
              <AlertTitle>{t('practiceInstaller.safety.anticheatHeading')}</AlertTitle>
              <AlertDescription>{t('practiceInstaller.safety.anticheat')}</AlertDescription>
            </Alert>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPasso('porque')}>
                {t('practiceInstaller.back')}
              </Button>
              <Button onClick={() => setPasso('pasta')}>{t('practiceInstaller.safety.agree')}</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {passo === 'pasta' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderOpen className="size-4" /> {t('practiceInstaller.folder.heading')}
            </CardTitle>
            <CardDescription>{t('practiceInstaller.folder.hint')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-muted px-2 py-1.5 text-xs">
                {pasta ?? t('practiceInstaller.folder.none')}
              </code>
              <Button
                variant="outline"
                onClick={() => void api.escolher().then((p) => p && setPasta(p))}
              >
                {t('practiceInstaller.folder.choose')}
              </Button>
            </div>
            {verif && verif.livre !== null && (
              <p className="text-xs text-muted-foreground">
                {t('practiceInstaller.folder.free', { free: bytes(verif.livre, i18n.language) })}
              </p>
            )}
            {verif && !verif.ok && (
              <Alert variant="destructive">
                <TriangleAlert />
                <AlertDescription>
                  {t(`practiceInstaller.folder.reason.${verif.motivo}`, { detail: verif.detalhe ?? '', min })}
                </AlertDescription>
              </Alert>
            )}
            {verif?.ok && verif.atualizacao && (
              <p className="text-sm">{t('practiceInstaller.folder.update')}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPasso('seguranca')}>
                {t('practiceInstaller.back')}
              </Button>
              <Button disabled={!verif?.ok} onClick={() => setPasso('baixar')}>
                {t('practiceInstaller.next')}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {passo === 'baixar' && (
        <Card>
          <CardHeader>
            <CardTitle>{t('practiceInstaller.download.heading')}</CardTitle>
            <CardDescription>{t('practiceInstaller.download.terms')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <code className="truncate rounded bg-muted px-2 py-1.5 text-xs">{pasta}</code>
            {!info.pluginsOk && (
              <Alert variant="destructive">
                <TriangleAlert />
                <AlertDescription>{t('practiceInstaller.noPlugins')}</AlertDescription>
              </Alert>
            )}
            {rodando && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-sm">
                  <span>{t(`practiceInstaller.download.phase.${progresso?.fase ?? 'preparando'}`)}</span>
                  <span className="tabular-nums">{Math.floor(progresso?.pct ?? 0)}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded bg-muted">
                  <div className="h-full bg-primary transition-[width]" style={{ width: `${progresso?.pct ?? 0}%` }} />
                </div>
                {progresso?.baixado != null && progresso.total ? (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {t('practiceInstaller.download.bytes', {
                      done: bytes(progresso.baixado, i18n.language),
                      total: bytes(progresso.total, i18n.language),
                    })}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">{t('practiceInstaller.download.resumeHint')}</p>
              </div>
            )}
            {erro && !erro.ok && (
              <Alert variant="destructive">
                <TriangleAlert />
                <AlertTitle>{t('practiceInstaller.error.heading')}</AlertTitle>
                <AlertDescription>{detalheErro(erro)}</AlertDescription>
              </Alert>
            )}
            <div className="flex justify-end gap-2">
              {rodando ? (
                <Button variant="outline" onClick={() => void api.cancelar()}>
                  {t('practiceInstaller.download.cancel')}
                </Button>
              ) : (
                <>
                  <Button variant="ghost" onClick={() => setPasso('pasta')}>
                    {t('practiceInstaller.back')}
                  </Button>
                  <Button disabled={!info.pluginsOk} onClick={() => void instalar()}>
                    {erro
                      ? t('practiceInstaller.error.retry')
                      : verif?.ok && verif.atualizacao
                        ? t('practiceInstaller.download.startUpdate')
                        : t('practiceInstaller.download.start')}
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {passo === 'pronto' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="size-4" /> {t('practiceInstaller.done.heading')}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p>{t('practiceInstaller.done.body')}</p>
            <Alert>
              <ShieldAlert />
              <AlertDescription>{t('practiceInstaller.done.firewall')}</AlertDescription>
            </Alert>
            <div className="flex justify-end">
              <Button onClick={() => void api.fechar()}>{t('practiceInstaller.close')}</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
