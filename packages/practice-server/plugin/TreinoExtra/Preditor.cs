// Preditor de granada: com uma granada na mao e .prediction ligado, SEGURE E para ver onde ela cai.
// Dois toques rapidos no E trocam o modo (normal / pulo). .predforca troca a forca (esquerdo/ambos/direito).
// Como funciona: o servidor calcula a saida da granada pela formula medida (docs/formula-arremesso.md),
// lanca uma granada de TESTE invisivel e acompanha o voo; ela e removida antes de estourar.
using System.Drawing;
using CounterStrikeSharp.API;
using Microsoft.Extensions.Logging;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Utils;

namespace TreinoExtra;

public partial class TreinoExtra
{
    private class Simulacao
    {
        public CBaseCSGrenadeProjectile Granada = null!;
        public string Classe = "";
        public List<Vector> Caminho = new();
        public float Inicio;
        public int TicksParada;
        public float VzAnterior;
        public float Detonacao; // hora (do jogo) em que HE/flash estouram, lida da propria granada
        public Vector VAnterior = new(0, 0, 0);
        public Action<Simulacao, Vector?>? AoTerminar;
        public float Limite = 12f;
        public ulong Dono; // so nas simulacoes da predicao (E): jogador que pediu; 0 = localizador/canal
    }

    private readonly List<Simulacao> _simulacoes = new();
    private readonly Dictionary<ulong, List<RefEnt>> _desenhoPredicao = new();
    private readonly Dictionary<ulong, bool> _simAtiva = new();
    private readonly Dictionary<ulong, int> _modoPred = new();       // 0 normal, 1 pulo
    private readonly Dictionary<ulong, float> _forcaPred = new();    // 1 / 0.5 / 0
    private readonly Dictionary<ulong, float> _ultimoToqueE = new();
    private readonly Dictionary<ulong, PlayerButtons> _botoesPred = new();
    // depois do arremesso real a predicao para ate o jogador soltar o E
    private readonly HashSet<ulong> _predPausada = new();
    private bool _predicao = true;

    private static readonly string[] NomesModo = { "normal", "pulo (jump throw)" };

    private void RegistrarPreditor()
    {
        _comandos["prediction"] = (p, a) =>
        {
            _predicao = !_predicao;
            if (!_predicao) foreach (var k in _desenhoPredicao.Keys.ToList()) LimparDesenho(k);
            Msg(p, _predicao ? "Preditor LIGADO: com a granada na mao, segure E." : "Preditor DESLIGADO.");
        };
        _comandos["predforca"] = (p, a) =>
        {
            var atual = _forcaPred.GetValueOrDefault(p.SteamID, 1f);
            var nova = atual > 0.75f ? 0.5f : atual > 0.25f ? 0f : 1f;
            _forcaPred[p.SteamID] = nova;
            Msg(p, $"Forca do preditor: {Forca(nova)}.");
        };
    }

    private void CarregarPreditor()
    {
        RegisterListener<Listeners.OnTick>(TickPreditor);
        RegisterListener<Listeners.OnTick>(AcompanharSimulacoes);
        RegisterListener<Listeners.OnMapStart>(_ => { _simulacoes.Clear(); _desenhoPredicao.Clear(); _simAtiva.Clear(); _predPausada.Clear(); });
        RegisterEventHandler<EventGrenadeThrown>((e, _) =>
        {
            if (e.Userid is { IsValid: true, IsBot: false } p) PararPredicao(p.SteamID);
            return HookResult.Continue;
        });
        RegisterEventHandler<EventPlayerDisconnect>((e, _) =>
        {
            if (e.Userid is { IsValid: true } p) LimparDesenho(p.SteamID);
            return HookResult.Continue;
        });
        Server.NextFrame(LimparSobrasPredicao); // desenhos que ficaram de uma carga anterior do plugin
    }

    private const string EtiquetaPredicao = "treino_pred";

    // Apaga todo desenho do preditor que estiver no mapa: os etiquetados e as sobras antigas sem etiqueta
    // (linha de espessura 1,5 / "X" de tamanho 64; os marcadores de granada usam 1,0 e o nome do lineup).
    private void LimparSobrasPredicao()
    {
        foreach (var b in Utilities.FindAllEntitiesByDesignerName<CBeam>("beam"))
            if (b.IsValid && (b.Globalname == EtiquetaPredicao || (string.IsNullOrEmpty(b.Globalname) && b.Width == 1.5f))) b.Remove();
        foreach (var t in Utilities.FindAllEntitiesByDesignerName<CPointWorldText>("point_worldtext"))
            if (t.IsValid && (t.Globalname == EtiquetaPredicao || (string.IsNullOrEmpty(t.Globalname) && t.MessageText == "X" && t.FontSize == 64))) t.Remove();
        _desenhoPredicao.Clear();
    }

    // ---------- entrada do jogador ----------

    private static string? ClasseDaArmaNaMao(CCSPlayerPawn pawn) =>
        pawn.WeaponServices?.ActiveWeapon.Value?.DesignerName switch
        {
            "weapon_smokegrenade" => "smokegrenade_projectile",
            "weapon_flashbang" => "flashbang_projectile",
            "weapon_hegrenade" => "hegrenade_projectile",
            "weapon_molotov" or "weapon_incgrenade" => "molotov_projectile",
            "weapon_decoy" => "decoy_projectile",
            _ => null,
        };

    private void TickPreditor()
    {
        if (!_predicao) return;
        var agora = Server.CurrentTime;
        foreach (var p in Utilities.GetPlayers())
        {
            if (!p.IsValid || p.IsBot || !p.PawnIsAlive) continue;
            var pawn = Pawn(p);
            if (pawn == null) continue;
            var classe = ClasseDaArmaNaMao(pawn);
            var b = p.Buttons;
            _botoesPred.TryGetValue(p.SteamID, out var antes);
            _botoesPred[p.SteamID] = b;
            if (_predPausada.Contains(p.SteamID))
            {
                if ((b & PlayerButtons.Use) == 0) _predPausada.Remove(p.SteamID);
                continue;
            }
            if (classe == null) continue;

            var apertouE = (b & PlayerButtons.Use) != 0 && (antes & PlayerButtons.Use) == 0;
            if (apertouE)
            {
                if (agora - _ultimoToqueE.GetValueOrDefault(p.SteamID, -10f) < 0.3f)
                {
                    var m = (_modoPred.GetValueOrDefault(p.SteamID) + 1) % NomesModo.Length;
                    _modoPred[p.SteamID] = m;
                    Msg(p, $"Modo do preditor: {NomesModo[m]}.");
                }
                _ultimoToqueE[p.SteamID] = agora;
            }

            if ((b & PlayerButtons.Use) != 0 && !_simAtiva.GetValueOrDefault(p.SteamID))
                IniciarPredicao(p, pawn, classe);
        }
    }

    // O jogador jogou a granada de verdade: some com as granadas de teste dele e nao lanca outras
    // enquanto o E continuar apertado. A ultima linha desenhada fica, para comparar com o arremesso real.
    private void PararPredicao(ulong steam)
    {
        _predPausada.Add(steam);
        foreach (var s in _simulacoes.Where(s => s.Dono == steam).ToList())
        {
            _simulacoes.Remove(s);
            if (s.Granada.IsValid) s.Granada.Remove();
        }
        _simAtiva[steam] = false;
    }

    // ---------- formula do arremesso ----------

    // pulo = jump throw (soltar no instante do pulo): medido em 9 arremessos, a granada sai 25,9 u mais alta
    // e 0,112 s a frente na direcao do movimento, com velocidade vertical do jogador 218,9.
    // base/velBase: posicao e velocidade no chao (para quem ja esta no ar); sem elas, usa o estado atual.
    private static (Vector Origem, Vector Vel, QAngle Ang) CalcularArremesso(CCSPlayerPawn pawn, float forca, bool pulo,
        Vector? base_ = null, Vector? velBase = null, float? pitchOv = null, float? yawOv = null, float? olhoOv = null)
    {
        var o = base_ ?? pawn.AbsOrigin!;
        var pitch = pitchOv ?? pawn.EyeAngles.X;
        var yaw = yawOv ?? pawn.EyeAngles.Y;
        var pa = (pitch < 0 ? -10 + pitch * 80f / 90f : -10 + pitch * 100f / 90f) * MathF.PI / 180f;
        var ya = yaw * MathF.PI / 180f;
        var fx = MathF.Cos(pa) * MathF.Cos(ya);
        var fy = MathF.Cos(pa) * MathF.Sin(ya);
        var fz = -MathF.Sin(pa);
        var rapidez = 675f * (0.3f + 0.7f * forca);
        var olhoZ = o.Z + (olhoOv ?? pawn.ViewOffset.Z);
        var v = velBase ?? pawn.AbsVelocity;
        var origem = new Vector(o.X + 16 * fx, o.Y + 16 * fy, olhoZ + 16 * fz + (12 * forca - 12));
        if (pulo) origem = new Vector(origem.X + 0.112f * v.X, origem.Y + 0.112f * v.Y, origem.Z + 25.88f);

        var noChao = (pawn.Flags & (uint)PlayerFlags.FL_ONGROUND) != 0;
        float vz = pulo ? 218.9f : noChao ? v.Z : MathF.Min(v.Z, 218.9f);
        var vel = new Vector(fx * rapidez + 1.25f * v.X, fy * rapidez + 1.25f * v.Y, fz * rapidez + 1.25f * vz);
        return (origem, vel, new QAngle(0, yaw, 0));
    }

    private void IniciarPredicao(CCSPlayerController p, CCSPlayerPawn pawn, string classe)
    {
        var pulo = _modoPred.GetValueOrDefault(p.SteamID) == 1;
        var (origem, vel, ang) = CalcularArremesso(pawn, _forcaPred.GetValueOrDefault(p.SteamID, 1f), pulo);
        var steam = p.SteamID;
        _simAtiva[steam] = true;
        var ok = LancarSimulacao(classe, origem, ang, vel, p, (sim, queda) =>
        {
            _simAtiva[steam] = false;
            if (queda != null) DesenharPredicao(steam, sim.Caminho, queda, classe);
        });
        if (!ok) _simAtiva[steam] = false;
        else _simulacoes[^1].Dono = steam;
    }

    // ---------- simulacao com o proprio motor ----------

    private bool LancarSimulacao(string classe, Vector origem, QAngle ang, Vector vel, CCSPlayerController? dono,
        Action<Simulacao, Vector?> aoTerminar, QAngle? giro = null, float limite = 12f)
    {
        // Sem jogador (testes pelo canal), um bot vivo e o dono: a funcao interna espera um dono valido.
        dono ??= Utilities.GetPlayers().FirstOrDefault(b => b.IsValid && b.IsBot && b.PawnIsAlive);
        var pawn = dono == null ? null : Pawn(dono);
        if (pawn == null) return false;
        // Indice do item tem de ser o da granada certa (0 derruba o servidor).
        // A molotov estoura (e pega fogo) no mesmo instante em que toca o chao: no teste ela voa como decoy,
        // que tem o mesmo voo, e o primeiro toque no chao marca onde a molotov estouraria.
        var classeReal = classe == "molotov_projectile" ? "decoy_projectile" : classe;
        ushort item = classeReal switch
        {
            "flashbang_projectile" => 43, "hegrenade_projectile" => 44, "smokegrenade_projectile" => 45, _ => 47,
        };
        var g = new GranadaGravada
        {
            Classe = classeReal, Pos = origem, Ang = ang, Vel = vel, AngVel = giro ?? new QAngle(0, 0, 0), ItemIndex = item,
        };
        var e = CriarGranada(g, dono, pawn, atribuir: false);
        if (e == null) return false;
        e.Globalname = "sim";
        e.Render = Color.FromArgb(0, 255, 255, 255);
        e.RenderMode = RenderMode_t.kRenderTransAlpha;
        Utilities.SetStateChanged(e, "CBaseModelEntity", "m_clrRender");
        var agora = Server.CurrentTime;
        var detonacao = classe switch
        {
            "hegrenade_projectile" or "flashbang_projectile" => e.DetonateTime > agora ? e.DetonateTime : agora + 1.5f,
            "molotov_projectile" => agora + 2.0f, // molotov estoura no ar depois de 2 s (molotov_throw_detonate_time)
            _ => 0f,
        };
        _simulacoes.Add(new Simulacao
        {
            Granada = e, Classe = classe, Inicio = agora, VzAnterior = vel.Z, AoTerminar = aoTerminar, Detonacao = detonacao, Limite = limite,
            VAnterior = new Vector(vel.X, vel.Y, vel.Z),
            Caminho = { new Vector(origem.X, origem.Y, origem.Z) },
        });
        return true;
    }

    private void AcompanharSimulacoes()
    {
        if (_simulacoes.Count == 0) return;
        var agora = Server.CurrentTime;
        foreach (var s in _simulacoes.ToList())
        {
            Vector? fim = null;
            var acabou = false;
            if (!s.Granada.IsValid || agora - s.Inicio > s.Limite) { acabou = true; }
            else
            {
                var pos = s.Granada.AbsOrigin!;
                var v = s.Granada.AbsVelocity;
                if (Server.TickCount % 2 == 0) s.Caminho.Add(new Vector(pos.X, pos.Y, pos.Z));
                var rapidez = MathF.Sqrt(v.X * v.X + v.Y * v.Y + v.Z * v.Z);
                const float tick = 1f / 64f;
                // posicao estimada no instante exato da detonacao (a granada some 1 tick antes)
                Vector NaDetonacao()
                {
                    var dt = MathF.Max(0, s.Detonacao - agora);
                    return new Vector(pos.X + v.X * dt, pos.Y + v.Y * dt, pos.Z + v.Z * dt);
                }

                switch (s.Classe)
                {
                    case "flashbang_projectile":
                    case "hegrenade_projectile":
                        if (agora + 1.5f * tick >= s.Detonacao) { fim = NaDetonacao(); acabou = true; }
                        break;
                    case "molotov_projectile":
                        // Regra do jogo: a molotov estoura ao bater numa superficie pouco inclinada (ate 30 graus,
                        // weapon_molotov_maxdetonateslope); em parede/rampa ingreme ela quica.
                        // Na batida o motor faz v' = 0,45 * (v - 2(v.n)n), entao a normal sai de n ~ v'/0,45 - v.
                        var vc = new Vector(v.X, v.Y, v.Z + 800f * 0.4f / 64f); // tira a gravidade deste tick
                        var antes = MathF.Sqrt(s.VAnterior.X * s.VAnterior.X + s.VAnterior.Y * s.VAnterior.Y + s.VAnterior.Z * s.VAnterior.Z);
                        var depois = MathF.Sqrt(vc.X * vc.X + vc.Y * vc.Y + vc.Z * vc.Z);
                        var batidaNoChao = false;
                        if (antes > 30 && depois < 0.8f * antes)
                        {
                            float nx = vc.X / 0.45f - s.VAnterior.X, ny = vc.Y / 0.45f - s.VAnterior.Y, nz = vc.Z / 0.45f - s.VAnterior.Z;
                            var nn = MathF.Sqrt(nx * nx + ny * ny + nz * nz);
                            batidaNoChao = nn > 1 && nz / nn >= 0.866f;
                        }
                        if (batidaNoChao) { fim = new Vector(pos.X, pos.Y, pos.Z); acabou = true; }
                        else if (agora + 1.5f * tick >= s.Detonacao) { fim = NaDetonacao(); acabou = true; }
                        break;
                    default:
                        // smoke e decoy: quando param
                        s.TicksParada = rapidez < 5 ? s.TicksParada + 1 : 0;
                        if (s.TicksParada >= 3) { fim = new Vector(pos.X, pos.Y, pos.Z); acabou = true; }
                        break;
                }
                s.VzAnterior = v.Z;
                s.VAnterior = new Vector(v.X, v.Y, v.Z);
            }

            if (!acabou) continue;
            _simulacoes.Remove(s);
            if (s.Granada.IsValid) s.Granada.Remove();
            if (fim != null) s.Caminho.Add(fim);
            s.AoTerminar?.Invoke(s, fim);
        }
    }

    // ---------- desenho ----------

    private void LimparDesenho(ulong steam)
    {
        if (!_desenhoPredicao.Remove(steam, out var lista)) return;
        foreach (var e in lista) e.Remover();
    }

    private void DesenharPredicao(ulong steam, List<Vector> caminho, Vector queda, string classe)
    {
        LimparDesenho(steam);
        var lista = new List<RefEnt>();
        var cor = CorDoTipo(classe switch
        {
            "smokegrenade_projectile" => "smoke", "flashbang_projectile" => "flash", "hegrenade_projectile" => "he",
            "molotov_projectile" => "molotov", _ => "decoy",
        });
        var passo = Math.Max(1, caminho.Count / 40); // no maximo ~40 segmentos
        for (var i = passo; i < caminho.Count; i += passo)
            if (CriarLinha(caminho[i - passo], caminho[i], cor) is { } l) lista.Add(RefEnt.De(l));
        if (CriarTexto(new Vector(queda.X, queda.Y, queda.Z + 12), "X", cor, 64) is { } t) lista.Add(RefEnt.De(t));
        _desenhoPredicao[steam] = lista;
    }

    private static CBeam? CriarLinha(Vector de, Vector ate, Color cor)
    {
        var b = Utilities.CreateEntityByName<CBeam>("beam");
        if (b == null) return null;
        b.Render = cor;
        b.Width = 1.5f;
        b.EndWidth = 1.5f;
        b.Teleport(de, new QAngle(0, 0, 0), null);
        b.EndPos.X = ate.X; b.EndPos.Y = ate.Y; b.EndPos.Z = ate.Z;
        b.Globalname = EtiquetaPredicao;
        b.DispatchSpawn();
        return b;
    }

    private static CPointWorldText? CriarTexto(Vector pos, string texto, Color cor, float tamanho)
    {
        var t = Utilities.CreateEntityByName<CPointWorldText>("point_worldtext");
        if (t == null) return null;
        t.MessageText = texto;
        t.Enabled = true;
        t.FontSize = tamanho;
        t.Fullbright = true;
        t.Color = cor;
        t.WorldUnitsPerPx = 0.25f;
        t.JustifyHorizontal = PointWorldTextJustifyHorizontal_t.POINT_WORLD_TEXT_JUSTIFY_HORIZONTAL_CENTER;
        t.JustifyVertical = PointWorldTextJustifyVertical_t.POINT_WORLD_TEXT_JUSTIFY_VERTICAL_CENTER;
        t.ReorientMode = PointWorldTextReorientMode_t.POINT_WORLD_TEXT_REORIENT_AROUND_UP;
        t.Globalname = EtiquetaPredicao;
        t.DispatchSpawn();
        t.Teleport(pos, new QAngle(0, 0, 90), null);
        return t;
    }
}
