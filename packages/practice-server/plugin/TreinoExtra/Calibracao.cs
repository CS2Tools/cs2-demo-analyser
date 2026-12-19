// Calibracao: para cada granada jogada por um jogador, grava o estado do jogador no instante do arremesso
// e a posicao/velocidade inicial real da granada. Serve para descobrir a formula mira -> velocidade,
// base do preditor e do Grenade Finder. Arquivo: game/csgo/cfg/TreinoExtra/calibracao.csv (so no servidor).
using System.Globalization;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Utils;

namespace TreinoExtra;

public partial class TreinoExtra
{
    private readonly Dictionary<ulong, float> _forcaAtual = new();
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    private void CarregarCalibracao()
    {
        RegisterListener<Listeners.OnTick>(AnotarForca);
        RegisterListener<Listeners.OnEntitySpawned>(ent =>
        {
            if (!ent.DesignerName.EndsWith("_projectile")) return;
            var proj = new CBaseCSGrenadeProjectile(ent.Handle);
            Server.NextFrame(() => GravarCalibracao(proj, ent.DesignerName));
        });
    }

    // A forca (clique esquerdo/direito/ambos) so existe enquanto a granada esta na mao.
    private void AnotarForca()
    {
        foreach (var p in Utilities.GetPlayers())
        {
            if (!p.IsValid || p.IsBot || !p.PawnIsAlive) continue;
            if (Pawn(p)?.WeaponServices?.ActiveWeapon.Value is { IsValid: true } w && w.DesignerName is
                "weapon_smokegrenade" or "weapon_flashbang" or "weapon_hegrenade" or "weapon_molotov" or "weapon_incgrenade" or "weapon_decoy")
                _forcaAtual[p.SteamID] = new CBaseCSGrenade(w.Handle).ThrowStrength;
        }
    }

    private void GravarCalibracao(CBaseCSGrenadeProjectile proj, string classe)
    {
        if (!proj.IsValid || proj.Globalname is "custom" or "sim") return;
        if (proj.Thrower.Value is not { IsValid: true } pawn) return;
        var dono = pawn.Controller.Value?.As<CCSPlayerController>();
        if (dono is not { IsValid: true, IsBot: false } || pawn.AbsOrigin == null) return;

        var o = pawn.AbsOrigin;
        var a = pawn.EyeAngles;
        var v = pawn.AbsVelocity;
        var ip = proj.InitialPosition;
        var iv = proj.InitialVelocity;
        var noChao = (pawn.Flags & (uint)PlayerFlags.FL_ONGROUND) != 0 ? 1 : 0;
        var agachado = (pawn.Flags & (uint)PlayerFlags.FL_DUCKING) != 0 ? 1 : 0;
        _forcaAtual.TryGetValue(dono.SteamID, out var forca);

        var arq = Path.Combine(Server.GameDirectory, "csgo", "cfg", "TreinoExtra", "calibracao.csv");
        if (!File.Exists(arq))
            File.WriteAllText(arq, "hora,mapa,tipo,px,py,pz,viewz,pitch,yaw,vx,vy,vz,nochao,agachado,forca,gx,gy,gz,gvx,gvy,gvz\n");
        string F(float x) => x.ToString("0.###", Inv);
        var linha = string.Join(',',
            DateTime.Now.ToString("HH:mm:ss.fff", Inv), Server.MapName, classe,
            F(o.X), F(o.Y), F(o.Z), F(pawn.ViewOffset.Z), F(a.X), F(a.Y),
            F(v.X), F(v.Y), F(v.Z), noChao, agachado, F(forca),
            F(ip.X), F(ip.Y), F(ip.Z), F(iv.X), F(iv.Y), F(iv.Z));
        File.AppendAllText(arq, linha + "\n");
    }
}
