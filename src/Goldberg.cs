using System.Runtime.InteropServices.JavaScript;
using System.Text.Json;

public static partial class Goldberg
{
    static Machine? machine;

    [JSExport]
    public static string Catalog() => JsonSerializer.Serialize(Machine.Kinds, Json.Default.DictionaryStringKind);

    /// <summary>설계를 검사하고 조립한다. 반환한 자세는 편집 화면이 그대로 그린다.</summary>
    [JSExport]
    public static string Load(string json)
    {
        Setup setup;
        try
        {
            var design = Machine.Parse(json);
            var trial = new Machine(design);
            if (!trial.Blocked) trial.Settle();
            machine = new Machine(design);
            setup = machine.Describe() with { Issues = trial.Issues };
        }
        catch (DesignException e) { setup = new(null, [], [], [], true, e.Message); }
        return JsonSerializer.Serialize(setup, Json.Default.Setup);
    }

    /// <summary>Load로 조립한 장치의 부품을 가라앉히고 공을 놓을 준비를 한다.</summary>
    [JSExport]
    public static void Start() => machine!.Settle();

    /// <summary>[진행 상태, 시간, 서랍 열림, 사건 수, 물체마다 x·y·각도…]를 한 번에 돌려준다.</summary>
    [JSExport]
    public static double[] Step(int count)
    {
        var m = machine!;
        for (int i = 0; i < count; i++) m.Advance();
        return [m.State == "running" ? 0 : m.State == "success" ? 1 : 2, m.Time, m.Open, m.EventCount, .. m.Poses()];
    }

    [JSExport]
    public static string Report() => JsonSerializer.Serialize(machine!.Report(), Json.Default.Outcome);
}
