// Painel do Servidor de Utilitarias (F6.2): controla o servidor LIGADO em tempo real.
// Cada botao vira um pedido do canal de arquivos; o app e o plugin conferem tudo contra listas fechadas.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Crosshair, Map as MapIcon, MapPin, Send, Settings2, Trash2, TriangleAlert, Users } from 'lucide-react';
import type { PracticeCommand, PracticeLineup, PracticeStatus } from '@cs2/contract';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { transport } from '@/lib/transport';

type Painel = NonNullable<PracticeStatus['painel']>;
type Tipo = PracticeCommand['tipo'];

/** Palavras de um texto livre, so com o que o canal aceita (letras, numeros, _ . -). */
function palavras(texto: string): string[] {
  return texto
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 64))
    .filter(Boolean)
    .slice(0, 8);
}

const ARMAS = ['ak47', 'm4a1', 'm4a1s', 'awp', 'deagle', 'usp', 'glock', 'mp9', 'mac10', 'famas', 'galil', 'ssg08'];
const GRANADAS = ['smoke', 'flash', 'molly', 'inc', 'he', 'decoy'];

interface AjusteDef {
  nome: string;
  tipo: 'alternar' | 'numero';
  min?: number;
  max?: number;
  passo?: number;
}
const AJUSTES: AjusteDef[] = [
  { nome: 'sv_infinite_ammo', tipo: 'numero', min: 0, max: 2, passo: 1 },
  { nome: 'sv_grenade_trajectory_prac_pipreview', tipo: 'alternar' },
  { nome: 'sv_grenade_trajectory_prac_trailtime', tipo: 'numero', min: 0, max: 20, passo: 1 },
  { nome: 'sv_showimpacts', tipo: 'numero', min: 0, max: 3, passo: 1 },
  { nome: 'mp_buy_anywhere', tipo: 'alternar' },
  { nome: 'mp_freezetime', tipo: 'numero', min: 0, max: 60, passo: 1 },
  { nome: 'mp_roundtime_defuse', tipo: 'numero', min: 0, max: 60, passo: 1 },
  { nome: 'host_timescale', tipo: 'numero', min: 0.1, max: 1, passo: 0.1 },
  { nome: 'bot_stop', tipo: 'alternar' },
  { nome: 'bot_crouch', tipo: 'alternar' },
];

export function PracticePanel({ status, onMudou }: { status: PracticeStatus; onMudou: () => void }) {
  const { t } = useTranslation();
  const painel: Painel | null = status.painel;
  const [retorno, setRetorno] = useState<{ ok: boolean; texto: string } | null>(null);
  const [lineups, setLineups] = useState<PracticeLineup[]>([]);
  const [ajustes, setAjustes] = useState<Record<string, string | null>>({});
  const [nomeLineup, setNomeLineup] = useState('');
  const [nomeGrupo, setNomeGrupo] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [spawn, setSpawn] = useState('1');

  const temJogador = status.jogadores.length > 0;

  const recarregarListas = useCallback(async () => {
    try {
      const [l, a] = await Promise.all([
        transport.call('practice.lineups', {}),
        transport.call('practice.settings', {}),
      ]);
      setLineups(l);
      setAjustes(a);
    } catch {
      /* servidor ocupado: tenta de novo no proximo ciclo */
    }
  }, []);

  // lineups e ajustes mudam por acoes no jogo tambem: acompanha quando o numero de lineups muda
  useEffect(() => {
    void recarregarListas();
  }, [recarregarListas, painel?.lineups, status.mapa]);

  const enviar = async (tipo: Tipo, nome: string, args: string[] = [], rotulo?: string) => {
    try {
      const r = await transport.call('practice.command', { tipo, nome, args });
      setRetorno(r.ok ? { ok: true, texto: rotulo ?? t('practiceServer.panel.sent') } : { ok: false, texto: r.erro ?? 'erro' });
    } catch (e) {
      setRetorno({ ok: false, texto: e instanceof Error ? e.message : String(e) });
    }
    onMudou();
    setTimeout(() => void recarregarListas(), 600);
  };
  const acao = (nome: string, args: string[] = []) => void enviar('acao', nome, args);
  const mz = (nome: string, args: string[] = []) => void enviar('matchzy', nome, args);

  const Alternar = ({ ativo, rotulo, onClick }: { ativo: boolean; rotulo: string; onClick: () => void }) => (
    <Button size="sm" variant={ativo ? 'default' : 'outline'} disabled={!temJogador} onClick={onClick}>
      {rotulo}: {ativo ? t('practiceServer.panel.on') : t('practiceServer.panel.off')}
    </Button>
  );
  const B = ({ rotulo, onClick, disabled }: { rotulo: string; onClick: () => void; disabled?: boolean }) => (
    <Button size="sm" variant="outline" disabled={disabled ?? !temJogador} onClick={onClick}>
      {rotulo}
    </Button>
  );
  const Linha = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{titulo}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );

  const forcaRotulo =
    painel?.forcaPredicao === 0.5
      ? t('practiceServer.panel.forceBoth')
      : painel?.forcaPredicao === 0
        ? t('practiceServer.panel.forceRight')
        : t('practiceServer.panel.forceLeft');

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{t('practiceServer.panel.title')}</span>
        <Badge variant="outline">{t('practiceServer.panel.live')}</Badge>
        {!temJogador && <span className="text-xs text-muted-foreground">{t('practiceServer.panel.joinFirst')}</span>}
        {temJogador && painel && !painel.vivo && (
          <span className="text-xs text-muted-foreground">{t('practiceServer.panel.dead')}</span>
        )}
      </div>

      <Tabs defaultValue="granadas">
        <TabsList>
          <TabsTrigger value="granadas">
            <Crosshair /> {t('practiceServer.panel.tabs.grenades')}
          </TabsTrigger>
          <TabsTrigger value="lineups">
            <MapPin /> {t('practiceServer.panel.tabs.lineups')} ({painel?.lineups ?? 0})
          </TabsTrigger>
          <TabsTrigger value="jogador">
            <Users /> {t('practiceServer.panel.tabs.playerBots')}
          </TabsTrigger>
          <TabsTrigger value="servidor">
            <Settings2 /> {t('practiceServer.panel.tabs.server')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="granadas" className="flex flex-col gap-3 pt-2">
          <Linha titulo={t('practiceServer.panel.give')}>
            {GRANADAS.map((g) => (
              <B key={g} rotulo={g} onClick={() => acao('gun', [g])} />
            ))}
          </Linha>
          <Linha titulo={t('practiceServer.panel.throws')}>
            <B rotulo={t('practiceServer.panel.rethrow')} onClick={() => mz('rethrow')} />
            <B rotulo={t('practiceServer.panel.lastPos')} onClick={() => mz('last')} />
            <B rotulo={t('practiceServer.panel.back')} onClick={() => mz('back', ['1'])} />
            <B rotulo={t('practiceServer.panel.replay')} onClick={() => acao('replay')} />
            <B rotulo={t('practiceServer.panel.clear')} onClick={() => mz('clear')} />
            <B rotulo={t('practiceServer.panel.fastforward')} onClick={() => mz('fastforward')} />
            <B rotulo={t('practiceServer.panel.timer')} onClick={() => mz('timer')} />
          </Linha>
          <Linha titulo={t('practiceServer.panel.prediction')}>
            <Alternar
              ativo={painel?.predicao ?? true}
              rotulo={t('practiceServer.panel.predictionLine')}
              onClick={() => acao('prediction')}
            />
            <B rotulo={`${t('practiceServer.panel.force')}: ${forcaRotulo}`} onClick={() => acao('predforca')} />
          </Linha>
          <Linha titulo={t('practiceServer.panel.finder')}>
            <B rotulo={t('practiceServer.panel.markTarget')} onClick={() => acao('draw')} />
            <B rotulo={t('practiceServer.panel.clearTarget')} onClick={() => acao('draw', ['off'])} />
            <B rotulo={t('practiceServer.panel.find')} onClick={() => acao('find')} />
            <B rotulo={t('practiceServer.panel.findGo')} onClick={() => acao('findgo')} />
            <B rotulo={t('practiceServer.panel.findStop')} onClick={() => acao('findstop')} />
          </Linha>
          <Linha titulo={t('practiceServer.panel.view')}>
            <Alternar ativo={painel?.xray ?? false} rotulo="X-ray" onClick={() => acao('xray')} />
            <Alternar ativo={painel?.autoClear ?? false} rotulo={t('practiceServer.panel.autoClear')} onClick={() => acao('autoclear')} />
            <B rotulo={t('practiceServer.panel.noflash')} onClick={() => mz('noflash')} />
          </Linha>
        </TabsContent>

        <TabsContent value="lineups" className="flex flex-col gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="h-8 max-w-xs"
              placeholder={t('practiceServer.panel.lineupName')}
              value={nomeLineup}
              maxLength={60}
              onChange={(e) => setNomeLineup(e.target.value)}
            />
            <Button
              size="sm"
              disabled={!temJogador}
              onClick={() => {
                acao('mapsave', palavras(nomeLineup));
                setNomeLineup('');
              }}
            >
              {t('practiceServer.panel.saveLast')}
            </Button>
            <Alternar
              ativo={painel?.marcadores ?? true}
              rotulo={t('practiceServer.panel.markers')}
              onClick={() => acao('mapgrenades')}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t('practiceServer.panel.saveHint')}</p>

          <Linha titulo={t('practiceServer.panel.groups')}>
            <Button
              size="sm"
              variant={painel?.grupoAtivo ? 'outline' : 'default'}
              disabled={!temJogador}
              onClick={() => acao('loadgroup', ['todos'])}
            >
              {t('practiceServer.panel.allGroups')}
            </Button>
            {(painel?.grupos ?? []).map((g) => (
              <Button
                key={g}
                size="sm"
                variant={painel?.grupoAtivo?.toLowerCase() === g.toLowerCase() ? 'default' : 'outline'}
                disabled={!temJogador}
                onClick={() => acao('loadgroup', [g])}
              >
                {g}
              </Button>
            ))}
            <Input
              className="h-8 w-40"
              placeholder={t('practiceServer.panel.newGroup')}
              value={nomeGrupo}
              maxLength={40}
              onChange={(e) => setNomeGrupo(e.target.value.replace(/\s+/g, '_'))}
            />
          </Linha>

          {lineups.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('practiceServer.panel.noLineups')}</p>
          ) : (
            <div className="flex max-h-72 flex-col divide-y overflow-auto rounded border">
              {lineups.map((l) => (
                <div key={l.id} className="flex items-center gap-2 px-2 py-1.5 text-sm">
                  <span className="w-8 text-xs tabular-nums text-muted-foreground">#{l.id}</span>
                  <span className="flex-1 truncate">{l.nome}</span>
                  <Badge variant="outline">{l.tipo}</Badge>
                  {l.grupos.map((g) => (
                    <Badge key={g} variant="secondary">
                      {g}
                    </Badge>
                  ))}
                  <Button size="sm" variant="outline" disabled={!temJogador} onClick={() => acao('mapgo', [String(l.id)])}>
                    {t('practiceServer.panel.goTo')}
                  </Button>
                  {palavras(nomeGrupo)[0] && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!temJogador}
                      onClick={() => acao('addtogroup', [String(l.id), palavras(nomeGrupo)[0]!])}
                    >
                      + {palavras(nomeGrupo)[0]}
                    </Button>
                  )}
                  {l.grupos.map((g) => (
                    <Button
                      key={`rm-${g}`}
                      size="sm"
                      variant="ghost"
                      disabled={!temJogador}
                      onClick={() => acao('removefromgroup', [String(l.id), g])}
                    >
                      − {g}
                    </Button>
                  ))}
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('practiceServer.panel.delete')}
                    disabled={!temJogador}
                    onClick={() => acao('mapdel', [String(l.id)])}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="jogador" className="flex flex-col gap-3 pt-2">
          <Linha titulo={t('practiceServer.panel.player')}>
            <B rotulo={t('practiceServer.panel.respawn')} onClick={() => acao('r')} />
            <B rotulo={t('practiceServer.panel.savePos')} onClick={() => acao('savepos')} />
            <B rotulo={t('practiceServer.panel.goPos')} onClick={() => acao('goto')} />
            <B rotulo={t('practiceServer.panel.god')} onClick={() => mz('god')} />
            <Alternar ativo={painel?.bhop ?? false} rotulo="Bhop" onClick={() => acao('bhop')} />
          </Linha>
          <Linha titulo={t('practiceServer.panel.weapons')}>
            {ARMAS.map((a) => (
              <B key={a} rotulo={a} onClick={() => acao('gun', [a])} />
            ))}
          </Linha>
          <Linha titulo={t('practiceServer.panel.spawns')}>
            <Input
              className="h-8 w-16"
              inputMode="numeric"
              value={spawn}
              onChange={(e) => setSpawn(e.target.value.replace(/\D/g, '').slice(0, 2))}
            />
            <B rotulo="CT" onClick={() => mz('ctspawn', [spawn || '1'])} />
            <B rotulo="T" onClick={() => mz('tspawn', [spawn || '1'])} />
            <B rotulo={t('practiceServer.panel.randomSpawn')} onClick={() => acao('rspawn')} />
            <B rotulo={t('practiceServer.panel.showSpawns')} onClick={() => mz('showspawns')} />
            <B rotulo={t('practiceServer.panel.hideSpawns')} onClick={() => mz('hidespawns')} />
          </Linha>
          <Linha titulo={`${t('practiceServer.panel.bots')} (${painel?.bots ?? 0})`}>
            <B rotulo={t('practiceServer.panel.addBot')} onClick={() => mz('bot')} />
            <B rotulo={t('practiceServer.panel.crouchBot')} onClick={() => mz('crouchbot')} />
            <B rotulo={t('practiceServer.panel.boost')} onClick={() => mz('boost')} />
            <B rotulo={t('practiceServer.panel.bring')} onClick={() => acao('bring')} />
            <B rotulo={t('practiceServer.panel.botJump')} onClick={() => acao('jump')} />
            <B rotulo={t('practiceServer.panel.removeBots')} onClick={() => mz('nobots')} />
            <Alternar
              ativo={painel?.botsLevamDano ?? true}
              rotulo={t('practiceServer.panel.botsDamage')}
              onClick={() => acao('botstakedamage')}
            />
          </Linha>
          <p className="text-xs text-muted-foreground">{t('practiceServer.panel.aimHint')}</p>
        </TabsContent>

        <TabsContent value="servidor" className="flex flex-col gap-3 pt-2">
          <Linha titulo={t('practiceServer.panel.changeMap')}>
            {status.mapas.map((m) => (
              <Button
                key={m}
                size="sm"
                variant={m === status.mapa ? 'default' : 'outline'}
                disabled={m === status.mapa}
                onClick={() => void enviar('mapa', m, [], t('practiceServer.panel.changingMap', { map: m }))}
              >
                <MapIcon /> {m.replace(/^de_/, '')}
              </Button>
            ))}
          </Linha>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t('practiceServer.panel.settings')}</span>
            <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
              {AJUSTES.map((a) => {
                const atual = ajustes[a.nome];
                const ligado = atual != null && Number(atual) !== 0;
                return (
                  <div key={a.nome} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate" title={a.nome}>
                      {t(`practiceServer.panel.cvars.${a.nome}`)}
                    </span>
                    {a.tipo === 'alternar' ? (
                      <Button
                        size="sm"
                        variant={ligado ? 'default' : 'outline'}
                        onClick={() => void enviar('ajuste', a.nome, [ligado ? '0' : '1'])}
                      >
                        {ligado ? t('practiceServer.panel.on') : t('practiceServer.panel.off')}
                      </Button>
                    ) : (
                      <Input
                        key={`${a.nome}-${atual ?? ''}`}
                        className="h-8 w-24"
                        type="number"
                        min={a.min}
                        max={a.max}
                        step={a.passo}
                        defaultValue={atual ?? ''}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v !== '' && v !== atual) void enviar('ajuste', a.nome, [v]);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <Linha titulo={t('practiceServer.panel.chat')}>
            <Input
              className="h-8 max-w-md flex-1"
              value={mensagem}
              maxLength={200}
              placeholder={t('practiceServer.panel.chatPlaceholder')}
              onChange={(e) => setMensagem(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && mensagem.trim()) {
                  void enviar('chat', 'chat', [mensagem.trim()]);
                  setMensagem('');
                }
              }}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!mensagem.trim()}
              onClick={() => {
                void enviar('chat', 'chat', [mensagem.trim()]);
                setMensagem('');
              }}
            >
              <Send />
            </Button>
          </Linha>
        </TabsContent>
      </Tabs>

      {retorno && (
        <p className={`flex items-center gap-1.5 text-xs ${retorno.ok ? 'text-muted-foreground' : 'text-destructive'}`}>
          {retorno.ok ? <CheckCircle2 className="size-3.5" /> : <TriangleAlert className="size-3.5" />} {retorno.texto}
        </p>
      )}
    </div>
  );
}
