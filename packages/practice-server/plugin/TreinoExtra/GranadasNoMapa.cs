// Granadas no mapa (estilo "map grenades" do NADR), com lineups do proprio jogador.
// Grava: posicao/angulo do arremesso, estilo (parado/andando/pulando/agachado), forca e ponto de queda.
// Arquivos: so dentro do servidor, em game/csgo/cfg/TreinoExtra/lineups_<mapa>.json.
using System.Drawing;
using System.Text.Json;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Utils;
using Microsoft.Extensions.Logging;

namespace TreinoExtra;

public class Lineup
{
    public int Id { get; set; }
    public string Nome { get; set; } = "";
    public string Tipo { get; set; } = "";
    public float[] Pos { get; set; } = new float[3];
    public float[] Ang { get; set; } = new float[3];
    public float[] Queda { get; set; } = new float[3];
    public string Estilo { get; set; } = "";
    public float Forca { get; set; } = -1;
    public List<string> Grupos { get; set; } = new();
}

public partial class TreinoExtra
{
    private class Arremesso
    {
        public string Tipo = "";
        public Vector Pos = new(0, 0, 0);
        public QAngle Ang = new(0, 0, 0);
        public string Estilo = "";
        public float Forca = -1;
        public Vector? Queda;
    }

    private readonly Dictionary<ulong, Arremesso> _ultimo = new();
    private readonly Dictionary<ulong, PlayerButtons> _botoesAntes = new();
    private readonly List<RefEnt> _marcadores = new();
    private List<Lineup> _lineups = new();
    private bool _mostrarMarcadores = true;

    private static readonly JsonSerializerOptions JsonOpts = new() { WriteIndented = true };

    private void RegistrarComandosMapa()
    {
        _comandos["mapsave"] = SalvarLineup;
        _comandos["maplist"] = ListarLineups;
        _comandos["mapgo"] = IrParaLineup;
        _comandos["mapdel"] = ApagarLineup;
        _comandos["mapgrenades"] = AlternarMarcadores;
    }

    private void CarregarGranadasNoMapa()
    {
        RegisterEventHandler<EventGrenadeThrown>(GravarArremesso);
        RegisterEventHandler<EventSmokegrenadeDetonate>((e, _) => Queda(e.Userid, "smoke", e.X, e.Y, e.Z));
        RegisterEventHandler<EventFlashbangDetonate>((e, _) => Queda(e.Userid, "flash", e.X, e.Y, e.Z));
        RegisterEventHandler<EventHegrenadeDetonate>((e, _) => Queda(e.Userid, "he", e.X, e.Y, e.Z));
        RegisterEventHandler<EventMolotovDetonate>((e, _) => Queda(e.Userid, "molotov", e.X, e.Y, e.Z));
        RegisterEventHandler<EventDecoyStarted>((e, _) => Queda(e.Userid, "decoy", e.X, e.Y, e.Z));
        RegisterEventHandler<EventRoundStart>((_, _) => { AddTimer(0.5f, RecriarMarcadores); return HookResult.Continue; });
        RegisterListener<Listeners.OnMapStart>(_ => { _ultimo.Clear(); _marcadores.Clear(); LerLineups(); AddTimer(2f, RecriarMarcadores); });
        RegisterListener<Listeners.OnTick>(VerificarUso);
        LerLineups();
        AddTimer(1f, RecriarMarcadores);
    }

    // ---------- gravacao ----------

    private static string TipoDaArma(string arma) => arma.Replace("weapon_", "") switch
    {
        "smokegrenade" => "smoke",
        "flashbang" => "flash",
        "hegrenade" => "he",
        "molotov" or "incgrenade" => "molotov",
        "decoy" => "decoy",
        _ => "",
    };

    private HookResult GravarArremesso(EventGrenadeThrown ev, GameEventInfo info)
    {
        var p = ev.Userid;
        if (p is not { IsValid: true, IsBot: false }) return HookResult.Continue;
        var pawn = Pawn(p);
        var tipo = TipoDaArma(ev.Weapon);
        if (pawn?.AbsOrigin == null || tipo == "") return HookResult.Continue;

        var noChao = (pawn.Flags & (uint)PlayerFlags.FL_ONGROUND) != 0;
        var agachado = (pawn.Flags & (uint)PlayerFlags.FL_DUCKING) != 0;
        var v = pawn.AbsVelocity;
        var vel = Math.Sqrt(v.X * v.X + v.Y * v.Y);
        var estilo = !noChao ? "pulando" : vel > 150 ? "correndo" : vel > 20 ? "andando" : "parado";
        if (agachado) estilo += " agachado";

        float forca = -1;
        if (pawn.WeaponServices?.ActiveWeapon.Value is { IsValid: true } w)
            forca = new CBaseCSGrenade(w.Handle).ThrowStrength;

        _ultimo[p.SteamID] = new Arremesso
        {
            Tipo = tipo, Pos = Copia(pawn.AbsOrigin), Ang = Copia(pawn.EyeAngles), Estilo = estilo, Forca = forca,
        };
        return HookResult.Continue;
    }

    private HookResult Queda(CCSPlayerController? p, string tipo, float x, float y, float z)
    {
        if (p is { IsValid: true } && _ultimo.TryGetValue(p.SteamID, out var a) && a.Tipo == tipo)
            a.Queda = new Vector(x, y, z);
        return HookResult.Continue;
    }

    // ---------- comandos ----------

    private static string Forca(float f) => f < 0 ? "" : f > 0.75f ? "clique esquerdo" : f > 0.25f ? "dois cliques" : "clique direito";

    private void SalvarLineup(CCSPlayerController p, string[] a)
    {
        if (!_ultimo.TryGetValue(p.SteamID, out var u)) { Msg(p, "Jogue uma granada primeiro."); return; }
        if (u.Queda == null) { Msg(p, "Espere a granada estourar e tente de novo."); return; }
        var nome = a.Length > 0 ? string.Join(' ', a) : $"{u.Tipo} {_lineups.Count + 1}";
        var l = new Lineup
        {
            Id = _lineups.Count == 0 ? 1 : _lineups.Max(x => x.Id) + 1,
            Nome = nome[..Math.Min(nome.Length, 40)],
            Tipo = u.Tipo,
            Pos = new[] { u.Pos.X, u.Pos.Y, u.Pos.Z },
            Ang = new[] { u.Ang.X, u.Ang.Y, u.Ang.Z },
            Queda = new[] { u.Queda.X, u.Queda.Y, u.Queda.Z },
            Estilo = u.Estilo,
            Forca = u.Forca,
        };
        _lineups.Add(l);
        GravarLineups();
        RecriarMarcadores();
        Msg(p, $"Salvo #{l.Id} {l.Nome} ({l.Tipo}, {l.Estilo}{(Forca(l.Forca) == "" ? "" : ", " + Forca(l.Forca))}).");
    }

    private void ListarLineups(CCSPlayerController p, string[] a)
    {
        var visiveis = _lineups.Where(Visivel).ToList();
        if (visiveis.Count == 0) { Msg(p, "Nenhuma granada salva neste mapa/grupo (.mapsave <nome>)."); return; }
        if (_grupoAtivo != null) Msg(p, $"Grupo ativo: {_grupoAtivo}");
        foreach (var l in visiveis)
            Msg(p, $"#{l.Id} {l.Tipo} - {l.Nome} ({l.Estilo}){(l.Grupos.Count > 0 ? " [" + string.Join(", ", l.Grupos) + "]" : "")}");
    }

    private Lineup? AcharLineup(CCSPlayerController p, string[] a)
    {
        if (a.Length > 0 && int.TryParse(a[0], out var id) && _lineups.FirstOrDefault(x => x.Id == id) is { } l) return l;
        Msg(p, "Use o numero da lista (.maplist).");
        return null;
    }

    private void IrParaLineup(CCSPlayerController p, string[] a)
    {
        if (AcharLineup(p, a) is { } l) Teleportar(p, l);
    }

    private void ApagarLineup(CCSPlayerController p, string[] a)
    {
        if (AcharLineup(p, a) is not { } l) return;
        _lineups.Remove(l);
        GravarLineups();
        RecriarMarcadores();
        Msg(p, $"Apagado #{l.Id} {l.Nome}.");
    }

    private void AlternarMarcadores(CCSPlayerController p, string[] a)
    {
        _mostrarMarcadores = !_mostrarMarcadores;
        RecriarMarcadores();
        Msg(p, _mostrarMarcadores ? "Granadas no mapa VISIVEIS." : "Granadas no mapa ESCONDIDAS.");
    }

    private void Teleportar(CCSPlayerController p, Lineup l)
    {
        var pawn = Pawn(p);
        if (pawn == null || !p.PawnIsAlive) { Msg(p, "Voce precisa estar vivo."); return; }
        TeleportarJogador(pawn, new Vector(l.Pos[0], l.Pos[1], l.Pos[2]), new QAngle(l.Ang[0], l.Ang[1], 0));
        var arma = l.Tipo switch { "smoke" => "smokegrenade", "flash" => "flashbang", "he" => "hegrenade", "molotov" => "molotov", _ => "decoy" };
        p.GiveNamedItem($"weapon_{arma}");
        var f = Forca(l.Forca);
        Msg(p, $"#{l.Id} {l.Nome}: jogue {l.Estilo}{(f == "" ? "" : ", " + f)}.");
    }

    // ---------- E no marcador ----------

    private void VerificarUso()
    {
        if (!_mostrarMarcadores || _lineups.Count == 0) return;
        foreach (var p in Utilities.GetPlayers())
        {
            if (!p.IsValid || p.IsBot) continue;
            var agora = p.Buttons;
            _botoesAntes.TryGetValue(p.SteamID, out var antes);
            _botoesAntes[p.SteamID] = agora;
            if ((agora & PlayerButtons.Use) == 0 || (antes & PlayerButtons.Use) != 0) continue;
            if (LineupNaMira(p) is { } l) Server.NextFrame(() => { if (p.IsValid) Teleportar(p, l); });
        }
    }

    private Lineup? LineupNaMira(CCSPlayerController p)
    {
        var pawn = Pawn(p);
        if (pawn?.AbsOrigin == null) return null;
        var o = pawn.AbsOrigin;
        double ex = o.X, ey = o.Y, ez = o.Z + 64;
        double pitch = pawn.EyeAngles.X * Math.PI / 180, yaw = pawn.EyeAngles.Y * Math.PI / 180;
        double dx = Math.Cos(pitch) * Math.Cos(yaw), dy = Math.Cos(pitch) * Math.Sin(yaw), dz = -Math.Sin(pitch);

        Lineup? melhor = null;
        double melhorAng = 6;
        foreach (var l in _lineups.Where(Visivel))
        {
            double vx = l.Queda[0] - ex, vy = l.Queda[1] - ey, vz = l.Queda[2] + 40 - ez;
            double len = Math.Sqrt(vx * vx + vy * vy + vz * vz);
            if (len < 1 || len > 3000) continue;
            double ang = Math.Acos(Math.Clamp((vx * dx + vy * dy + vz * dz) / len, -1, 1)) * 180 / Math.PI;
            if (ang < melhorAng) { melhorAng = ang; melhor = l; }
        }
        return melhor;
    }

    // ---------- marcadores ----------

    private static Color CorDoTipo(string t) => t switch
    {
        "smoke" => Color.FromArgb(255, 200, 200, 200),
        "flash" => Color.FromArgb(255, 120, 180, 255),
        "he" => Color.FromArgb(255, 255, 90, 90),
        "molotov" => Color.FromArgb(255, 255, 160, 40),
        _ => Color.FromArgb(255, 160, 255, 160),
    };

    private const string EtiquetaMarcador = "treino_marc";

    private void RecriarMarcadores()
    {
        foreach (var e in _marcadores) e.Remover();
        _marcadores.Clear();
        // Sobras de uma carga anterior do plugin (a lista acima se perde ao recarregar): etiquetados e,
        // das versoes antigas sem etiqueta, as linhas (espessura 1,0) e os textos "TIPO #n" / "#n estilo".
        foreach (var b in Utilities.FindAllEntitiesByDesignerName<CBeam>("beam"))
            if (b.IsValid && (b.Globalname == EtiquetaMarcador || (string.IsNullOrEmpty(b.Globalname) && b.Width == 1.0f))) b.Remove();
        foreach (var t in Utilities.FindAllEntitiesByDesignerName<CPointWorldText>("point_worldtext"))
            if (t.IsValid && (t.Globalname == EtiquetaMarcador ||
                (string.IsNullOrEmpty(t.Globalname) && System.Text.RegularExpressions.Regex.IsMatch(t.MessageText ?? "", @"^(#\d+ |[A-Z]+ #\d+\n)"))))
                t.Remove();
        if (!_mostrarMarcadores) return;

        foreach (var l in _lineups.Where(Visivel))
        {
            var cor = CorDoTipo(l.Tipo);
            var queda = new Vector(l.Queda[0], l.Queda[1], l.Queda[2] + 40);
            var lanc = new Vector(l.Pos[0], l.Pos[1], l.Pos[2] + 64);
            Texto(queda, $"{l.Tipo.ToUpperInvariant()} #{l.Id}\n{l.Nome}", cor, 48);
            Texto(new Vector(lanc.X, lanc.Y, lanc.Z + 8), $"#{l.Id} {l.Estilo}", cor, 28);
        }
    }

    private void Texto(Vector pos, string texto, Color cor, float tamanho)
    {
        var t = Utilities.CreateEntityByName<CPointWorldText>("point_worldtext");
        if (t == null) return;
        t.MessageText = texto;
        t.Enabled = true;
        t.FontSize = tamanho;
        t.Fullbright = true;
        t.Color = cor;
        t.WorldUnitsPerPx = 0.25f;
        t.JustifyHorizontal = PointWorldTextJustifyHorizontal_t.POINT_WORLD_TEXT_JUSTIFY_HORIZONTAL_CENTER;
        t.JustifyVertical = PointWorldTextJustifyVertical_t.POINT_WORLD_TEXT_JUSTIFY_VERTICAL_CENTER;
        t.ReorientMode = PointWorldTextReorientMode_t.POINT_WORLD_TEXT_REORIENT_AROUND_UP;
        t.Globalname = EtiquetaMarcador;
        t.DispatchSpawn();
        t.Teleport(pos, new QAngle(0, 0, 90), null);
        _marcadores.Add(RefEnt.De(t));
    }

    // ---------- arquivo ----------

    private string? Arquivo()
    {
        var mapa = new string((Server.MapName ?? "").Where(c => char.IsLetterOrDigit(c) || c == '_').ToArray());
        if (mapa == "") return null; // plugin carregou antes do mapa; OnMapStart le de novo
        var pasta = Path.Combine(Server.GameDirectory, "csgo", "cfg", "TreinoExtra");
        Directory.CreateDirectory(pasta);
        return Path.Combine(pasta, $"lineups_{mapa}.json");
    }

    private void LerLineups()
    {
        try
        {
            var f = Arquivo();
            _lineups = f != null && File.Exists(f) ? JsonSerializer.Deserialize<List<Lineup>>(File.ReadAllText(f)) ?? new() : new();
        }
        catch (Exception ex)
        {
            Logger.LogError(ex, "Falha ao ler lineups");
            _lineups = new();
        }
    }

    private void GravarLineups()
    {
        var f = Arquivo();
        if (f == null) return;
        File.WriteAllText(f + ".tmp", JsonSerializer.Serialize(_lineups, JsonOpts));
        File.Move(f + ".tmp", f, true);
    }
}
