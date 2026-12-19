// Verificacao automatica do preditor. A cada granada REAL de um jogador:
//   A = granada de teste identica (mesma posicao, velocidade e giro) -> o simulador e fiel?
//   B = granada de teste pela formula, a partir do estado do jogador -> a formula e fiel?
// Quando a real estoura, grava real/A/B em game/csgo/cfg/TreinoExtra/verificacao.csv (so no servidor).
// Pareamento pelo numero da entidade (smoke/flash/HE); molotov (evento sem entidade) pela ordem.
using System.Globalization;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Utils;

namespace TreinoExtra;

public partial class TreinoExtra
{
    private class Verificacao
    {
        public string Tipo = "";
        public string Modo = "";
        public Vector? Real, A, B;
        public float PavioReal = -1;
        public bool Gravada;
    }

    private readonly Dictionary<uint, Verificacao> _verifPorEntidade = new();
    private readonly Dictionary<ulong, Queue<Verificacao>> _verifMolotov = new();

    private void CarregarVerificacao()
    {
        RegisterListener<Listeners.OnEntitySpawned>(ent =>
        {
            if (!ent.DesignerName.EndsWith("_projectile")) return;
            var proj = new CBaseCSGrenadeProjectile(ent.Handle);
            Server.NextFrame(() => IniciarVerificacao(proj, ent.DesignerName));
        });
        RegisterEventHandler<EventSmokegrenadeDetonate>((e, _) => RealPorEntidade(e.Entityid, e.X, e.Y, e.Z));
        RegisterEventHandler<EventFlashbangDetonate>((e, _) => RealPorEntidade(e.Entityid, e.X, e.Y, e.Z));
        RegisterEventHandler<EventHegrenadeDetonate>((e, _) => RealPorEntidade(e.Entityid, e.X, e.Y, e.Z));
        RegisterEventHandler<EventMolotovDetonate>((e, _) =>
        {
            if (e.Userid is { IsValid: true } p && _verifMolotov.TryGetValue(p.SteamID, out var fila) && fila.Count > 0)
            {
                var v = fila.Dequeue();
                v.Real = new Vector(e.X, e.Y, e.Z);
                Gravar(v);
            }
            return HookResult.Continue;
        });
        RegisterListener<Listeners.OnMapStart>(_ => { _verifPorEntidade.Clear(); _verifMolotov.Clear(); });
    }

    private void IniciarVerificacao(CBaseCSGrenadeProjectile proj, string classe)
    {
        if (!proj.IsValid || proj.Globalname is "custom" or "sim") return;
        if (proj.Thrower.Value is not { IsValid: true } pawn) return;
        var dono = pawn.Controller.Value?.As<CCSPlayerController>();
        if (dono is not { IsValid: true, IsBot: false } || pawn.AbsOrigin == null) return;
        if (classe == "decoy_projectile") return; // decoy nao tem evento de estouro util

        var v = new Verificacao { Tipo = classe };
        if (classe is "hegrenade_projectile" or "flashbang_projectile")
            v.PavioReal = proj.DetonateTime - Server.CurrentTime;
        if (classe == "molotov_projectile")
        {
            if (!_verifMolotov.TryGetValue(dono.SteamID, out var fila)) _verifMolotov[dono.SteamID] = fila = new Queue<Verificacao>();
            fila.Enqueue(v);
        }
        else _verifPorEntidade[proj.Index] = v;

        // A: copia exata
        LancarSimulacao(classe, Copia(proj.InitialPosition), Copia(proj.AbsRotation ?? new QAngle(0, 0, 0)),
            Copia(proj.InitialVelocity), dono, (_, q) => { v.A = q; Gravar(v); }, Copia(proj.AngVelocity));

        // B: formula. Se o jogador esta no ar, assume jump throw a partir do ultimo quadro no chao.
        var noChao = (pawn.Flags & (uint)PlayerFlags.FL_ONGROUND) != 0;
        _forcaAtual.TryGetValue(dono.SteamID, out var forca);
        Vector origem; Vector vel;
        if (noChao)
        {
            v.Modo = "chao";
            (origem, vel, _) = CalcularArremesso(pawn, forca, false);
        }
        else
        {
            v.Modo = "ar";
            (origem, vel, _) = CalcularArremesso(pawn, forca, false);
            if (_historico.TryGetValue(dono.SteamID, out var h) && h.LastOrDefault(q => q.NoChao) is { Pos: not null } chao)
            {
                var ticksNoAr = h.Count(q => q.Tick > chao.Tick);
                GravarPulo(classe, chao, ticksNoAr, pawn, proj, forca);
                if (ticksNoAr <= 16) // soltou junto com o pulo: e um jump throw
                {
                    (origem, vel, _) = CalcularArremesso(pawn, forca, true, chao.Pos, chao.Vel);
                    v.Modo = "pulo";
                }
            }
        }
        LancarSimulacao(classe, origem, new QAngle(0, pawn.EyeAngles.Y, 0), vel, dono, (_, q) => { v.B = q; Gravar(v); });
    }

    // Dados de arremessos no ar: quanto tempo depois de sair do chao, e de onde a granada realmente saiu.
    private void GravarPulo(string classe, Quadro chao, int ticksNoAr, CCSPlayerPawn pawn, CBaseCSGrenadeProjectile proj, float forca)
    {
        var arq = Path.Combine(Server.GameDirectory, "csgo", "cfg", "TreinoExtra", "pulos.csv");
        if (!File.Exists(arq))
            File.WriteAllText(arq, "hora,tipo,ticksNoAr,chaoX,chaoY,chaoZ,agoraZ,pitch,yaw,forca,gx,gy,gz,gvx,gvy,gvz,velChaoX,velChaoY\n");
        string F(float x) => x.ToString("0.###", CultureInfo.InvariantCulture);
        var ip = proj.InitialPosition; var iv = proj.InitialVelocity;
        File.AppendAllText(arq, string.Join(',', DateTime.Now.ToString("HH:mm:ss"), classe, ticksNoAr,
            F(chao.Pos.X), F(chao.Pos.Y), F(chao.Pos.Z), F(pawn.AbsOrigin!.Z), F(pawn.EyeAngles.X), F(pawn.EyeAngles.Y), F(forca),
            F(ip.X), F(ip.Y), F(ip.Z), F(iv.X), F(iv.Y), F(iv.Z), F(chao.Vel.X), F(chao.Vel.Y)) + "\n");
    }

    private HookResult RealPorEntidade(int entidade, float x, float y, float z)
    {
        if (_verifPorEntidade.Remove((uint)entidade, out var v))
        {
            v.Real = new Vector(x, y, z);
            Gravar(v);
        }
        return HookResult.Continue;
    }

    private void Gravar(Verificacao v)
    {
        if (v.Gravada || v.Real == null || v.A == null || v.B == null) return;
        v.Gravada = true;
        var arq = Path.Combine(Server.GameDirectory, "csgo", "cfg", "TreinoExtra", "verificacao.csv");
        if (!File.Exists(arq)) File.WriteAllText(arq, "hora,mapa,tipo,modo,rx,ry,rz,ax,ay,az,bx,by,bz,erroA,erroB,pavio\n");
        float D(Vector a, Vector b) => MathF.Sqrt((a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y) + (a.Z - b.Z) * (a.Z - b.Z));
        string F(float x) => x.ToString("0.##", CultureInfo.InvariantCulture);
        File.AppendAllText(arq, string.Join(',', DateTime.Now.ToString("HH:mm:ss"), Server.MapName, v.Tipo, v.Modo,
            F(v.Real.X), F(v.Real.Y), F(v.Real.Z), F(v.A.X), F(v.A.Y), F(v.A.Z), F(v.B.X), F(v.B.Y), F(v.B.Z),
            F(D(v.Real, v.A)), F(D(v.Real, v.B)), F(v.PavioReal)) + "\n");
    }
}
