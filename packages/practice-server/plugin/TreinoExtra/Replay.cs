// .replay - um bot refaz o caminho do seu ultimo arremesso e solta a MESMA granada
// (mesma posicao, angulo e velocidade iniciais). O bot e movido tick a tick (pode "deslizar").
// A granada e criada pelas funcoes internas do servidor descritas no gamedata do MatchZy;
// se elas nao existirem neste build, usa a criacao normal de entidade.
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Memory;
using CounterStrikeSharp.API.Modules.Memory.DynamicFunctions;
using CounterStrikeSharp.API.Modules.Utils;

namespace TreinoExtra;

public partial class TreinoExtra
{
    private record struct Quadro(int Tick, Vector Pos, QAngle Ang, Vector Vel, bool NoChao);

    private class GranadaGravada
    {
        public string Classe = "";
        public Vector Pos = new(0, 0, 0);
        public QAngle Ang = new(0, 0, 0);
        public Vector Vel = new(0, 0, 0);
        public QAngle AngVel = new(0, 0, 0);
        public ushort ItemIndex;
    }

    private class Replay
    {
        public List<Quadro> Quadros = new();
        public int TickArremesso;
        public GranadaGravada Granada = new();
    }

    private const int TicksGuardados = 64 * 8;
    private readonly Dictionary<ulong, LinkedList<Quadro>> _historico = new();
    private readonly Dictionary<ulong, Replay> _ultimoReplay = new();
    private (CCSPlayerController Bot, Replay R, int Indice, bool Soltou)? _tocando;

    private void RegistrarReplay() => _comandos["replay"] = TocarReplay;

    private void CarregarReplay()
    {
        RegisterListener<Listeners.OnTick>(GravarQuadros);
        RegisterListener<Listeners.OnTick>(AvancarReplay);
        RegisterListener<Listeners.OnEntitySpawned>(ent =>
        {
            if (!ent.DesignerName.EndsWith("_projectile")) return;
            var proj = new CBaseCSGrenadeProjectile(ent.Handle);
            Server.NextFrame(() => GuardarArremesso(proj, ent.DesignerName));
        });
        RegisterListener<Listeners.OnMapStart>(_ => { _historico.Clear(); _ultimoReplay.Clear(); _tocando = null; });
    }

    private void GravarQuadros()
    {
        var tick = Server.TickCount;
        foreach (var p in Utilities.GetPlayers())
        {
            if (!p.IsValid || p.IsBot || !p.PawnIsAlive) continue;
            var pawn = Pawn(p);
            if (pawn?.AbsOrigin == null) continue;
            if (!_historico.TryGetValue(p.SteamID, out var h)) _historico[p.SteamID] = h = new LinkedList<Quadro>();
            h.AddLast(new Quadro(tick, Copia(pawn.AbsOrigin), Copia(pawn.EyeAngles), Copia(pawn.AbsVelocity),
                (pawn.Flags & (uint)PlayerFlags.FL_ONGROUND) != 0));
            while (h.Count > TicksGuardados) h.RemoveFirst();
        }
    }

    private void GuardarArremesso(CBaseCSGrenadeProjectile proj, string classe)
    {
        if (!proj.IsValid || proj.Globalname is "custom" or "sim") return; // ignora rethrow/replay/simulacao
        if (proj.Thrower.Value is not { IsValid: true } pawn) return;
        var dono = pawn.Controller.Value?.As<CCSPlayerController>();
        if (dono is not { IsValid: true, IsBot: false }) return;

        var g = new GranadaGravada
        {
            Classe = classe,
            Pos = Copia(proj.InitialPosition),
            Ang = Copia(proj.AbsRotation ?? new QAngle(0, 0, 0)),
            Vel = Copia(proj.InitialVelocity),
            AngVel = Copia(proj.AngVelocity),
            ItemIndex = proj.ItemIndex,
        };
        var steam = dono.SteamID;
        var tickArremesso = Server.TickCount - 1;
        // Espera meio segundo para guardar tambem o que acontece logo depois do arremesso.
        AddTimer(0.5f, () =>
        {
            if (!_historico.TryGetValue(steam, out var h) || h.Count == 0) return;
            var lista = h.ToList();
            var iArr = lista.FindLastIndex(q => q.Tick <= tickArremesso);
            if (iArr < 0) return;
            // Volta ate o jogador ter ficado parado no chao (no maximo 4 s).
            var inicio = iArr;
            while (inicio > 0 && iArr - inicio < 64 * 4)
            {
                var q = lista[inicio];
                var parado = q.NoChao && Math.Sqrt(q.Vel.X * q.Vel.X + q.Vel.Y * q.Vel.Y) < 5;
                if (parado && iArr - inicio > 16) break;
                inicio--;
            }
            inicio = Math.Max(0, inicio - 16);
            _ultimoReplay[steam] = new Replay
            {
                Quadros = lista.GetRange(inicio, lista.Count - inicio),
                TickArremesso = tickArremesso,
                Granada = g,
            };
        });
    }

    private void TocarReplay(CCSPlayerController p, string[] a)
    {
        if (!_ultimoReplay.TryGetValue(p.SteamID, out var r)) { Msg(p, "Jogue uma granada primeiro (e espere meio segundo)."); return; }
        var bot = BotNaMira(p) ?? Utilities.GetPlayers().FirstOrDefault(b => b.IsValid && b.IsBot && b.PawnIsAlive);
        if (bot == null) { Msg(p, "Crie um bot com .bot primeiro."); return; }
        // O bot segura a mesma granada durante o caminho (comando processado so no servidor).
        var arma = ArmaDaGranada(r.Granada);
        if (arma != null)
        {
            bot.RemoveItemByDesignerName(arma, true);
            bot.GiveNamedItem(arma);
            Server.NextFrame(() => { if (bot.IsValid) bot.ExecuteClientCommandFromServer($"use {arma}"); });
        }
        _tocando = (bot, r, 0, false);
        Msg(p, $"Replay com {bot.PlayerName}: {r.Quadros.Count / 64.0:0.0} s.");
    }

    // Arma da granada pelo indice do item: 43 flash, 44 HE, 45 smoke, 46 molotov, 47 decoy, 48 incendiaria.
    private static string? ArmaDaGranada(GranadaGravada g) => g.ItemIndex switch
    {
        43 => "weapon_flashbang",
        44 => "weapon_hegrenade",
        45 => "weapon_smokegrenade",
        46 => "weapon_molotov",
        47 => "weapon_decoy",
        48 => "weapon_incgrenade",
        _ => g.Classe switch
        {
            "smokegrenade_projectile" => "weapon_smokegrenade",
            "hegrenade_projectile" => "weapon_hegrenade",
            "flashbang_projectile" => "weapon_flashbang",
            "molotov_projectile" => "weapon_molotov",
            "decoy_projectile" => "weapon_decoy",
            _ => null,
        },
    };

    // No arremesso: a granada sai da mao do bot e ele volta para a arma principal.
    private static void SoltarDaMao(CCSPlayerController bot, GranadaGravada g)
    {
        if (ArmaDaGranada(g) is not { } arma) return;
        bot.RemoveItemByDesignerName(arma, true);
        Server.NextFrame(() => { if (bot.IsValid) bot.ExecuteClientCommandFromServer("slot1"); });
    }

    private void AvancarReplay()
    {
        if (_tocando is not { } t) return;
        var bp = t.Bot.IsValid && t.Bot.PawnIsAlive ? Pawn(t.Bot) : null;
        if (bp == null || t.Indice >= t.R.Quadros.Count) { _tocando = null; return; }

        var q = t.R.Quadros[t.Indice];
        bp.Teleport(q.Pos, new QAngle(0, q.Ang.Y, 0), q.Vel); // corpo reto; so a direcao
        var soltou = t.Soltou;
        if (!soltou && q.Tick >= t.R.TickArremesso)
        {
            CriarGranada(t.R.Granada, t.Bot, bp);
            SoltarDaMao(t.Bot, t.R.Granada);
            soltou = true;
        }
        _tocando = (t.Bot, t.R, t.Indice + 1, soltou);
    }

    // ---------- criacao da granada ----------

    private static MemoryFunctionWithReturn<IntPtr, IntPtr, IntPtr, IntPtr, IntPtr, int, int, CSmokeGrenadeProjectile>? _criarSmoke;
    private static MemoryFunctionWithReturn<IntPtr, IntPtr, IntPtr, IntPtr, IntPtr, int, CHEGrenadeProjectile>? _criarHe;
    private static MemoryFunctionWithReturn<IntPtr, IntPtr, IntPtr, IntPtr, IntPtr, int, CMolotovProjectile>? _criarMolotov;
    private static MemoryFunctionWithReturn<IntPtr, IntPtr, IntPtr, IntPtr, IntPtr, int, CDecoyProjectile>? _criarDecoy;
    private static bool _funcoesResolvidas;

    private static T? Resolver<T>(string chave, Func<string, T> criar) where T : BaseMemoryFunction
    {
        try
        {
            var f = criar(GameData.GetSignature(chave));
            return f.Handle != IntPtr.Zero ? f : null;
        }
        catch { return null; }
    }

    private static void ResolverFuncoes()
    {
        if (_funcoesResolvidas) return;
        _funcoesResolvidas = true;
        _criarSmoke = Resolver("CSmokeGrenadeProjectile_Create", s => new MemoryFunctionWithReturn<IntPtr, IntPtr, IntPtr, IntPtr, IntPtr, int, int, CSmokeGrenadeProjectile>(s));
        _criarHe = Resolver("CHEGrenadeProjectile_Create", s => new MemoryFunctionWithReturn<IntPtr, IntPtr, IntPtr, IntPtr, IntPtr, int, CHEGrenadeProjectile>(s));
        _criarMolotov = Resolver("CMolotovProjectile_Create", s => new MemoryFunctionWithReturn<IntPtr, IntPtr, IntPtr, IntPtr, IntPtr, int, CMolotovProjectile>(s));
        _criarDecoy = Resolver("CDecoyProjectile_Create", s => new MemoryFunctionWithReturn<IntPtr, IntPtr, IntPtr, IntPtr, IntPtr, int, CDecoyProjectile>(s));
    }

    private static T? PorEntidade<T>(string classe) where T : CBaseCSGrenadeProjectile
    {
        var e = Utilities.CreateEntityByName<T>(classe);
        e?.DispatchSpawn();
        return e;
    }

    // atribuir = false: a granada nao fica em nome do jogador (granadas de teste da predicao). Assim o MatchZy,
    // que guarda "a ultima granada" de quem a lancou (.rethrow/.last), nao confunde o teste com o arremesso real.
    private static CBaseCSGrenadeProjectile? CriarGranada(GranadaGravada g, CCSPlayerController? dono, CCSPlayerPawn? pawnDono, bool atribuir = true)
    {
        ResolverFuncoes();
        var time = dono?.TeamNum ?? (int)CsTeam.Terrorist;
        CBaseCSGrenadeProjectile? e = g.Classe switch
        {
            "smokegrenade_projectile" => _criarSmoke?.Invoke(g.Pos.Handle, g.Ang.Handle, g.Vel.Handle, g.AngVel.Handle, IntPtr.Zero, g.ItemIndex, time)
                                         ?? (CBaseCSGrenadeProjectile?)PorEntidade<CSmokeGrenadeProjectile>(g.Classe),
            "hegrenade_projectile" => _criarHe?.Invoke(g.Pos.Handle, g.Ang.Handle, g.Vel.Handle, g.AngVel.Handle, IntPtr.Zero, g.ItemIndex)
                                      ?? (CBaseCSGrenadeProjectile?)PorEntidade<CHEGrenadeProjectile>(g.Classe),
            "molotov_projectile" => _criarMolotov?.Invoke(g.Pos.Handle, g.Ang.Handle, g.Vel.Handle, g.AngVel.Handle, IntPtr.Zero, g.ItemIndex)
                                    ?? (CBaseCSGrenadeProjectile?)PorEntidade<CMolotovProjectile>(g.Classe),
            "decoy_projectile" => _criarDecoy?.Invoke(g.Pos.Handle, g.Ang.Handle, g.Vel.Handle, g.AngVel.Handle, IntPtr.Zero, g.ItemIndex)
                                  ?? (CBaseCSGrenadeProjectile?)PorEntidade<CDecoyProjectile>(g.Classe),
            "flashbang_projectile" => PorEntidade<CFlashbangProjectile>(g.Classe),
            _ => null,
        };
        if (e == null || !e.IsValid) return null;

        e.ItemIndex = g.ItemIndex;
        e.InitialPosition.X = g.Pos.X; e.InitialPosition.Y = g.Pos.Y; e.InitialPosition.Z = g.Pos.Z;
        e.InitialVelocity.X = g.Vel.X; e.InitialVelocity.Y = g.Vel.Y; e.InitialVelocity.Z = g.Vel.Z;
        e.AngVelocity.X = g.AngVel.X; e.AngVelocity.Y = g.AngVel.Y; e.AngVelocity.Z = g.AngVel.Z;
        e.Teleport(g.Pos, g.Ang, g.Vel);
        e.Globalname = "custom";
        // Granada criada pelo plugin pode nascer com a fisica padrao (1/1/1); as do jogo usam estes valores.
        if (e.GravityScale != 0.4f || e.Elasticity != 0.45f)
        {
            e.GravityScale = 0.4f; e.ActualGravityScale = 0.4f; e.Elasticity = 0.45f; e.Friction = 0.2f;
        }
        e.TeamNum = (byte)time;
        if (dono != null)
        {
            // OwnerEntity: a granada nao colide com quem a soltou (vale tambem para o teste).
            e.OwnerEntity.Raw = dono.PlayerPawn.Raw;
            if (atribuir)
            {
                e.Thrower.Raw = dono.PlayerPawn.Raw;
                e.OriginalThrower.Raw = dono.PlayerPawn.Raw;
            }
        }
        return e;
    }
}
