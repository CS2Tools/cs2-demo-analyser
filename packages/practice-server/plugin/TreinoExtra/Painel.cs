// Painel do app (F6.2): o que o jogador faz pelo chat, o app faz pelo canal de arquivos, com o servidor ligado.
// Seguranca: tudo por listas FECHADAS. Nada de comando de console livre:
//   acao    -> um comando do TreinoExtra (as chaves de _comandos), executado como o jogador conectado
//   matchzy -> um comando de treino do MatchZy da lista abaixo, como se o jogador digitasse no chat
//   ajuste  -> uma variavel do servidor da lista abaixo, com faixa de valores conferida
using System.Globalization;
using System.Text.RegularExpressions;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Cvars;

namespace TreinoExtra;

public partial class TreinoExtra
{
    private static readonly Regex ArgValido = new("^[\\p{L}\\p{N}_.\\-]{1,64}$", RegexOptions.Compiled);

    /// <summary>Comandos de treino do MatchZy (chat) e quantos argumentos numericos aceitam.</summary>
    private static readonly Dictionary<string, int> ComandosMatchZy = new(StringComparer.OrdinalIgnoreCase)
    {
        ["bot"] = 0, ["crouchbot"] = 0, ["boost"] = 0, ["crouchboost"] = 0, ["nobots"] = 0,
        ["clear"] = 0, ["fastforward"] = 0, ["noflash"] = 0, ["god"] = 0, ["break"] = 0,
        ["throw"] = 0, ["rethrow"] = 0, ["last"] = 0, ["timer"] = 0, ["back"] = 1,
        ["spawn"] = 1, ["ctspawn"] = 1, ["tspawn"] = 1, ["bestspawn"] = 0, ["worstspawn"] = 0,
        ["showspawns"] = 0, ["hidespawns"] = 0, ["dryrun"] = 0,
    };

    /// <summary>Variaveis do servidor que o painel pode mudar: (minimo, maximo).</summary>
    private static readonly Dictionary<string, (float Min, float Max)> AjustesPermitidos = new(StringComparer.OrdinalIgnoreCase)
    {
        ["sv_infinite_ammo"] = (0, 2),
        ["sv_grenade_trajectory_prac_pipreview"] = (0, 1),
        ["sv_grenade_trajectory_prac_trailtime"] = (0, 20),
        ["sv_showimpacts"] = (0, 3),
        ["sv_showimpacts_time"] = (0, 30),
        ["mp_buy_anywhere"] = (0, 1),
        ["mp_buytime"] = (0, 999999),
        ["mp_roundtime_defuse"] = (0, 60),
        ["mp_freezetime"] = (0, 60),
        ["host_timescale"] = (0.1f, 1),
        ["bot_stop"] = (0, 1),
        ["bot_crouch"] = (0, 1),
        ["mp_respawn_on_death_ct"] = (0, 1),
        ["mp_respawn_on_death_t"] = (0, 1),
    };

    private void RegistrarComandosPainel(Dictionary<string, Func<List<string>, object?>> canal)
    {
        canal["acao"] = AcaoPeloPainel;
        canal["matchzy"] = MatchZyPeloPainel;
        canal["ajuste"] = AjustePeloPainel;
        canal["ajustes"] = _ => AjustesPermitidos.Keys.ToDictionary(k => k, k => LerCvar(k));
    }

    /// <summary>O jogador (humano) conectado; o painel age sempre sobre ele.</summary>
    private static CCSPlayerController JogadorDoPainel() =>
        Utilities.GetPlayers().FirstOrDefault(p => p is { IsValid: true, IsBot: false, IsHLTV: false })
        ?? throw new InvalidOperationException("entre no servidor primeiro (nenhum jogador conectado)");

    private static string[] ArgsConferidos(IEnumerable<string> args)
    {
        var lista = args.ToArray();
        if (lista.Length > 8) throw new InvalidOperationException("argumentos demais");
        foreach (var a in lista)
            if (!ArgValido.IsMatch(a)) throw new InvalidOperationException($"argumento invalido: {a}");
        return lista;
    }

    private object? AcaoPeloPainel(List<string> args)
    {
        var nome = args.FirstOrDefault() ?? "";
        if (!_comandos.TryGetValue(nome, out var acao)) throw new InvalidOperationException($"acao nao permitida: {nome}");
        var resto = ArgsConferidos(args.Skip(1));
        var p = JogadorDoPainel();
        Server.NextFrame(() =>
        {
            if (p.IsValid) acao(p, resto);
        });
        return "ok";
    }

    private object? MatchZyPeloPainel(List<string> args)
    {
        var nome = args.FirstOrDefault() ?? "";
        if (!ComandosMatchZy.TryGetValue(nome, out var maxArgs)) throw new InvalidOperationException($"comando nao permitido: {nome}");
        var resto = ArgsConferidos(args.Skip(1));
        if (resto.Length > maxArgs || resto.Any(a => !int.TryParse(a, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) || n is < 0 or > 99))
            throw new InvalidOperationException("argumento invalido");
        var p = JogadorDoPainel();
        var texto = string.Join(' ', new[] { "." + nome.ToLowerInvariant() }.Concat(resto));
        // O MatchZy le os comandos de treino do chat: o servidor executa o "say" como se fosse o jogador.
        Server.NextFrame(() =>
        {
            if (p.IsValid) p.ExecuteClientCommandFromServer($"say {texto}");
        });
        return "ok";
    }

    private object? AjustePeloPainel(List<string> args)
    {
        if (args.Count != 2) throw new InvalidOperationException("uso: ajuste <variavel> <valor>");
        if (!AjustesPermitidos.TryGetValue(args[0], out var faixa)) throw new InvalidOperationException($"ajuste nao permitido: {args[0]}");
        if (!float.TryParse(args[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var v) || float.IsNaN(v) || v < faixa.Min || v > faixa.Max)
            throw new InvalidOperationException(FormattableString.Invariant($"valor fora da faixa {faixa.Min}..{faixa.Max}"));
        var nome = args[0].ToLowerInvariant();
        var valor = v.ToString(CultureInfo.InvariantCulture);
        Server.NextFrame(() => Server.ExecuteCommand($"{nome} {valor}"));
        return new { nome, valor };
    }

    private static string? LerCvar(string nome)
    {
        try
        {
            var c = ConVar.Find(nome);
            if (c == null) return null;
            return c.Type switch
            {
                ConVarType.Bool => c.GetPrimitiveValue<bool>() ? "1" : "0",
                ConVarType.Float32 => c.GetPrimitiveValue<float>().ToString(CultureInfo.InvariantCulture),
                ConVarType.Int32 => c.GetPrimitiveValue<int>().ToString(CultureInfo.InvariantCulture),
                _ => c.StringValue,
            };
        }
        catch
        {
            return null;
        }
    }
}
