// .jump, grupos de lineups (locais) e .observeme/.restore.
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Utils;

namespace TreinoExtra;

public partial class TreinoExtra
{
    private string? _grupoAtivo; // null = todas as granadas do mapa

    private class EstadoJogador
    {
        public CsTeam Time;
        public Vector Pos = new(0, 0, 0);
        public QAngle Ang = new(0, 0, 0);
        public string? Arma;
    }

    private readonly Dictionary<ulong, EstadoJogador> _antesDoObserve = new();

    private void RegistrarExtras2()
    {
        _comandos["jump"] = PularBot;
        _comandos["creategroup"] = CriarGrupo;
        _comandos["addtogroup"] = AdicionarAoGrupo;
        _comandos["removefromgroup"] = RemoverDoGrupo;
        _comandos["groups"] = ListarGrupos;
        _comandos["loadgroup"] = CarregarGrupo;
        _comandos["observeme"] = ObserveMe;
        _comandos["restore"] = Restaurar;
    }

    private bool Visivel(Lineup l) =>
        _grupoAtivo == null || l.Grupos.Contains(_grupoAtivo, StringComparer.OrdinalIgnoreCase);

    // ---------- .jump ----------

    private void PularBot(CCSPlayerController p, string[] a)
    {
        var b = ExigirBot(p);
        var bp = b == null ? null : Pawn(b);
        if (bp == null) return;
        if ((bp.Flags & (uint)PlayerFlags.FL_ONGROUND) == 0) { Msg(p, "O bot ja esta no ar."); return; }
        var v = bp.AbsVelocity;
        bp.Teleport(null, null, new Vector(v.X, v.Y, 300));
    }

    // ---------- grupos ----------

    private static string? NomeGrupo(string[] a, int inicio)
    {
        if (a.Length <= inicio) return null;
        var n = string.Join(' ', a.Skip(inicio)).Trim();
        return n.Length == 0 ? null : n[..Math.Min(n.Length, 30)];
    }

    private IEnumerable<string> TodosGrupos() =>
        _lineups.SelectMany(l => l.Grupos).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(g => g);

    private void CriarGrupo(CCSPlayerController p, string[] a)
    {
        // Um grupo existe quando tem pelo menos uma granada; aqui so explicamos o uso.
        var g = NomeGrupo(a, 0);
        if (g == null) { Msg(p, "Uso: .creategroup <nome>"); return; }
        Msg(p, $"Grupo \"{g}\" pronto. Adicione granadas com .addtogroup <numero> {g}");
    }

    private void AdicionarAoGrupo(CCSPlayerController p, string[] a)
    {
        var g = NomeGrupo(a, 1);
        if (g == null || AcharLineup(p, a) is not { } l) { Msg(p, "Uso: .addtogroup <numero> <grupo>"); return; }
        if (!l.Grupos.Contains(g, StringComparer.OrdinalIgnoreCase)) l.Grupos.Add(g);
        GravarLineups();
        RecriarMarcadores();
        Msg(p, $"#{l.Id} {l.Nome} agora esta no grupo \"{g}\".");
    }

    private void RemoverDoGrupo(CCSPlayerController p, string[] a)
    {
        var g = NomeGrupo(a, 1);
        if (g == null || AcharLineup(p, a) is not { } l) { Msg(p, "Uso: .removefromgroup <numero> <grupo>"); return; }
        l.Grupos.RemoveAll(x => string.Equals(x, g, StringComparison.OrdinalIgnoreCase));
        GravarLineups();
        RecriarMarcadores();
        Msg(p, $"#{l.Id} {l.Nome} saiu do grupo \"{g}\".");
    }

    private void ListarGrupos(CCSPlayerController p, string[] a)
    {
        var grupos = TodosGrupos().ToList();
        if (grupos.Count == 0) { Msg(p, "Nenhum grupo neste mapa (.addtogroup <numero> <grupo>)."); return; }
        foreach (var g in grupos)
            Msg(p, $"{g}: {_lineups.Count(l => l.Grupos.Contains(g, StringComparer.OrdinalIgnoreCase))} granada(s){(string.Equals(g, _grupoAtivo, StringComparison.OrdinalIgnoreCase) ? "  <- ativo" : "")}");
    }

    private void CarregarGrupo(CCSPlayerController p, string[] a)
    {
        var g = NomeGrupo(a, 0);
        if (g == null || g.Equals("todos", StringComparison.OrdinalIgnoreCase))
        {
            _grupoAtivo = null;
            Msg(p, "Mostrando todas as granadas do mapa.");
        }
        else
        {
            var existente = TodosGrupos().FirstOrDefault(x => string.Equals(x, g, StringComparison.OrdinalIgnoreCase));
            if (existente == null) { Msg(p, $"Grupo \"{g}\" nao existe (.groups)."); return; }
            _grupoAtivo = existente;
            Msg(p, $"Mostrando so o grupo \"{existente}\". Use .loadgroup todos para voltar.");
        }
        RecriarMarcadores();
    }

    // ---------- .observeme / .restore ----------

    private void ObserveMe(CCSPlayerController p, string[] a)
    {
        _antesDoObserve.Clear();
        var movidos = 0;
        foreach (var o in Utilities.GetPlayers())
        {
            if (!o.IsValid || o.IsBot || o == p || o.Team is not (CsTeam.Terrorist or CsTeam.CounterTerrorist)) continue;
            var op = Pawn(o);
            if (op?.AbsOrigin == null) continue;
            _antesDoObserve[o.SteamID] = new EstadoJogador
            {
                Time = o.Team,
                Pos = Copia(op.AbsOrigin),
                Ang = Copia(op.EyeAngles),
                Arma = op.WeaponServices?.ActiveWeapon.Value?.DesignerName,
            };
            o.ChangeTeam(CsTeam.Spectator);
            Msg(o, $"Voce foi para espectador para assistir {p.PlayerName}. Ele pode usar .restore.");
            movidos++;
        }
        Msg(p, movidos == 0 ? "Nao ha outros jogadores para mandar ao espectador."
                            : $"{movidos} jogador(es) no espectador. Use .restore para devolver.");
    }

    private void Restaurar(CCSPlayerController p, string[] a)
    {
        if (_antesDoObserve.Count == 0) { Msg(p, "Nada para restaurar (use .observeme antes)."); return; }
        foreach (var o in Utilities.GetPlayers())
        {
            if (!o.IsValid || o.IsBot || !_antesDoObserve.TryGetValue(o.SteamID, out var e)) continue;
            o.ChangeTeam(e.Time);
            AddTimer(0.2f, () =>
            {
                if (!o.IsValid) return;
                if (!o.PawnIsAlive) o.Respawn();
                AddTimer(0.2f, () =>
                {
                    var op = o.IsValid ? Pawn(o) : null;
                    if (op == null) return;
                    TeleportarJogador(op, e.Pos, e.Ang);
                    if (e.Arma is { } arma && arma.StartsWith("weapon_") && !arma.Contains("knife"))
                        o.ExecuteClientCommandFromServer($"use {arma}"); // processado so no servidor; nada e enviado ao jogo
                });
            });
        }
        _antesDoObserve.Clear();
        Msg(p, "Jogadores restaurados.");
    }
}
