// Grenade Finder (estilo NADR):
//   .draw [raio]      marca o ALVO onde voce esta agora (circulo no chao). ".draw off" apaga.
//   .find [tipo]      de outro lugar, procura miras que fazem a granada cair no alvo, a partir de onde voce esta.
//                     tipo: smoke | flash | he | molotov (padrao: a granada na mao, ou smoke)
//   .findgo N         volta ao ponto da busca com a mira do resultado N e desenha a trajetoria.
//   .findstop         cancela a busca.
// Como funciona: o servidor lanca granadas de TESTE invisiveis (o mesmo simulador do preditor, ja verificado),
// primeiro numa grade grossa de miras e depois refinando em volta das que chegaram perto. Tudo so no servidor.
using System.Drawing;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Utils;

namespace TreinoExtra;

public partial class TreinoExtra
{
    private class AlvoFinder
    {
        public Vector Pos = new(0, 0, 0);
        public float Raio;
        public List<RefEnt> Desenho = new();
    }

    private class Candidato
    {
        public float Pitch, Yaw, Forca;
        public bool Pulo;
        public float Dist = float.MaxValue; // distancia ao centro do alvo (MaxValue = nao chegou / outro andar)
        public int Margem;                  // quantas miras vizinhas tambem acertam (maior = mais facil)
        public int Grupo = -1;              // indice do pai na fase de refino
    }

    private class Busca
    {
        public ulong Steam;
        public string Classe = "";
        public Vector Pe = new(0, 0, 0);
        public float Olho;
        public Queue<Candidato> Fila = new();
        public List<Candidato> Feitos = new();
        public int Ativas, Total, Fase, AvisoPct;
        public float Inicio;
        public bool Cancelada, Esgotada;
        public int Descartadas;
    }

    private class ResultadoFinder
    {
        public Vector Pe = new(0, 0, 0);
        public float Olho;
        public string Classe = "";
        public List<Candidato> Lista = new();
    }

    private const string EtiquetaFinder = "treino_find";
    private const int LadosCirculo = 20;
    private const int MaxSimultaneas = 48, MaxPorTick = 6; // medido: 32 simultaneas = ~2,3 ms de simulacao por quadro
    private const float PrazoFase1 = 120f, PrazoFase2 = 60f;
    private readonly Dictionary<ulong, AlvoFinder> _alvos = new();
    private readonly Dictionary<ulong, ResultadoFinder> _achados = new();
    private Busca? _busca;

    private void RegistrarFinder()
    {
        _comandos["draw"] = ComandoDraw;
        _comandos["find"] = ComandoFind;
        _comandos["findgo"] = ComandoFindGo;
        _comandos["findstop"] = (p, a) =>
        {
            if (_busca == null || _busca.Steam != p.SteamID) { Msg(p, "Nenhuma busca sua em andamento."); return; }
            _busca.Cancelada = true; _busca.Fila.Clear();
            Msg(p, "Busca cancelada.");
        };
    }

    private void CarregarFinder()
    {
        RegisterListener<Listeners.OnTick>(TickFinder);
        RegisterListener<Listeners.OnMapStart>(_ => { _alvos.Clear(); _achados.Clear(); _busca = null; });
        Server.NextFrame(LimparSobrasFinder);
    }

    private void LimparSobrasFinder()
    {
        foreach (var b in Utilities.FindAllEntitiesByDesignerName<CBeam>("beam"))
            if (b.IsValid && b.Globalname == EtiquetaFinder) b.Remove();
    }

    // ---------- .draw ----------

    private void ComandoDraw(CCSPlayerController p, string[] a)
    {
        var pawn = Pawn(p);
        if (pawn?.AbsOrigin == null) return;
        _alvos.TryGetValue(p.SteamID, out var velho);
        if (a.Length > 0 && a[0].Equals("off", StringComparison.OrdinalIgnoreCase))
        {
            if (velho != null) { foreach (var e in velho.Desenho) e.Remover(); _alvos.Remove(p.SteamID); }
            Msg(p, "Alvo apagado.");
            return;
        }

        var raio = 75f;
        if (a.Length > 0 && float.TryParse(a[0], out var r)) raio = Math.Clamp(r, 20f, 300f);
        var o = new Vector(pawn.AbsOrigin.X, pawn.AbsOrigin.Y, pawn.AbsOrigin.Z); // copia: AbsOrigin muda com o jogador
        var alvo = new AlvoFinder { Pos = o, Raio = raio };

        // O circulo e criado uma vez e depois so MOVIDO: apagar e recriar linhas no CS2 fazia as novas sumirem
        // (a remocao das antigas termina depois e acerta as novas, que ocupam as mesmas vagas).
        var linhas = velho?.Desenho.Select(e => e.Pegar<CBeam>()).ToList() ?? new List<CBeam?>();
        var reaproveita = linhas.Count == LadosCirculo && linhas.All(b => b != null);
        var cor = Color.FromArgb(255, 0, 230, 255);
        for (var i = 0; i < LadosCirculo; i++)
        {
            float a1 = i * 2 * MathF.PI / LadosCirculo, a2 = (i + 1) * 2 * MathF.PI / LadosCirculo;
            var de = new Vector(o.X + raio * MathF.Cos(a1), o.Y + raio * MathF.Sin(a1), o.Z + 3);
            CBeam? b;
            if (reaproveita)
            {
                b = linhas[i]!;
                b.Teleport(de, new QAngle(0, 0, 0), null);
            }
            else
            {
                b = Utilities.CreateEntityByName<CBeam>("beam");
                if (b == null) continue;
                b.Render = cor; b.Width = 2f; b.EndWidth = 2f;
                b.Globalname = EtiquetaFinder;
                b.Teleport(de, new QAngle(0, 0, 0), null);
            }
            b.EndPos.X = o.X + raio * MathF.Cos(a2); b.EndPos.Y = o.Y + raio * MathF.Sin(a2); b.EndPos.Z = o.Z + 3;
            if (reaproveita) Utilities.SetStateChanged(b, "CBeam", "m_vecEndPos");
            else b.DispatchSpawn();
            alvo.Desenho.Add(RefEnt.De(b));
        }
        if (!reaproveita && velho != null) foreach (var e in velho.Desenho) e.Remover(); // sobras incompletas
        _alvos[p.SteamID] = alvo;
        Msg(p, $"Alvo marcado aqui (raio {raio:0}). Va para onde quer jogar, fique PARADO (em pe ou agachado) e digite .find");
    }

    // ---------- .find ----------

    private void ComandoFind(CCSPlayerController p, string[] a)
    {
        var pawn = Pawn(p);
        if (pawn?.AbsOrigin == null || !p.PawnIsAlive) return;
        if (!_alvos.TryGetValue(p.SteamID, out var alvo)) { Msg(p, "Marque o alvo antes: fique onde a granada deve cair e digite .draw"); return; }
        if (_busca != null) { Msg(p, "Ja tem uma busca em andamento. Espere ou use .findstop."); return; }
        if ((pawn.Flags & (uint)PlayerFlags.FL_ONGROUND) == 0) { Msg(p, "Fique no chao para buscar."); return; }

        string classe = (a.Length > 0 ? a[0].ToLowerInvariant() : "") switch
        {
            "smoke" => "smokegrenade_projectile", "flash" => "flashbang_projectile", "he" => "hegrenade_projectile",
            "molotov" or "molo" or "inc" => "molotov_projectile",
            _ => ClasseDaArmaNaMao(pawn) is { } c and not "decoy_projectile" ? c : "smokegrenade_projectile",
        };

        var o = pawn.AbsOrigin;
        float dx = alvo.Pos.X - o.X, dy = alvo.Pos.Y - o.Y;
        var distH = MathF.Sqrt(dx * dx + dy * dy);
        if (distH < alvo.Raio + 50) { Msg(p, "Voce esta em cima do alvo; afaste-se para buscar."); return; }
        if (distH > 4000) { Msg(p, "Alvo longe demais (mais de 4000 unidades)."); return; }

        var rumo = MathF.Atan2(dy, dx) * 180f / MathF.PI;
        var busca = new Busca
        {
            Steam = p.SteamID, Classe = classe, Pe = new Vector(o.X, o.Y, o.Z), Olho = pawn.ViewOffset.Z, Inicio = Server.CurrentTime,
        };
        // Fase 1: grade grossa. Modos: esquerdo parado e jump throw; perto, tambem os dois cliques e o direito.
        var modos = new List<(bool Pulo, float Forca)> { (false, 1f), (true, 1f) };
        if (distH < 1000) { modos.Add((false, 0.5f)); modos.Add((false, 0f)); }
        foreach (var (pulo, forca) in modos)
            for (var dyaw = -8f; dyaw <= 8.01f; dyaw += 2f)
                for (var pitch = -85f; pitch <= 25.01f; pitch += 3f)
                {
                    var c = new Candidato { Pitch = pitch, Yaw = NormalizarYaw(rumo + dyaw), Forca = forca, Pulo = pulo };
                    if (AlcanceSemParedes(pawn, busca, c, alvo.Pos.Z) < 0.6f * distH) { busca.Descartadas++; continue; }
                    busca.Fila.Enqueue(c);
                }
        busca.Total = busca.Fila.Count;
        if (busca.Total == 0) { Msg(p, "Daqui nenhuma mira alcanca o alvo (longe ou alto demais)."); return; }
        _busca = busca;
        Msg(p, $"Buscando {NomeTipo(classe)} de onde voce esta: {busca.Total} miras na 1a fase ({busca.Descartadas} impossiveis descartadas). Ate ~3 min; fique por perto. (.findstop cancela)");
    }

    private void TickFinder()
    {
        var b = _busca;
        if (b == null) return;
        var p = Utilities.GetPlayerFromSteamId(b.Steam);
        if (p is not { IsValid: true } || !p.PawnIsAlive || Pawn(p) == null) { b.Cancelada = true; b.Fila.Clear(); }

        if (!b.Cancelada && !b.Esgotada && b.Fila.Count > 0 && Server.CurrentTime - b.Inicio > (b.Fase == 0 ? PrazoFase1 : PrazoFase2))
        {
            b.Esgotada = true;
            if (p is { IsValid: true }) Msg(p, $"Prazo da fase {b.Fase + 1} acabou: seguindo com as {b.Feitos.Count + b.Ativas} miras ja testadas ({b.Fila.Count} ficaram de fora).");
            b.Fila.Clear();
        }

        // lanca mais simulacoes
        var lancadas = 0;
        while (!b.Cancelada && b.Fila.Count > 0 && b.Ativas < MaxSimultaneas && lancadas < MaxPorTick)
        {
            var c = b.Fila.Dequeue();
            var (origem, vel, ang) = CalcularArremesso(Pawn(p!)!, c.Forca, c.Pulo, b.Pe, new Vector(0, 0, 0), c.Pitch, c.Yaw, b.Olho);
            var ok = LancarSimulacao(b.Classe, origem, ang, vel, p, (_, queda) =>
            {
                b.Ativas--;
                c.Dist = DistanciaAoAlvo(b, queda);
                b.Feitos.Add(c);
            }, limite: 8f);
            if (!ok) { b.Cancelada = true; b.Fila.Clear(); break; }
            b.Ativas++; lancadas++;
        }

        // progresso
        if (!b.Cancelada && p is { IsValid: true } && b.Total > 0)
        {
            var pct = (int)(100f * b.Feitos.Count / b.Total) / 25 * 25;
            if (pct > b.AvisoPct && pct < 100) { b.AvisoPct = pct; Msg(p, $"Busca: fase {b.Fase + 1} de 2, {pct}%..."); }
        }

        if (b.Fila.Count > 0 || b.Ativas > 0) return;
        if (b.Cancelada) { _busca = null; return; }

        if (b.Fase == 0) IniciarRefino(b, p!);
        else TerminarBusca(b, p!);
    }

    private float DistanciaAoAlvo(Busca b, Vector? queda)
    {
        if (queda == null || !_alvos.TryGetValue(b.Steam, out var alvo)) return float.MaxValue;
        float dx = queda.X - alvo.Pos.X, dy = queda.Y - alvo.Pos.Y, dz = queda.Z - alvo.Pos.Z;
        // flash estoura no ar: so conta a distancia no chao. As outras precisam cair no mesmo andar.
        if (b.Classe != "flashbang_projectile" && MathF.Abs(dz) > 80) return float.MaxValue;
        return MathF.Sqrt(dx * dx + dy * dy);
    }

    // Fase 2: em volta das melhores miras da fase 1 (ate 6 regioes diferentes), grade fina de 0,5 grau.
    private void IniciarRefino(Busca b, CCSPlayerController p)
    {
        var raio = _alvos.TryGetValue(b.Steam, out var alvo) ? alvo.Raio : 75f;
        var sementes = new List<Candidato>();
        foreach (var c in b.Feitos.Where(c => c.Dist < raio * 3).OrderBy(c => c.Dist))
        {
            if (sementes.Any(s => s.Pulo == c.Pulo && s.Forca == c.Forca && MathF.Abs(s.Pitch - c.Pitch) < 4 &&
                                  MathF.Abs(DifYaw(s.Yaw, c.Yaw)) < 4)) continue;
            sementes.Add(c);
            if (sementes.Count == 6) break;
        }
        if (sementes.Count == 0)
        {
            _busca = null;
            Msg(p, $"Nenhuma mira chegou perto do alvo daqui ({b.Feitos.Count} testadas). Tente outro lugar, outro tipo, ou aumente o raio (.draw 150).");
            return;
        }
        b.Fase = 1; b.Feitos.Clear(); b.AvisoPct = 0; b.Esgotada = false; b.Inicio = Server.CurrentTime;
        for (var g = 0; g < sementes.Count; g++)
        {
            var s = sementes[g];
            for (var dp = -1.5f; dp <= 1.51f; dp += 0.5f)
                for (var dyw = -1.5f; dyw <= 1.51f; dyw += 0.5f)
                    b.Fila.Enqueue(new Candidato
                    {
                        Pitch = Math.Clamp(s.Pitch + dp, -89f, 89f), Yaw = NormalizarYaw(s.Yaw + dyw), Forca = s.Forca, Pulo = s.Pulo, Grupo = g,
                    });
        }
        b.Total = b.Fila.Count;
        Msg(p, $"Fase 1 pronta: {sementes.Count} regiao(oes) promissora(s). Refinando ({b.Total} miras)...");
    }

    private void TerminarBusca(Busca b, CCSPlayerController p)
    {
        _busca = null;
        var raio = _alvos.TryGetValue(b.Steam, out var alvo) ? alvo.Raio : 75f;
        var acertos = b.Feitos.Where(c => c.Dist <= raio).ToList();
        // margem: quantos vizinhos (ate 0,5 grau) do mesmo grupo tambem acertam -> lineup mais tolerante
        foreach (var c in acertos)
            c.Margem = acertos.Count(o => o.Grupo == c.Grupo && MathF.Abs(o.Pitch - c.Pitch) <= 0.51f && MathF.Abs(DifYaw(o.Yaw, c.Yaw)) <= 0.51f) - 1;

        var lista = new List<Candidato>();
        foreach (var c in acertos.OrderByDescending(c => c.Margem).ThenBy(c => c.Dist))
        {
            if (lista.Any(s => s.Pulo == c.Pulo && s.Forca == c.Forca && MathF.Abs(s.Pitch - c.Pitch) < 2 &&
                               MathF.Abs(DifYaw(s.Yaw, c.Yaw)) < 2)) continue;
            lista.Add(c);
            if (lista.Count == 5) break;
        }
        if (lista.Count == 0)
        {
            Msg(p, "Chegou perto, mas nenhuma mira caiu dentro do circulo. Tente aumentar o raio (.draw 150) ou outro lugar.");
            return;
        }
        _achados[b.Steam] = new ResultadoFinder { Pe = b.Pe, Olho = b.Olho, Classe = b.Classe, Lista = lista };
        Msg(p, $"Achei {lista.Count} lineup(s) de {NomeTipo(b.Classe)} (margem = miras vizinhas que tambem acertam; maior = mais facil):");
        for (var i = 0; i < lista.Count; i++)
        {
            var c = lista[i];
            Msg(p, $"{i + 1}) {ComoJogar(c)} | mira {c.Pitch:0.0} / {c.Yaw:0.0} | {c.Dist:0} do centro | margem {c.Margem}/8");
        }
        Msg(p, "Use .findgo N para ir ate a posicao com a mira certa e ver a trajetoria.");
    }

    // ---------- .findgo ----------

    private void ComandoFindGo(CCSPlayerController p, string[] a)
    {
        var pawn = Pawn(p);
        if (pawn == null || !p.PawnIsAlive) return;
        if (!_achados.TryGetValue(p.SteamID, out var r)) { Msg(p, "Nenhum resultado ainda: use .draw e depois .find"); return; }
        if (a.Length == 0 || !int.TryParse(a[0], out var n) || n < 1 || n > r.Lista.Count) { Msg(p, $"Use .findgo 1 a {r.Lista.Count}"); return; }
        var c = r.Lista[n - 1];
        TeleportarJogador(pawn, r.Pe, new QAngle(c.Pitch, c.Yaw, 0));
        _modoPred[p.SteamID] = c.Pulo ? 1 : 0;   // o preditor (segurar E) passa a mostrar este modo/forca
        _forcaPred[p.SteamID] = c.Forca;
        var steam = p.SteamID;
        var (origem, vel, ang) = CalcularArremesso(pawn, c.Forca, c.Pulo, r.Pe, new Vector(0, 0, 0), c.Pitch, c.Yaw, r.Olho);
        LancarSimulacao(r.Classe, origem, ang, vel, p, (sim, queda) =>
        {
            if (queda != null) DesenharPredicao(steam, sim.Caminho, queda, r.Classe);
        });
        var agachar = r.Olho < 60 ? " AGACHADO," : "";
        Msg(p, $"Lineup {n}:{agachar} {ComoJogar(c)}. Nao mexa a mira e jogue. (mira {c.Pitch:0.0} / {c.Yaw:0.0})");
    }

    // ---------- util ----------

    // Distancia horizontal que a granada percorre ate descer a altura do alvo, sem paredes (gravidade 0,4 x 800).
    // Paredes so encurtam o voo, entao se nem assim chega perto, nao vale testar.
    private static float AlcanceSemParedes(CCSPlayerPawn pawn, Busca b, Candidato c, float alvoZ)
    {
        var (origem, vel, _) = CalcularArremesso(pawn, c.Forca, c.Pulo, b.Pe, new Vector(0, 0, 0), c.Pitch, c.Yaw, b.Olho);
        const float g = 320f;
        var disc = vel.Z * vel.Z + 2 * g * (origem.Z - alvoZ);
        if (disc < 0) return 0; // nem sobe ate a altura do alvo
        var t = (vel.Z + MathF.Sqrt(disc)) / g;
        return MathF.Sqrt(vel.X * vel.X + vel.Y * vel.Y) * t * 1.3f; // +30%: quiques e rolagem depois de cair
    }

    private static string ComoJogar(Candidato c)
    {
        var clique = c.Forca > 0.75f ? "clique esquerdo" : c.Forca > 0.25f ? "os dois cliques" : "clique direito";
        return c.Pulo ? $"jump throw ({clique})" : $"parado, {clique}";
    }

    private static string NomeTipo(string classe) => classe switch
    {
        "smokegrenade_projectile" => "smoke", "flashbang_projectile" => "flash", "hegrenade_projectile" => "HE",
        "molotov_projectile" => "molotov", _ => "granada",
    };

    private static float NormalizarYaw(float y) { while (y > 180) y -= 360; while (y <= -180) y += 360; return y; }
    private static float DifYaw(float a, float b) => NormalizarYaw(a - b);
}
