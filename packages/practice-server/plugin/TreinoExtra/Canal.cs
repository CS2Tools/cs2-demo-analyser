// Canal de comandos por ARQUIVO (sem rede, sem RCON): base para o app controlar o servidor.
// Pasta: game/csgo/cfg/TreinoExtra/canal
//   pedido_<id>.json   -> escrito pelo app: { "comando": "ping", "args": ["..."] }
//   resposta_<id>.json <- escrito pelo plugin: { "ok": true, "dados": ..., "erro": null }
//   estado.json        <- atualizado pelo plugin a cada 0,5 s (o painel do app acompanha em tempo real)
// Seguranca: lista FECHADA de comandos; nenhum comando de console livre; so arquivos desta pasta.
using System.Text.Json;
using System.Text.RegularExpressions;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Timers;
using CounterStrikeSharp.API.Modules.Utils;
using Microsoft.Extensions.Logging;

namespace TreinoExtra;

public class PedidoCanal
{
    public string Comando { get; set; } = "";
    public List<string> Args { get; set; } = new();
}

public partial class TreinoExtra
{
    private static readonly Regex IdValido = new("^pedido_([A-Za-z0-9_-]{1,64})\\.json$", RegexOptions.Compiled);
    private static readonly Regex MapaValido = new("^[a-z0-9_]{2,40}$", RegexOptions.Compiled);
    private static readonly JsonSerializerOptions JsonCanal = new() { PropertyNameCaseInsensitive = true, WriteIndented = true };
    private Dictionary<string, Func<List<string>, object?>>? _comandosCanal;
    private DateTime _ultimoEstado = DateTime.MinValue;

    private string PastaCanal()
    {
        var p = Path.Combine(Server.GameDirectory, "csgo", "cfg", "TreinoExtra", "canal");
        Directory.CreateDirectory(p);
        return p;
    }

    private void CarregarCanal()
    {
        _comandosCanal = new(StringComparer.OrdinalIgnoreCase)
        {
            ["ping"] = _ => "pong",
            ["estado"] = _ => Estado(),
            ["lineups"] = _ => _lineups,
            ["mapa"] = TrocarMapa,
            ["chat"] = MensagemNoChat,
            ["simular"] = SimularPeloCanal,
            ["resultado_sim"] = _ => _resultadosSim.ToList(),
            // O app pede para o servidor sair: responde primeiro, sai meio segundo depois (sem matar processo)
            ["desligar"] = _ =>
            {
                AddTimer(0.5f, () => Server.ExecuteCommand("quit"));
                return "desligando";
            },
            ["desenhos"] = _ => Utilities.FindAllEntitiesByDesignerName<CBeam>("beam")
                .GroupBy(b => $"{(string.IsNullOrEmpty(b.Globalname) ? "(sem etiqueta)" : b.Globalname)} largura {b.Width}")
                .ToDictionary(g => g.Key, g => g.Count()),
        };
        RegistrarComandosPainel(_comandosCanal);
        // Limpa pedidos antigos de uma execucao anterior
        foreach (var f in Directory.GetFiles(PastaCanal(), "pedido_*.json")) TentarApagar(f);
        AddTimer(0.25f, LerPedidos, TimerFlags.REPEAT); // um so leitor, que continua entre trocas de mapa
    }

    private void LerPedidos()
    {
        string pasta;
        try { pasta = PastaCanal(); } catch { return; }

        if (DateTime.UtcNow - _ultimoEstado > TimeSpan.FromMilliseconds(500))
        {
            _ultimoEstado = DateTime.UtcNow;
            EscreverJson(Path.Combine(pasta, "estado.json"), Estado());
        }

        foreach (var arquivo in Directory.GetFiles(pasta, "pedido_*.json").Take(10))
        {
            var m = IdValido.Match(Path.GetFileName(arquivo));
            if (!m.Success) { TentarApagar(arquivo); continue; }
            var resposta = Path.Combine(pasta, $"resposta_{m.Groups[1].Value}.json");
            object res;
            try
            {
                if (new FileInfo(arquivo).Length > 8192) throw new InvalidOperationException("pedido grande demais");
                var pedido = JsonSerializer.Deserialize<PedidoCanal>(File.ReadAllText(arquivo), JsonCanal)
                             ?? throw new InvalidOperationException("pedido vazio");
                if (_comandosCanal == null || !_comandosCanal.TryGetValue(pedido.Comando, out var fn))
                    throw new InvalidOperationException($"comando nao permitido: {pedido.Comando}");
                res = new { ok = true, dados = fn(pedido.Args), erro = (string?)null };
            }
            catch (IOException) { continue; } // o app ainda esta escrevendo; tenta no proximo ciclo
            catch (Exception ex)
            {
                res = new { ok = false, dados = (object?)null, erro = ex.Message };
            }
            TentarApagar(arquivo);
            EscreverJson(resposta, res);
        }
    }

    private object Estado()
    {
        var humano = Utilities.GetPlayers().FirstOrDefault(p => p is { IsValid: true, IsBot: false, IsHLTV: false });
        var forca = humano != null && _forcaPred.TryGetValue(humano.SteamID, out var f) ? f : 1f;
        return new
        {
            plugin = ModuleVersion,
            mapa = Server.MapName,
            jogadores = Utilities.GetPlayers().Where(p => p.IsValid && !p.IsBot && !p.IsHLTV).Select(p => p.PlayerName).ToList(),
            bots = Utilities.GetPlayers().Count(p => p.IsValid && p.IsBot),
            vivo = humano?.PawnIsAlive ?? false,
            lineups = _lineups.Count,
            grupos = _lineups.SelectMany(l => l.Grupos).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(g => g).ToList(),
            grupoAtivo = _grupoAtivo,
            xray = _xray,
            bhop = _bhop,
            autoClear = _autoClear,
            botsLevamDano = _botsLevamDano,
            predicao = _predicao,
            forcaPredicao = forca,
            marcadores = _mostrarMarcadores,
            hora = DateTime.Now.ToString("s"),
        };
    }

    private object? TrocarMapa(List<string> args)
    {
        var mapa = args.FirstOrDefault()?.ToLowerInvariant() ?? "";
        if (!MapaValido.IsMatch(mapa)) throw new InvalidOperationException("nome de mapa invalido");
        if (!File.Exists(Path.Combine(Server.GameDirectory, "csgo", "maps", $"{mapa}.vpk")))
            throw new InvalidOperationException($"mapa nao encontrado no servidor: {mapa}");
        AddTimer(0.5f, () => Server.ExecuteCommand($"changelevel {mapa}"));
        return $"trocando para {mapa}";
    }

    // Teste do simulador: simular <classe> x y z vx vy vz   -> resultado em resultado_sim
    private readonly List<object> _resultadosSim = new();

    private object? SimularPeloCanal(List<string> args)
    {
        if (args.Count != 7) throw new InvalidOperationException("uso: simular <classe> x y z vx vy vz");
        var classe = args[0];
        if (classe is not ("smokegrenade_projectile" or "flashbang_projectile" or "hegrenade_projectile" or "molotov_projectile" or "decoy_projectile"))
            throw new InvalidOperationException("classe invalida");
        var n = args.Skip(1).Select(s => float.Parse(s, System.Globalization.CultureInfo.InvariantCulture)).ToArray();
        if (n.Any(x => float.IsNaN(x) || MathF.Abs(x) > 20000)) throw new InvalidOperationException("numero invalido");
        if (!Utilities.GetPlayers().Any(p => p.IsValid && p.PawnIsAlive))
            throw new InvalidOperationException("precisa de um jogador ou bot vivo no servidor (use o comando bot)");
        var id = _resultadosSim.Count + 1;
        var t0 = Server.CurrentTime;
        var ok = LancarSimulacao(classe, new Vector(n[0], n[1], n[2]), new QAngle(0, 0, 0), new Vector(n[3], n[4], n[5]), null,
            (sim, queda) => _resultadosSim.Add(new
            {
                id,
                queda = queda == null ? null : new[] { queda.X, queda.Y, queda.Z },
                segundos = Server.CurrentTime - t0,
                pontos = sim.Caminho.Count,
            }));
        if (!ok) throw new InvalidOperationException("falha ao criar a granada de teste");
        return new { id };
    }

    private object? MensagemNoChat(List<string> args)
    {
        var texto = string.Join(' ', args).Replace("\n", " ").Replace("\r", " ");
        if (texto.Length is 0 or > 200) throw new InvalidOperationException("texto vazio ou longo demais");
        Server.PrintToChatAll($" {ChatColors.Green}[Treino]{ChatColors.Default} {texto}");
        return "enviado";
    }

    private void EscreverJson(string caminho, object dados)
    {
        try
        {
            File.WriteAllText(caminho + ".tmp", JsonSerializer.Serialize(dados, JsonCanal));
            File.Move(caminho + ".tmp", caminho, true);
        }
        catch (Exception ex) { Logger.LogWarning("Canal: falha ao escrever {c}: {e}", caminho, ex.Message); }
    }

    private static void TentarApagar(string f)
    {
        try { File.Delete(f); } catch { /* ignora */ }
    }
}
