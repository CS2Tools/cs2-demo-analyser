// Guia de comandos do Servidor de Utilitarias: tutoriais curtos + todos os comandos, com busca.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { CATEGORIAS, COMANDOS_GUIA, TUTORIAIS, type Categoria, type Lingua } from './practice-guide-data';

/** Sem acento e em minusculas, para a busca achar "predicao" em "Predição". */
const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function PracticeGuide() {
  const { t, i18n } = useTranslation();
  const lingua: Lingua = i18n.language.startsWith('pt') ? 'pt' : 'en';
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<Categoria | null>(null);

  const filtrados = useMemo(() => {
    const q = normalizar(busca.trim());
    return COMANDOS_GUIA.filter(
      (c) =>
        (!categoria || c.categoria === categoria) &&
        (!q ||
          normalizar([c.cmd, ...(c.apelidos ?? []), c.texto[lingua], CATEGORIAS[c.categoria][lingua]].join(' ')).includes(q)),
    );
  }, [busca, categoria, lingua]);

  const grupos = (Object.keys(CATEGORIAS) as Categoria[])
    .map((cat) => ({ cat, itens: filtrados.filter((c) => c.categoria === cat) }))
    .filter((g) => g.itens.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="size-4" /> {t('practiceServer.guide.howTo')}
          </CardTitle>
          <CardDescription>{t('practiceServer.guide.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {TUTORIAIS.map((tu) => (
            <div key={tu.titulo.pt} className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{tu.titulo[lingua]}</span>
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
                {tu.passos.map((p) => (
                  <li key={p.pt}>{p[lingua]}</li>
                ))}
              </ol>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('practiceServer.guide.commands', { count: COMANDOS_GUIA.length })}</CardTitle>
          <CardDescription>{t('practiceServer.guide.commandsHint')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder={t('practiceServer.guide.search')}
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant={categoria === null ? 'default' : 'outline'} onClick={() => setCategoria(null)}>
              {t('practiceServer.guide.all')}
            </Button>
            {(Object.keys(CATEGORIAS) as Categoria[]).map((cat) => (
              <Button
                key={cat}
                size="sm"
                variant={categoria === cat ? 'default' : 'outline'}
                onClick={() => setCategoria(categoria === cat ? null : cat)}
              >
                {CATEGORIAS[cat][lingua]}
              </Button>
            ))}
          </div>

          {grupos.length === 0 && <p className="text-sm text-muted-foreground">{t('practiceServer.guide.nothing')}</p>}

          {grupos.map(({ cat, itens }) => (
            <section key={cat} className="flex flex-col gap-1">
              <h3 className="pt-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {CATEGORIAS[cat][lingua]}
              </h3>
              <div className="flex flex-col divide-y rounded border">
                {itens.map((c) => (
                  <div key={c.cmd} className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[14rem_1fr]">
                    <div className="flex flex-wrap items-baseline gap-x-1.5">
                      <code className="font-mono font-medium">{c.cmd}</code>
                      {c.args && <code className="font-mono text-xs text-muted-foreground">{c.args}</code>}
                      {c.apelidos && (
                        <span className="w-full font-mono text-xs text-muted-foreground">{c.apelidos.join('  ')}</span>
                      )}
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span>{c.texto[lingua]}</span>
                      <Badge variant="outline" className="shrink-0">
                        {c.origem}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
