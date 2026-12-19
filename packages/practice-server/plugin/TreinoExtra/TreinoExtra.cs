// TreinoExtra - comandos extras de treino no estilo NADR, para o servidor local.
// Regras: roda SO no servidor; nao usa rede, nao le/escreve arquivos fora do servidor,
// nao interage com o cliente do jogador alem do que qualquer servidor faz (chat, teleporte, armas).
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Commands;
using CounterStrikeSharp.API.Modules.Utils;

namespace TreinoExtra;

public partial class TreinoExtra : BasePlugin
{
    public override string ModuleName => "TreinoExtra";
    public override string ModuleVersion => "0.3.0";
    public override string ModuleDescription => "Comandos extras de treino (estilo NADR), so no servidor local";

    private readonly Dictionary<ulong, (Vector Pos, QAngle Ang)> _posicoes = new();
    private readonly Dictionary<string, Action<CCSPlayerController, string[]>> _comandos;
    private readonly Random _rng = new();
    private bool _autoClear;
    private bool _bhop;
    private bool _botsLevamDano = true; // prac.cfg do MatchZy: buddha_ignore_bots 1

    private static readonly Dictionary<string, string> AliasArmas = new(StringComparer.OrdinalIgnoreCase)
    {
        ["m4a4"] = "m4a1", ["m4"] = "m4a1", ["m4a1s"] = "m4a1_silencer", ["m4s"] = "m4a1_silencer",
        ["usp"] = "usp_silencer", ["usps"] = "usp_silencer", ["scout"] = "ssg08", ["galil"] = "galilar",
        ["sg553"] = "sg556", ["krieg"] = "sg556", ["cz"] = "cz75a", ["dualies"] = "elite", ["r8"] = "revolver",
        ["molly"] = "molotov", ["inc"] = "incgrenade", ["smoke"] = "smokegrenade", ["flash"] = "flashbang",
        ["he"] = "hegrenade", ["zeus"] = "taser", ["mp5"] = "mp5sd", ["auto"] = "scar20",
    };

    private static readonly HashSet<string> Armas = new(StringComparer.OrdinalIgnoreCase)
    {
        "ak47", "m4a1", "m4a1_silencer", "awp", "famas", "galilar", "aug", "sg556", "ssg08", "scar20", "g3sg1",
        "deagle", "usp_silencer", "hkp2000", "glock", "p250", "fiveseven", "tec9", "cz75a", "revolver", "elite",
        "mp9", "mac10", "mp7", "mp5sd", "ump45", "p90", "bizon", "nova", "xm1014", "mag7", "sawedoff", "m249", "negev",
        "hegrenade", "flashbang", "smokegrenade", "molotov", "incgrenade", "decoy", "taser",
    };

    public TreinoExtra()
    {
        _comandos = new(StringComparer.OrdinalIgnoreCase)
        {
            ["ajuda"] = Ajuda, ["extras"] = Ajuda,
            ["gun"] = Arma, ["arma"] = Arma,
            ["r"] = Renascer, ["respawn"] = Renascer,
            ["savepos"] = SalvarPos, ["goto"] = IrParaPos,
            ["bhop"] = AlternarBhop,
            ["autoclear"] = AlternarAutoClear,
            ["dismiss"] = RemoverBot,
            ["bring"] = (p, a) => TrazerBot(p, false), ["bringaim"] = (p, a) => TrazerBot(p, true),
            ["botgun"] = ArmaDoBot,
            ["kevlar"] = ColeteDoBot, ["armor"] = ColeteDoBot,
            ["botstakedamage"] = AlternarDanoBots,
            ["atspawn"] = (p, a) => SpawnDoTime(p, a, "info_player_terrorist", false),
            ["actspawn"] = (p, a) => SpawnDoTime(p, a, "info_player_counterterrorist", false),
            ["rtspawn"] = (p, a) => SpawnDoTime(p, a, "info_player_terrorist", true),
            ["rctspawn"] = (p, a) => SpawnDoTime(p, a, "info_player_counterterrorist", true),
            ["rspawn"] = (p, a) => SpawnDoTime(p, a, _rng.Next(2) == 0 ? "info_player_terrorist" : "info_player_counterterrorist", true),
        };
        RegistrarComandosMapa();
        RegistrarExtras2();
        RegistrarXray();
        RegistrarReplay();
        RegistrarPreditor();
        RegistrarFinder();
    }

    public override void Load(bool hotReload)
    {
        AddCommandListener("say", AoFalar);
        AddCommandListener("say_team", AoFalar);
        RegisterEventHandler<EventGrenadeThrown>(AoJogarGranada);
        RegisterListener<Listeners.OnMapStart>(_ => _posicoes.Clear());
        RegisterListener<Listeners.OnTick>(EndireitarCorpos);
        CarregarGranadasNoMapa();
        CarregarXray();
        CarregarCanal();
        CarregarCalibracao();
        CarregarReplay();
        CarregarPreditor();
        CarregarVerificacao();
        CarregarFinder();
    }

    public override void Unload(bool hotReload)
    {
        LimparSobrasFinder();
        LimparSobrasPredicao(); // nao deixa desenhos orfaos no mapa ao recarregar/descarregar
        base.Unload(hotReload);
    }

    // ---------- chat ----------

    private HookResult AoFalar(CCSPlayerController? jogador, CommandInfo info)
    {
        if (jogador is not { IsValid: true, IsBot: false }) return HookResult.Continue;
        var msg = info.GetArg(1).Trim();
        if (msg.Length < 2 || msg[0] != '.') return HookResult.Continue;

        var partes = msg[1..].Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (partes.Length == 0 || !_comandos.TryGetValue(partes[0], out var acao)) return HookResult.Continue;

        var args = partes.Skip(1).ToArray();
        Server.NextFrame(() =>
        {
            if (jogador.IsValid) acao(jogador, args);
        });
        return HookResult.Continue;
    }

    private static void Msg(CCSPlayerController p, string texto) =>
        p.PrintToChat($" {ChatColors.Green}[Treino]{ChatColors.Default} {texto}");

    // Referencia segura a uma entidade criada pelo plugin: guarda o handle (indice + numero de serie).
    // Se a entidade ja foi apagada e a vaga reaproveitada por outra, Pegar devolve null em vez da entidade nova.
    private readonly record struct RefEnt(uint Raw)
    {
        public static RefEnt De(CEntityInstance e) => new(e.EntityHandle.Raw);
        public T? Pegar<T>() where T : CEntityInstance
        {
            var h = new CHandle<T>(Raw);
            // confere o numero de serie na propria entidade: vaga reaproveitada = outra entidade = null
            return h.IsValid && h.Value is { IsValid: true } v && v.EntityHandle.Raw == Raw ? v : null;
        }
        public bool Viva => Pegar<CEntityInstance>() != null;
        public void Remover() => Pegar<CEntityInstance>()?.Remove();
    }

    private static CCSPlayerPawn? Pawn(CCSPlayerController p) =>
        p.PlayerPawn.Value is { IsValid: true } pawn ? pawn : null;

    // Teleporta o jogador com a mira exata (inclusive olhando para cima/baixo).
    // O teleporte tambem inclina o CORPO; o vigia EndireitarCorpos (a cada tick) corrige isso,
    // inclusive depois do .loadnade do MatchZy.
    private static void TeleportarJogador(CCSPlayerPawn pawn, Vector pos, QAngle mira) =>
        pawn.Teleport(pos, new QAngle(mira.X, mira.Y, 0), new Vector(0, 0, 0));

    private static void EndireitarCorpos()
    {
        foreach (var p in Utilities.GetPlayers())
        {
            if (!p.IsValid || p.IsBot || !p.PawnIsAlive) continue;
            var pawn = Pawn(p);
            if (pawn?.CBodyComponent?.SceneNode is not { } node) continue;
            var abs = node.AbsRotation;
            if (Math.Abs(abs.X) < 0.5f && Math.Abs(abs.Z) < 0.5f && Math.Abs(node.Rotation.X) < 0.5f) continue;
            var yaw = pawn.EyeAngles.Y;
            abs.X = 0; abs.Y = yaw; abs.Z = 0;
            node.Rotation.X = 0; node.Rotation.Y = yaw; node.Rotation.Z = 0;
            Utilities.SetStateChanged(pawn, "CBaseEntity", "m_CBodyComponent");
        }
    }

    private static Vector Copia(Vector v) => new(v.X, v.Y, v.Z);
    private static QAngle Copia(QAngle a) => new(a.X, a.Y, a.Z);

    // ---------- geral ----------

    private void Ajuda(CCSPlayerController p, string[] a)
    {
        Msg(p, "Extras: .gun <arma>  .r  .savepos  .goto  .bhop  .autoclear  .observeme  .restore  .replay");
        Msg(p, "Bots (mire no bot): .dismiss  .bring  .bringaim  .botgun <arma>  .kevlar  .jump  .botstakedamage  .xray");
        Msg(p, "Spawns c/ angulo: .atspawn N  .actspawn N  .rspawn  .rtspawn  .rctspawn");
        Msg(p, "Granadas no mapa: .mapsave <nome>  .maplist  .mapgo N  .mapdel N  .mapgrenades  (mire no marcador + E)");
        Msg(p, "Preditor: granada na mao + SEGURE E (2 toques = troca modo)  .predforca  .prediction");
        Msg(p, "Finder: .draw [raio] no alvo, depois de onde vai jogar .find [smoke|flash|he|molotov]  .findgo N  .findstop");
        Msg(p, "Grupos:.addtogroup N <grupo>  .removefromgroup N <grupo>  .groups  .loadgroup <grupo|todos>");
    }

    private static string? NomeArma(string[] a)
    {
        if (a.Length == 0) return null;
        var n = a[0].ToLowerInvariant().Replace("weapon_", "");
        if (AliasArmas.TryGetValue(n, out var alias)) n = alias;
        return Armas.Contains(n) ? n : null;
    }

    private void Arma(CCSPlayerController p, string[] a)
    {
        var arma = NomeArma(a);
        if (arma == null) { Msg(p, "Uso: .gun ak47 (ou awp, m4a1s, deagle, smoke...)"); return; }
        if (!p.PawnIsAlive) { Msg(p, "Voce precisa estar vivo."); return; }
        p.GiveNamedItem($"weapon_{arma}");
    }

    private void Renascer(CCSPlayerController p, string[] a)
    {
        if (p.Team is CsTeam.Terrorist or CsTeam.CounterTerrorist) p.Respawn();
        else Msg(p, "Entre num time primeiro (.t ou .ct).");
    }

    private void SalvarPos(CCSPlayerController p, string[] a)
    {
        var pawn = Pawn(p);
        if (pawn?.AbsOrigin == null) return;
        _posicoes[p.SteamID] = (Copia(pawn.AbsOrigin), Copia(pawn.EyeAngles));
        Msg(p, "Posicao salva. Use .goto para voltar.");
    }

    private void IrParaPos(CCSPlayerController p, string[] a)
    {
        var pawn = Pawn(p);
        if (pawn == null) return;
        if (!_posicoes.TryGetValue(p.SteamID, out var s)) { Msg(p, "Nenhuma posicao salva (.savepos)."); return; }
        TeleportarJogador(pawn, s.Pos, s.Ang);
    }

    private void AlternarBhop(CCSPlayerController p, string[] a)
    {
        _bhop = !_bhop;
        var v = _bhop ? 1 : 0;
        Server.ExecuteCommand($"sv_autobunnyhopping {v}; sv_enablebunnyhopping {v}");
        Msg(p, _bhop ? "Bhop automatico LIGADO." : "Bhop automatico DESLIGADO.");
    }

    private void AlternarAutoClear(CCSPlayerController p, string[] a)
    {
        _autoClear = !_autoClear;
        Msg(p, _autoClear ? "Autoclear LIGADO: smokes e molotovs antigos somem quando voce joga outra granada."
                          : "Autoclear DESLIGADO.");
    }

    private HookResult AoJogarGranada(EventGrenadeThrown ev, GameEventInfo info)
    {
        if (!_autoClear) return HookResult.Continue;
        foreach (var s in Utilities.FindAllEntitiesByDesignerName<CSmokeGrenadeProjectile>("smokegrenade_projectile"))
            if (s.IsValid && s.DidSmokeEffect) s.Remove();
        foreach (var f in Utilities.FindAllEntitiesByDesignerName<CInferno>("inferno"))
            if (f.IsValid) f.Remove();
        return HookResult.Continue;
    }

    // ---------- bots ----------

    // Bot mais perto da mira (cone de 15 graus a partir dos olhos do jogador).
    private static CCSPlayerController? BotNaMira(CCSPlayerController p)
    {
        var pawn = Pawn(p);
        if (pawn?.AbsOrigin == null) return null;
        var o = pawn.AbsOrigin;
        double ex = o.X, ey = o.Y, ez = o.Z + 64;
        double pitch = pawn.EyeAngles.X * Math.PI / 180, yaw = pawn.EyeAngles.Y * Math.PI / 180;
        double dx = Math.Cos(pitch) * Math.Cos(yaw), dy = Math.Cos(pitch) * Math.Sin(yaw), dz = -Math.Sin(pitch);

        CCSPlayerController? melhor = null;
        double melhorAng = 15;
        foreach (var b in Utilities.GetPlayers())
        {
            if (!b.IsValid || !b.IsBot || !b.PawnIsAlive) continue;
            var bp = Pawn(b);
            if (bp?.AbsOrigin == null) continue;
            double vx = bp.AbsOrigin.X - ex, vy = bp.AbsOrigin.Y - ey, vz = bp.AbsOrigin.Z + 40 - ez;
            double len = Math.Sqrt(vx * vx + vy * vy + vz * vz);
            if (len < 1) continue;
            double cos = Math.Clamp((vx * dx + vy * dy + vz * dz) / len, -1, 1);
            double ang = Math.Acos(cos) * 180 / Math.PI;
            if (ang < melhorAng) { melhorAng = ang; melhor = b; }
        }
        return melhor;
    }

    private static CCSPlayerController? ExigirBot(CCSPlayerController p)
    {
        var b = BotNaMira(p);
        if (b == null) Msg(p, "Mire num bot.");
        return b;
    }

    private void RemoverBot(CCSPlayerController p, string[] a)
    {
        var b = ExigirBot(p);
        if (b?.UserId == null) return;
        Server.ExecuteCommand($"kickid {b.UserId}");
    }

    private void TrazerBot(CCSPlayerController p, bool comAngulo)
    {
        var b = ExigirBot(p);
        var pawn = Pawn(p);
        var bp = b == null ? null : Pawn(b);
        if (pawn?.AbsOrigin == null || bp == null) return;
        // Bots: so a direcao (sem inclinacao), para o modelo nao ficar torto
        bp.Teleport(Copia(pawn.AbsOrigin), comAngulo ? new QAngle(0, pawn.EyeAngles.Y, 0) : null, new Vector(0, 0, 0));
    }

    private void ArmaDoBot(CCSPlayerController p, string[] a)
    {
        var arma = NomeArma(a);
        if (arma == null) { Msg(p, "Uso: .botgun ak47 (mirando no bot)"); return; }
        var b = ExigirBot(p);
        if (b == null) return;
        b.RemoveWeapons();
        b.GiveNamedItem("weapon_knife");
        b.GiveNamedItem($"weapon_{arma}");
    }

    private void ColeteDoBot(CCSPlayerController p, string[] a)
    {
        var b = ExigirBot(p);
        var bp = b == null ? null : Pawn(b);
        if (bp == null) return;
        var tinha = bp.ArmorValue > 0;
        bp.ArmorValue = tinha ? 0 : 100;
        Utilities.SetStateChanged(bp, "CCSPlayerPawn", "m_ArmorValue");
        if (bp.ItemServices != null)
        {
            new CCSPlayer_ItemServices(bp.ItemServices.Handle).HasHelmet = !tinha;
            Utilities.SetStateChanged(bp, "CBasePlayerPawn", "m_pItemServices");
        }
        Msg(p, tinha ? "Bot sem colete." : "Bot com colete e capacete.");
    }

    private void AlternarDanoBots(CCSPlayerController p, string[] a)
    {
        _botsLevamDano = !_botsLevamDano;
        Server.ExecuteCommand($"buddha_ignore_bots {(_botsLevamDano ? 1 : 0)}");
        Msg(p, _botsLevamDano ? "Bots LEVAM dano." : "Bots NAO levam dano.");
    }

    // ---------- spawns ----------

    private void SpawnDoTime(CCSPlayerController p, string[] a, string classe, bool aleatorio)
    {
        var pawn = Pawn(p);
        if (pawn == null) return;
        var spawns = Utilities.FindAllEntitiesByDesignerName<CBaseEntity>(classe)
            .Where(s => s.IsValid && s.AbsOrigin != null && s.AbsRotation != null)
            .OrderBy(s => s.AbsOrigin!.X).ThenBy(s => s.AbsOrigin!.Y)
            .ToList();
        if (spawns.Count == 0) { Msg(p, "Este mapa nao tem esses spawns."); return; }

        int i;
        if (aleatorio) i = _rng.Next(spawns.Count);
        else if (a.Length > 0 && int.TryParse(a[0], out var n) && n >= 1 && n <= spawns.Count) i = n - 1;
        else { Msg(p, $"Uso: numero de 1 a {spawns.Count}."); return; }

        var s = spawns[i];
        TeleportarJogador(pawn, Copia(s.AbsOrigin!), Copia(s.AbsRotation!));
        Msg(p, $"Spawn {i + 1} de {spawns.Count}.");
    }
}
