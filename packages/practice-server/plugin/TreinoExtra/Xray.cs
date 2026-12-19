// .xray - contorno brilhante nos bots, visivel atraves das paredes.
// Tecnica padrao de servidor: uma copia do modelo do bot, presa a ele, com "glow" ligado.
using System.Drawing;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Utils;

namespace TreinoExtra;

public partial class TreinoExtra
{
    private bool _xray;
    private readonly Dictionary<uint, (RefEnt Relay, RefEnt Brilho)> _brilhos = new();

    private void RegistrarXray()
    {
        _comandos["xray"] = AlternarXray;
    }

    private void CarregarXray()
    {
        RegisterEventHandler<EventPlayerSpawn>((e, _) =>
        {
            if (_xray && e.Userid is { IsValid: true, IsBot: true } b) AddTimer(0.3f, () => { if (b.IsValid) CriarBrilho(b); });
            return HookResult.Continue;
        });
        RegisterEventHandler<EventPlayerDeath>((e, _) =>
        {
            if (e.Userid is { IsValid: true, IsBot: true } b) RemoverBrilho(b);
            return HookResult.Continue;
        });
        RegisterEventHandler<EventRoundStart>((_, _) =>
        {
            _brilhos.Clear(); // o reinicio do round apaga as entidades
            if (_xray) AddTimer(0.5f, BrilharTodos);
            return HookResult.Continue;
        });
        RegisterListener<Listeners.OnMapStart>(_ => _brilhos.Clear());
    }

    private void AlternarXray(CCSPlayerController p, string[] a)
    {
        _xray = !_xray;
        if (_xray) BrilharTodos(); else RemoverTodosBrilhos();
        Msg(p, _xray ? "Xray LIGADO: bots com contorno atraves das paredes." : "Xray DESLIGADO.");
    }

    private void BrilharTodos()
    {
        foreach (var b in Utilities.GetPlayers())
            if (b.IsValid && b.IsBot && b.PawnIsAlive) CriarBrilho(b);
    }

    private void CriarBrilho(CCSPlayerController bot)
    {
        RemoverBrilho(bot);
        var pawn = Pawn(bot);
        var modelo = pawn?.CBodyComponent?.SceneNode?.GetSkeletonInstance().ModelState.ModelName;
        if (pawn == null || string.IsNullOrEmpty(modelo)) return;

        var relay = Utilities.CreateEntityByName<CBaseModelEntity>("prop_dynamic");
        var brilho = Utilities.CreateEntityByName<CBaseModelEntity>("prop_dynamic");
        if (relay == null || brilho == null) return;

        relay.SetModel(modelo);
        relay.Spawnflags = 256u;
        relay.RenderMode = RenderMode_t.kRenderNone;
        relay.DispatchSpawn();

        brilho.SetModel(modelo);
        brilho.Spawnflags = 256u;
        brilho.DispatchSpawn();
        brilho.Glow.GlowColorOverride = bot.Team == CsTeam.Terrorist ? Color.FromArgb(255, 255, 170, 40) : Color.FromArgb(255, 80, 160, 255);
        brilho.Glow.GlowRange = 5000;
        brilho.Glow.GlowRangeMin = 0;
        brilho.Glow.GlowTeam = -1;
        brilho.Glow.GlowType = 3;

        relay.AcceptInput("FollowEntity", pawn, relay, "!activator");
        brilho.AcceptInput("FollowEntity", relay, brilho, "!activator");
        _brilhos[bot.Index] = (RefEnt.De(relay), RefEnt.De(brilho));
    }

    private void RemoverBrilho(CCSPlayerController bot)
    {
        if (!_brilhos.Remove(bot.Index, out var e)) return;
        e.Brilho.Remover();
        e.Relay.Remover();
    }

    private void RemoverTodosBrilhos()
    {
        foreach (var (relay, brilho) in _brilhos.Values)
        {
            brilho.Remover();
            relay.Remover();
        }
        _brilhos.Clear();
    }
}
