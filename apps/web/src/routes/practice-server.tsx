// Pagina "Servidor de Utilitarias" (ADR 0014): instalar, ligar/desligar e entrar no servidor local de treino.
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BookOpen,
  CheckCircle2,
  Server,
  Copy,
  Download,
  HardDrive,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  TriangleAlert,
} from "lucide-react";
import type { PracticeStatus } from "@cs2/contract";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { transport } from "@/lib/transport";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PracticeGuide } from "./practice-guide";
import { PracticePanel } from "./practice-panel";

const INTERVALO_MS = 2000;
/** Com o servidor ligado o painel acompanha em tempo real (o plugin grava o estado a cada 0,5 s). */
const INTERVALO_LIGADO_MS = 600;

function usePracticeStatus() {
  const [status, setStatus] = useState<PracticeStatus | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const atualizar = useCallback(async () => {
    try {
      setStatus(await transport.call("practice.status", {}));
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }, []);
  const ligado = status?.status === "ligado";
  useEffect(() => {
    void atualizar();
    const id = setInterval(
      () => void atualizar(),
      ligado ? INTERVALO_LIGADO_MS : INTERVALO_MS,
    );
    return () => clearInterval(id);
  }, [atualizar, ligado]);
  return { status, setStatus, erro, setErro, atualizar };
}

export function PracticeServerView() {
  const { t } = useTranslation();
  const { status, setStatus, erro, setErro, atualizar } = usePracticeStatus();
  const [mapa, setMapa] = useState("de_mirage");
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (status && status.mapas.length > 0 && !status.mapas.includes(mapa))
      setMapa(status.mapas[0]!);
  }, [status, mapa]);

  if (!status) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const agir = async (fn: () => Promise<PracticeStatus | null | void>) => {
    setOcupado(true);
    setErro(null);
    try {
      const r = await fn();
      if (r) setStatus(r);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
      void atualizar();
    }
  };

  const abrirInstalador = () =>
    agir(async () => {
      await transport.call("practice.openInstaller", {});
    });

  const copiar = () => {
    void navigator.clipboard.writeText(status.conectar).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    });
  };

  const ligado = status.status === "ligado";
  const transitando =
    status.status === "ligando" || status.status === "desligando";

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {t("practiceServer.intro")}
      </p>

      <Tabs defaultValue="servidor">
        <TabsList>
          <TabsTrigger value="servidor">
            <Server /> {t("practiceServer.tabs.server")}
          </TabsTrigger>
          <TabsTrigger value="guia">
            <BookOpen /> {t("practiceServer.tabs.guide")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="guia" className="pt-2">
          <PracticeGuide />
        </TabsContent>
        <TabsContent value="servidor" className="flex flex-col gap-4 pt-2">
          {!status.disponivel && (
            <Alert>
              <TriangleAlert />
              <AlertDescription>
                {t("practiceServer.desktopOnly")}
              </AlertDescription>
            </Alert>
          )}

          {erro && (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertDescription>{erro}</AlertDescription>
            </Alert>
          )}

          {status.disponivel && !status.instalado && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <HardDrive className="size-4" />{" "}
                  {t("practiceServer.notInstalled.title")}
                </CardTitle>
                <CardDescription>
                  {t("practiceServer.notInstalled.size")}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-sm">
                  {t("practiceServer.notInstalled.body")}
                </p>
                {status.pasta && (
                  <Alert>
                    <TriangleAlert />
                    <AlertDescription>
                      {t("practiceServer.notInstalled.folderInvalid", {
                        folder: status.pasta,
                      })}
                    </AlertDescription>
                  </Alert>
                )}
                <div>
                  <Button
                    disabled={ocupado}
                    onClick={() => void abrirInstalador()}
                  >
                    {ocupado ? <Spinner /> : <Download />}{" "}
                    {t("practiceServer.notInstalled.install")}
                  </Button>
                </div>
                {ocupado && (
                  <p className="text-xs text-muted-foreground">
                    {t("practiceServer.installerOpen")}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {status.instalado && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {t("practiceServer.server.title")}
                  <Badge variant={ligado ? "default" : "outline"}>
                    {t(`practiceServer.status.${status.status}`)}
                  </Badge>
                </CardTitle>
                <CardDescription className="truncate font-mono text-xs">
                  {status.pasta}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {status.status === "desligado" && (
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">
                      {t("practiceServer.server.map")}
                    </span>
                    {status.mapas.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        {t("practiceServer.server.noMaps")}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {status.mapas.map((m) => (
                          <Button
                            key={m}
                            size="sm"
                            variant={m === mapa ? "default" : "outline"}
                            onClick={() => setMapa(m)}
                          >
                            {m.replace(/^de_/, "")}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {ligado && (
                  <div className="grid gap-1 text-sm sm:grid-cols-3">
                    <div>
                      <span className="text-muted-foreground">
                        {t("practiceServer.server.currentMap")}:{" "}
                      </span>
                      {status.mapa ?? "—"}
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        {t("practiceServer.server.players")}:{" "}
                      </span>
                      {status.jogadores.length > 0
                        ? status.jogadores.join(", ")
                        : t("practiceServer.server.nobody")}
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        {t("practiceServer.server.plugin")}:{" "}
                      </span>
                      {status.plugin ?? "—"}
                    </div>
                  </div>
                )}

                {(status.status === "ligando" ||
                  (ligado && status.jogadores.length === 0)) && (
                  <Alert>
                    <ShieldAlert />
                    <AlertTitle>
                      {t("practiceServer.firewall.title")}
                    </AlertTitle>
                    <AlertDescription>
                      {t("practiceServer.firewall.body")}
                    </AlertDescription>
                  </Alert>
                )}

                {status.semResposta && (
                  <Alert variant="destructive">
                    <TriangleAlert />
                    <AlertTitle>
                      {t("practiceServer.noResponse.title")}
                    </AlertTitle>
                    <AlertDescription>
                      {t("practiceServer.noResponse.body")}
                    </AlertDescription>
                  </Alert>
                )}

                {ligado && !status.semResposta && (
                  <div className="rounded-lg border p-3">
                    <PracticePanel
                      status={status}
                      onMudou={() => void atualizar()}
                    />
                  </div>
                )}

                {ligado && (
                  <div className="flex flex-col gap-1">
                    <span className="text-sm font-medium">
                      {t("practiceServer.connect.title")}
                    </span>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 rounded bg-muted px-2 py-1.5 font-mono text-xs">
                        {status.conectar}
                      </code>
                      <Button size="sm" variant="outline" onClick={copiar}>
                        {copiado ? <CheckCircle2 /> : <Copy />}{" "}
                        {copiado
                          ? t("practiceServer.connect.copied")
                          : t("practiceServer.connect.copy")}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t("practiceServer.connect.hint")}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {status.status === "desligado" ? (
                    <Button
                      disabled={ocupado || status.mapas.length === 0}
                      onClick={() => setConfirmando(true)}
                    >
                      <Play /> {t("practiceServer.server.start")}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={ocupado || status.status === "desligando"}
                      onClick={() =>
                        void agir(() => transport.call("practice.stop", {}))
                      }
                    >
                      {transitando ? <Spinner /> : <Square />}{" "}
                      {t("practiceServer.server.stop")}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    disabled={ocupado || status.status !== "desligado"}
                    onClick={() => void abrirInstalador()}
                  >
                    <RefreshCw /> {t("practiceServer.server.update")}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("practiceServer.server.updateHint")}
                </p>
                {ocupado && (
                  <p className="text-xs text-muted-foreground">
                    {t("practiceServer.installerOpen")}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4" />{" "}
                {t("practiceInstaller.safety.heading")}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              <ul className="flex list-disc flex-col gap-2 pl-5">
                <li>{t("practiceInstaller.safety.local")}</li>
                <li>{t("practiceInstaller.safety.game")}</li>
                <li>{t("practiceInstaller.safety.network")}</li>
                <li>{t("practiceInstaller.safety.plugins")}</li>
                <li>{t("practiceServer.safety.closesWithApp")}</li>
                <li>{t("practiceServer.firewall.short")}</li>
              </ul>
              <Alert>
                <TriangleAlert />
                <AlertTitle>
                  {t("practiceInstaller.safety.anticheatHeading")}
                </AlertTitle>
                <AlertDescription>
                  {t("practiceInstaller.safety.anticheat")}
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("practiceServer.confirm.title", { map: mapa })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("practiceInstaller.safety.anticheat")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm text-muted-foreground">
            {t("practiceServer.confirm.body")}
          </p>
          <Alert>
            <ShieldAlert />
            <AlertTitle>{t("practiceServer.firewall.title")}</AlertTitle>
            <AlertDescription>
              {t("practiceServer.firewall.short")}
            </AlertDescription>
          </Alert>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmando(false);
                void agir(() => transport.call("practice.start", { mapa }));
              }}
            >
              {t("practiceServer.confirm.start")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
