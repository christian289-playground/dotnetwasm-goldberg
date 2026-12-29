using System.Text.Json;
using System.Text.Json.Serialization;

public sealed record Placed
{
    public string K { get; set; } = "";     // 종류
    public double X { get; set; }
    public double Y { get; set; }
    public double R { get; set; }           // 회전(도, 반시계 방향)
    public double S { get; set; }           // 종류별 크기: 길이, 폭, 높이, 공 무게
}

public sealed record Design
{
    public int V { get; set; }
    public string Name { get; set; } = "";
    public Placed? Ball { get; set; }
    public Placed? Cabinet { get; set; }
    public List<Placed>? Parts { get; set; }
}

public sealed record Kind(string Name, double Turn, double Min, double Max, double Usual);
public sealed record Issue(int Part, string Kind, string Text);
public sealed record Slot(int Part, string Role);
public sealed record Setup(Design? Design, List<Issue> Issues, List<Slot> Bodies, double[] Poses, bool Blocked, string? Error);
public sealed record Happening(int Part, int Cause, double T);
public sealed record Score(int Total, int Goal, int Links, int Parts, int Time);
public sealed record Outcome(string State, string Text, double Time, double Open, List<Happening> Events, List<int> Path, Score Score);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, PropertyNameCaseInsensitive = true)]
[JsonSerializable(typeof(Design))]
[JsonSerializable(typeof(Setup))]
[JsonSerializable(typeof(Dictionary<string, Kind>))]
[JsonSerializable(typeof(Outcome))]
public sealed partial class Json : JsonSerializerContext;

public sealed class DesignException(string message) : Exception(message);

/// <summary>설계를 강체로 조립하고, 공에서 시작한 힘의 전달 경로를 추적해 퍼즐을 판정한다.</summary>
public sealed class Machine
{
    public const double Width = 14, Height = 8, Travel = .8, Needed = .7;
    const double DrawerFriction = 15, LatchImpulse = .12, Patience = 8;
    const int MostParts = 40;

    // 종류, 이름, 회전 범위, 크기 범위와 기본값
    public static readonly Dictionary<string, Kind> Kinds = new()
    {
        ["ball"] = new("공", 0, .5, 2.5, 1),
        ["cabinet"] = new("서랍장", 0, 1, 1, 1),
        ["ramp"] = new("경사로", 180, .8, 4, 2.4),
        ["lever"] = new("레버", 20, 1.6, 3.6, 2.6),
        ["pulley"] = new("도르래", 0, .8, 3, 1.4),
        ["domino"] = new("도미노", 180, .6, 1.3, .9),
        ["block"] = new("쇠블록", 180, .4, .8, .6),
        ["pad"] = new("튕김판", 180, .6, 1.6, 1),
        ["box"] = new("상자", 180, .5, 1, .65),
        ["hammer"] = new("망치", 170, 1, 1, 1),
    };

    public readonly Design Design;
    public readonly List<Issue> Issues = [];
    public readonly World World = new();
    readonly List<Placed> parts;
    readonly Body ball, drawer;
    readonly double closedX;
    readonly List<(Rope Rope, Body Wheel, double Start)> ropes = [];
    readonly List<Happening> events = [];
    readonly bool[] acted;
    readonly int[] cause, touched;
    readonly List<(Body B, double X, double Y, double A)> rest = [];
    double quiet, ended;
    int steps;
    public string State { get; private set; } = "running";
    public int EventCount => events.Count;
    public double Time => State == "running" ? steps * World.Step : ended;
    public double Open => Math.Clamp((closedX - drawer.X) / Travel, 0, 1);
    public bool Blocked => Issues.Any(i => i.Kind == "overlap");

    public static Design Parse(string json)
    {
        Design? d;
        try { d = JsonSerializer.Deserialize(json, Json.Default.Design); }
        catch (JsonException) { throw new DesignException("설계 JSON 형식이 올바르지 않습니다."); }
        if (d is not { V: 1, Ball: not null, Cabinet: not null, Parts: not null }) throw new DesignException("골드버그 장치 설계(버전 1)가 아닙니다.");
        if (d.Parts.Count > MostParts) throw new DesignException($"부품은 {MostParts}개까지 놓을 수 있습니다.");
        d.Name = d.Name is null ? "" : d.Name.Length > 40 ? d.Name[..40] : d.Name;
        foreach (var p in d.Parts)
            if (p?.K is null or "ball" or "cabinet" || !Kinds.ContainsKey(p.K)) throw new DesignException($"알 수 없는 부품입니다: {p?.K}");
        d.Ball.K = "ball"; d.Cabinet.K = "cabinet";
        foreach (var p in d.Parts.Append(d.Ball).Append(d.Cabinet))
        {
            var kind = Kinds[p.K];
            p.X = Round(Math.Clamp(p.X, 0, Width)); p.Y = Round(Math.Clamp(p.Y, 0, Height));
            p.R = Round(Math.Clamp(p.R, -kind.Turn, kind.Turn));
            p.S = Round(p.S <= 0 ? kind.Usual : Math.Clamp(p.S, kind.Min, kind.Max));
        }
        d.Cabinet.X = Math.Clamp(d.Cabinet.X, 3, Width - .7); d.Cabinet.Y = Math.Clamp(d.Cabinet.Y, 0, 4.5);
        return d;
    }

    static double Round(double v) => Math.Round(v, 3);

    public Machine(Design design)
    {
        Design = design;
        parts = [design.Ball!, design.Cabinet!, .. design.Parts!];
        acted = new bool[parts.Count];
        cause = new int[parts.Count]; touched = new int[parts.Count];
        Array.Fill(cause, -1); Array.Fill(touched, -1);

        var floor = World.Add(-1, "floor");
        World.Box(floor, Width / 2, -.5, Width + 3, 1);
        floor.Friction = .6;
        floor.Place(0, 0, 0);

        var b = ball = World.Add(0, "ball");
        World.Circle(b, 0, 0, .18);
        (b.Friction, b.Bounce, b.Spin) = (.5, .15, .8);
        b.Place(design.Ball!.X, design.Ball.Y, 0, design.Ball.S);

        var c = design.Cabinet!;
        var shell = World.Add(1, "cabinet");
        World.Box(shell, 0, 1.315, 1.1, 2.63);
        shell.Friction = .4;
        shell.Place(c.X, c.Y, 0);
        drawer = World.Add(1, "drawer");
        World.Box(drawer, -.01, 1.97, 1.1, 1.2);
        drawer.Friction = .3;
        drawer.Place(c.X, c.Y, 0, 2.5);
        drawer.Rail();
        closedX = drawer.X;
        World.Joints.Add(new Slide(drawer, closedX - Travel, closedX, DrawerFriction));

        for (int i = 2; i < parts.Count; i++) Build(i, parts[i]);
        Examine();
    }

    void Build(int i, Placed p)
    {
        var b = World.Add(i, p.K);
        switch (p.K)
        {
            case "ramp":
                World.Box(b, 0, 0, p.S, .12);
                b.Friction = .5;
                b.Place(p.X, p.Y, p.R);
                break;
            case "pad":
                World.Box(b, 0, 0, p.S, .2);
                b.Bounce = .85;
                b.Place(p.X, p.Y, p.R);
                break;
            case "domino":
                World.Box(b, 0, 0, .16, p.S);
                b.Friction = .4;
                b.Place(p.X, p.Y, p.R, .5 * p.S);
                break;
            case "block":
                World.Box(b, 0, 0, p.S, p.S);
                b.Friction = .35;
                b.Place(p.X, p.Y, p.R, 7 * p.S * p.S);
                break;
            case "box":
                World.Box(b, 0, 0, p.S, p.S * .73);
                b.Friction = .35;
                b.Place(p.X, p.Y, p.R, 1.4 * p.S * p.S);
                break;
            case "lever":
                World.Box(b, 0, 0, p.S, .12);
                b.Friction = .6;
                b.Place(p.X, p.Y, p.R, .5 * p.S);
                World.Joints.Add(new Pivot(b, p.X, p.Y, -20 * Math.PI / 180, 20 * Math.PI / 180, .25));
                break;
            case "hammer":
                World.Box(b, 0, -.78, .16, 1.3);
                World.Box(b, 0, -1.54, .56, .31);
                (b.Bounce, b.Spin) = (.2, .4);
                b.Place(p.X, p.Y, p.R, .3, 1.7);
                b.Hold();
                World.Joints.Add(new Pivot(b, p.X, p.Y, -1e9, 1e9, .05));
                break;
            case "pulley":
                b.Role = "wheel";
                World.Circle(b, 0, 0, .3);
                b.Friction = .2;
                b.Place(p.X, p.Y, 0);
                var bucket = World.Add(i, "bucket");
                World.Box(bucket, 0, .035, .8, .07);
                World.Polygon(bucket, -.44, 0, -.37, 0, -.51, .92, -.58, .92);
                World.Polygon(bucket, .37, 0, .44, 0, .58, .92, .51, .92);
                (bucket.Friction, bucket.Spin) = (.5, 1.5);
                bucket.Place(p.X - .3, p.Y - p.S - .83, 0, .4, .3, .3);
                double hx = drawer.FrameX - .56 - p.X, hy = drawer.FrameY + 2.36 - p.Y, d = Math.Sqrt(hx * hx + hy * hy);
                if (hx < Travel + .3) { Issues.Add(new(i, "rope", "도르래는 서랍 손잡이보다 1.1칸 이상 왼쪽에 놓아야 줄이 연결됩니다.")); break; }
                // 손잡이에서 바퀴 위쪽으로 그은 접선
                double turn = Math.Atan2(hy, hx) + Math.Acos(.3 / d);
                var rope = new Rope(bucket, 0, .83, p.X - .3, p.Y, drawer, -.56, 2.36, p.X + .3 * Math.Cos(turn), p.Y + .3 * Math.Sin(turn));
                World.Joints.Add(rope); ropes.Add((rope, b, rope.ALength));
                break;
        }
    }

    string Name(int part) => Kinds[parts[part].K].Name;

    /// <summary>실행 전 검사: 겹친 부품과 공을 놓기 전부터 스스로 움직이는 부품을 찾는다.</summary>
    void Examine()
    {
        World.Collide(everything: true);
        foreach (var c in World.Contacts)
        {
            Body a = c.A.Body, b = c.B.Body;
            if (a.Mass == 0 && b.Mass == 0 || World.Deepest(c) > -.06) continue;
            foreach (int part in new[] { a.Part, b.Part })
                if (part >= 0 && !Issues.Exists(i => i.Part == part && i.Kind == "overlap"))
                    Issues.Add(new(part, "overlap", $"{Name(part)}: 다른 부품이나 바닥과 겹쳐 있습니다."));
        }
    }

    /// <summary>공을 붙잡은 채 0.5초 동안 자리를 잡힌 뒤 쉬는 부품을 재운다.</summary>
    public void Settle()
    {
        var before = World.Bodies.ConvertAll(b => (b, x: b.X, y: b.Y, c: b.C, s: b.S, a: b.Angle));
        ball.Hold();
        for (int i = 0; i < 120; i++) World.Advance();
        ball.Release();
        foreach (var (b, x, y, c, s, a) in before)
        {
            if (b.Mass == 0) continue;
            if (Math.Abs(b.X - x) + Math.Abs(b.Y - y) + Math.Abs(b.Angle - a) > .12)
            {
                (b.X, b.Y, b.C, b.S, b.Angle) = (x, y, c, s, a);
                acted[b.Part] = true;
                if (!Issues.Exists(i => i.Part == b.Part && i.Kind == "loose"))
                    Issues.Add(new(b.Part, "loose", $"{Name(b.Part)}: 받쳐 주는 것이 없어 공보다 먼저 움직입니다."));
            }
            else b.Asleep = b != ball;
            b.Vx = b.Vy = b.W = 0;
            b.Refresh();
            rest.Add((b, b.X, b.Y, b.Angle));
        }
        acted[0] = true;
        events.Add(new(0, -1, 0));
    }

    public void Advance()
    {
        World.Advance();
        steps++;
        Track();
        if (State != "running") return;
        if (Open >= Needed)
        {
            State = Rooted(1) ? "success" : "fail";
            ended = steps * World.Step;
            return;
        }
        bool still = true;
        foreach (var b in World.Bodies)
        {
            if (b.Mass == 0 || b.Asleep || b.Gone || b.Held) continue;
            if (b.Y < -3) { b.Gone = true; b.Hold(); continue; }
            if (b.Vx * b.Vx + b.Vy * b.Vy + .05 * b.W * b.W > .01) still = false;
        }
        quiet = still ? quiet + World.Step : 0;
        if (quiet > .7 || Time - events[^1].T > Patience)
        {
            State = "fail";
            ended = steps * World.Step;
        }
    }

    bool Rooted(int part)
    {
        while (part > 0) part = cause[part];
        return part == 0;
    }

    /// <summary>움직이는 부품이 새 부품에 힘을 전한 순간을 원인과 함께 기록한다.</summary>
    void Track()
    {
        foreach (var c in World.Contacts)
        {
            if (c.Push < 1e-4) continue;
            Touch(c.A.Body, c.B.Body, c.Push); Touch(c.B.Body, c.A.Body, c.Push);
        }
        foreach (var (r, wheel, begin) in ropes)
        {
            wheel.Angle = (r.ALength - begin) / .3;
            if (r.Tension > 0 && acted[r.A.Part]) touched[1] = r.A.Part;
        }
        foreach (var (b, x, y, a) in rest)
        {
            if (b.Asleep || b.Held || acted[b.Part] || touched[b.Part] < 0) continue;
            double dx = b.X - x, dy = b.Y - y;
            if (dx * dx + dy * dy > .0036 || Math.Abs(b.Angle - a) > .08) Act(b.Part, touched[b.Part]);
        }
    }

    void Touch(Body from, Body to, double push)
    {
        if (from.Part < 0 || to.Part < 0 || !acted[from.Part] || from.Mass == 0) return;
        if (to.Held && to.Mass > 0 && !to.Gone && push > LatchImpulse)
        {
            to.Release();
            if (!acted[to.Part]) Act(to.Part, from.Part);
        }
        if (acted[to.Part] || to.Part == 1 && to != drawer) return;
        if (touched[to.Part] < 0 || Rooted(from.Part)) touched[to.Part] = from.Part;
        if (parts[to.Part].K is "ramp" or "pad") Act(to.Part, from.Part);
    }

    void Act(int part, int by)
    {
        acted[part] = true; cause[part] = by;
        events.Add(new(part, by, Round(Time)));
    }

    public double[] Poses()
    {
        var all = World.Bodies;
        var p = new double[(all.Count - 1) * 3];
        for (int i = 1, k = 0; i < all.Count; i++)
        {
            var b = all[i];
            p[k++] = b.FrameX; p[k++] = b.FrameY; p[k++] = b.Angle;
        }
        return p;
    }

    public Setup Describe() => new(Design, Issues, World.Bodies.Skip(1).Select(b => new Slot(b.Part, b.Role)).ToList(), Poses(), Blocked, null);

    public Outcome Report()
    {
        var path = new List<int>();
        if (Rooted(1)) for (int p = 1; p >= 0; p = cause[p]) path.Insert(0, p);
        bool won = State == "success";
        int count = parts.Count - 2, links = Math.Max(0, path.Count - 2);
        var score = won ? new Score(0, 1000, links * 150, -count * 30, -(int)Math.Round(Time * 20)) : new Score(0, 0, 0, 0, 0);
        score = score with { Total = Math.Max(0, score.Goal + score.Links + score.Parts + score.Time) };
        return new(State, Explain(), Round(Time), Round(Open), events, path, score);
    }

    string Explain()
    {
        if (State == "running") return "연쇄 진행 중";
        if (State == "success") return $"공의 힘이 부품 {events.Count(e => e.Part > 1 && Rooted(e.Part))}개를 거쳐 서랍을 열었습니다.";
        if (Open >= Needed) return "서랍은 열렸지만 공에서 시작한 연쇄가 아닙니다. 저절로 움직인 부품을 고정해 보세요.";
        if (ropes.Count == 0) return "서랍 손잡이에 줄을 건 도르래가 없습니다. 도르래를 서랍 왼쪽에 놓아 보세요.";
        if (ropes.Exists(r => acted[r.Rope.A.Part])) return $"양동이는 움직였지만 힘이 모자라 서랍이 {Open * 100:0}%만 열렸습니다. 0.6kg 넘게 담아 보세요.";
        var last = events.FindLast(e => Rooted(e.Part));
        return last is null || last.Part == 0 ? "공이 아무 부품도 건드리지 못했습니다." : $"‘{Name(last.Part)}’에서 연쇄가 끊겼습니다. 다음 부품을 더 가까이 놓아 보세요.";
    }
}
