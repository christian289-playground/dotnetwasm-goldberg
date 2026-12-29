/// <summary>
/// 작업대 평면(x 오른쪽, y 위)의 강체 해석기. 볼록 다각형과 원, 충돌·마찰·반발, 회전축, 서랍 레일, 줄을
/// 순차 충격량으로 푼다. 계산 순서가 고정되어 같은 설계는 항상 같은 결과를 낸다.
/// </summary>
public sealed class Shape
{
    public required Body Body;
    public int Id;
    public double Radius;                      // 0보다 크면 원, 아니면 다각형
    public double Cx, Cy;                      // 원의 부품 좌표 중심
    public double[] Lx = [], Ly = [];          // 다각형 꼭짓점(반시계 방향)
    public double[] X = [], Y = [], Nx = [], Ny = [];
    public double Wx, Wy, MinX, MinY, MaxX, MaxY;

    public void Refresh()
    {
        var b = Body;
        if (Radius > 0)
        {
            Wx = b.X + b.C * (Cx - b.Cx) - b.S * (Cy - b.Cy);
            Wy = b.Y + b.S * (Cx - b.Cx) + b.C * (Cy - b.Cy);
            MinX = Wx - Radius; MaxX = Wx + Radius; MinY = Wy - Radius; MaxY = Wy + Radius;
            return;
        }
        MinX = MinY = double.MaxValue; MaxX = MaxY = double.MinValue;
        int n = Lx.Length;
        for (int i = 0; i < n; i++)
        {
            double lx = Lx[i] - b.Cx, ly = Ly[i] - b.Cy;
            double x = X[i] = b.X + b.C * lx - b.S * ly, y = Y[i] = b.Y + b.S * lx + b.C * ly;
            if (x < MinX) MinX = x; if (x > MaxX) MaxX = x;
            if (y < MinY) MinY = y; if (y > MaxY) MaxY = y;
        }
        for (int i = 0; i < n; i++)
        {
            int j = i + 1 == n ? 0 : i + 1;
            double ex = X[j] - X[i], ey = Y[j] - Y[i], l = Math.Sqrt(ex * ex + ey * ey);
            Nx[i] = ey / l; Ny[i] = -ex / l;
        }
    }
}

public sealed class Body
{
    public int Part;
    public string Role = "";
    public readonly List<Shape> Shapes = [];
    public double X, Y, C = 1, S, Angle, Vx, Vy, W;  // 질량 중심의 위치와 속도
    public double Cx, Cy;                            // 부품 좌표에서 본 질량 중심
    public double Mass, Imx, Imy, Ii;
    public double Friction = .5, Bounce = .05, Spin = .05, Drag = .02;
    public bool Asleep, Held, Gone;
    double imx, imy, ii;

    public bool Moves => Imx > 0;
    public double FrameX => X - (C * Cx - S * Cy);
    public double FrameY => Y - (S * Cx + C * Cy);

    /// <summary>도형별 질량으로 질량 중심과 관성을 정하고 부품 원점을 (x, y)에 놓는다.</summary>
    public void Place(double x, double y, double degrees, params double[] masses)
    {
        double sx = 0, sy = 0, inertia = 0;
        Mass = 0;
        for (int k = 0; k < masses.Length; k++)
        {
            var (cx, cy, i) = Moments(Shapes[k]);
            double m = masses[k];
            Mass += m; sx += m * cx; sy += m * cy;
            inertia += m * (i + cx * cx + cy * cy);
        }
        if (Mass > 0)
        {
            Cx = sx / Mass; Cy = sy / Mass;
            imx = imy = 1 / Mass; ii = 1 / (inertia - Mass * (Cx * Cx + Cy * Cy));
        }
        Imx = imx; Imy = imy; Ii = ii;
        SetPose(x, y, degrees);
    }

    public void SetPose(double x, double y, double degrees)
    {
        Angle = degrees * Math.PI / 180;
        // 플랫폼별 삼각함수의 마지막 자리 차이를 없앤다.
        C = Math.Round(Math.Cos(Angle), 12); S = Math.Round(Math.Sin(Angle), 12);
        X = x + C * Cx - S * Cy; Y = y + S * Cx + C * Cy;
        Vx = Vy = W = 0;
        Refresh();
    }

    /// <summary>수평으로만 움직이는 레일.</summary>
    public void Rail() { imy = Imy = 0; ii = Ii = 0; }
    public void Hold() { Held = true; Imx = Imy = Ii = 0; Vx = Vy = W = 0; }
    public void Release() { Held = Asleep = false; Imx = imx; Imy = imy; Ii = ii; }
    public void Refresh() { foreach (var s in Shapes) s.Refresh(); }

    static (double, double, double) Moments(Shape s)
    {
        if (s.Radius > 0) return (s.Cx, s.Cy, s.Radius * s.Radius * .45);
        double area = 0, cx = 0, cy = 0, i = 0;
        for (int a = 0, n = s.Lx.Length; a < n; a++)
        {
            int b = (a + 1) % n;
            double x0 = s.Lx[a], y0 = s.Ly[a], x1 = s.Lx[b], y1 = s.Ly[b], d = x0 * y1 - x1 * y0;
            area += d / 2; cx += d * (x0 + x1) / 6; cy += d * (y0 + y1) / 6;
            i += d * (x0 * x0 + x0 * x1 + x1 * x1 + y0 * y0 + y0 * y1 + y1 * y1) / 12;
        }
        cx /= area; cy /= area;
        return (cx, cy, i / area - cx * cx - cy * cy);
    }
}

public sealed class Contact
{
    public required Shape A, B;
    public double Nx, Ny;
    public int Count;
    public int Frame;
    public readonly Point[] Points = [new(), new()];
    public double Friction, Bounce;

    public sealed class Point
    {
        public double X, Y, Gap, Pn, Pt, Kn, Kt, Bias, Rax, Ray, Rbx, Rby;
        public int Id;
    }

    public double Push => Count == 0 ? 0 : Count == 1 ? Points[0].Pn : Points[0].Pn + Points[1].Pn;
}

public interface IJoint
{
    void Prepare(double h);
    void Solve(double h);
}

/// <summary>벽에 고정된 회전축. 각도 제한과 축 마찰을 가진다.</summary>
public sealed class Pivot(Body b, double wx, double wy, double min, double max, double friction) : IJoint
{
    double rx, ry, k11, k12, k22, bx, by, px, py, pLimit, pFriction, limitBias;
    int limit;

    public void Prepare(double h)
    {
        if (!b.Moves || b.Asleep) { px = py = pLimit = pFriction = 0; return; }
        rx = -(b.C * b.Cx - b.S * b.Cy); ry = -(b.S * b.Cx + b.C * b.Cy);
        k11 = b.Imx + b.Ii * ry * ry; k12 = -b.Ii * rx * ry; k22 = b.Imy + b.Ii * rx * rx;
        bx = .2 / h * (b.X + rx - wx); by = .2 / h * (b.Y + ry - wy);
        int now = b.Angle <= min ? -1 : b.Angle >= max ? 1 : 0;
        if (now != limit) pLimit = 0;
        limit = now;
        limitBias = .2 / h * (now < 0 ? b.Angle - min : b.Angle - max);
        pFriction = 0;
        b.Vx += b.Imx * px; b.Vy += b.Imy * py;
        b.W += b.Ii * (rx * py - ry * px + pLimit);
    }

    public void Solve(double h)
    {
        if (!b.Moves || b.Asleep) return;
        double old = pFriction;
        pFriction = Math.Clamp(old - b.W / b.Ii, -friction * h, friction * h);
        b.W += b.Ii * (pFriction - old);
        if (limit != 0)
        {
            old = pLimit;
            double p = old - (b.W + limitBias) / b.Ii;
            pLimit = limit < 0 ? Math.Max(0, p) : Math.Min(0, p);
            b.W += b.Ii * (pLimit - old);
        }
        double cx = -(b.Vx - b.W * ry + bx), cy = -(b.Vy + b.W * rx + by), det = k11 * k22 - k12 * k12;
        double ix = (k22 * cx - k12 * cy) / det, iy = (k11 * cy - k12 * cx) / det;
        px += ix; py += iy;
        b.Vx += b.Imx * ix; b.Vy += b.Imy * iy; b.W += b.Ii * (rx * iy - ry * ix);
    }
}

/// <summary>서랍 레일의 양 끝과 미끄럼 마찰.</summary>
public sealed class Slide(Body b, double min, double max, double friction) : IJoint
{
    double pFriction, pMin, pMax;

    public void Prepare(double h) => pFriction = pMin = pMax = 0;

    public void Solve(double h)
    {
        if (!b.Moves || b.Asleep) return;
        double old = pFriction;
        pFriction = Math.Clamp(old - b.Vx * b.Mass, -friction * h, friction * h);
        b.Vx += b.Imx * (pFriction - old);
        old = pMin; pMin = Math.Max(0, old - (b.Vx + Math.Max(0, b.X - min) / h) * b.Mass);
        b.Vx += b.Imx * (pMin - old);
        old = pMax; pMax = Math.Min(0, old - (b.Vx - Math.Max(0, max - b.X) / h) * b.Mass);
        b.Vx += b.Imx * (pMax - old);
    }
}

/// <summary>도르래를 넘는 늘어나지 않는 줄. 당기기만 하고 밀지는 못한다.</summary>
public sealed class Rope(Body a, double alx, double aly, double pax, double pay,
    Body b, double blx, double bly, double pbx, double pby) : IJoint
{
    readonly double length = Side(a, alx, aly, pax, pay).L + Side(b, blx, bly, pbx, pby).L;
    double uax, uay, ubx, uby, ca, cb, k, p, bias;

    public Body A => a;
    public Body B => b;
    public double Tension { get; private set; }
    public double ALength => Side(a, alx, aly, pax, pay).L;

    static (double X, double Y, double Rx, double Ry, double L) Side(Body q, double lx, double ly, double px, double py)
    {
        double rx = q.C * (lx - q.Cx) - q.S * (ly - q.Cy), ry = q.S * (lx - q.Cx) + q.C * (ly - q.Cy);
        double dx = q.X + rx - px, dy = q.Y + ry - py, l = Math.Max(1e-6, Math.Sqrt(dx * dx + dy * dy));
        return (dx / l, dy / l, rx, ry, l);
    }

    public void Prepare(double h)
    {
        if (a.Asleep && b.Asleep) { p = Tension = 0; return; }
        a.Asleep = b.Asleep = false;
        var s = Side(a, alx, aly, pax, pay); var t = Side(b, blx, bly, pbx, pby);
        (uax, uay, ubx, uby) = (s.X, s.Y, t.X, t.Y);
        ca = s.Rx * uay - s.Ry * uax; cb = t.Rx * uby - t.Ry * ubx;
        k = a.Imx * uax * uax + a.Imy * uay * uay + a.Ii * ca * ca + b.Imx * ubx * ubx + b.Imy * uby * uby + b.Ii * cb * cb;
        double stretch = s.L + t.L - length;
        bias = stretch > 0 ? .2 * stretch / h : stretch / h;
        Apply(p);
    }

    public void Solve(double h)
    {
        if (a.Asleep || k <= 0) return;
        double speed = uax * a.Vx + uay * a.Vy + ca * a.W + ubx * b.Vx + uby * b.Vy + cb * b.W;
        double old = p;
        p = Math.Min(0, old - (speed + bias) / k);
        Apply(p - old);
        Tension = -p / h;
    }

    void Apply(double q)
    {
        a.Vx += a.Imx * uax * q; a.Vy += a.Imy * uay * q; a.W += a.Ii * ca * q;
        b.Vx += b.Imx * ubx * q; b.Vy += b.Imy * uby * q; b.W += b.Ii * cb * q;
    }
}

public sealed class World
{
    public const double Step = 1.0 / 240, Gravity = 9.81;
    const double Slop = .004, Margin = .02;
    const int Iterations = 10;

    public readonly List<Body> Bodies = [];
    public readonly List<IJoint> Joints = [];
    public readonly List<Contact> Contacts = [];
    readonly List<Shape> shapes = [];
    readonly Dictionary<(int, int), Contact> cache = [];
    int frame;

    public Body Add(int part, string role)
    {
        var b = new Body { Part = part, Role = role };
        Bodies.Add(b);
        return b;
    }

    public Shape Circle(Body b, double x, double y, double radius) => Register(new Shape { Body = b, Cx = x, Cy = y, Radius = radius });

    public Shape Box(Body b, double x, double y, double w, double h) =>
        Polygon(b, x - w / 2, y - h / 2, x + w / 2, y - h / 2, x + w / 2, y + h / 2, x - w / 2, y + h / 2);

    public Shape Polygon(Body b, params double[] xy)
    {
        int n = xy.Length / 2;
        var s = new Shape { Body = b, Lx = new double[n], Ly = new double[n], X = new double[n], Y = new double[n], Nx = new double[n], Ny = new double[n] };
        for (int i = 0; i < n; i++) { s.Lx[i] = xy[2 * i]; s.Ly[i] = xy[2 * i + 1]; }
        return Register(s);
    }

    Shape Register(Shape s)
    {
        s.Id = shapes.Count;
        shapes.Add(s); s.Body.Shapes.Add(s);
        return s;
    }

    public void Advance()
    {
        foreach (var b in Bodies)
        {
            if (!b.Moves || b.Asleep) continue;
            if (b.Imy > 0) b.Vy -= Gravity * Step;
            double drag = 1 - b.Drag * Step;
            b.Vx *= drag; b.Vy *= drag; b.W *= 1 - b.Spin * Step;
        }
        Collide();
        foreach (var c in Contacts) Prepare(c);
        foreach (var j in Joints) j.Prepare(Step);
        for (int i = 0; i < Iterations; i++)
        {
            foreach (var j in Joints) j.Solve(Step);
            foreach (var c in Contacts) Solve(c);
        }
        foreach (var b in Bodies)
        {
            if (!b.Moves || b.Asleep) continue;
            b.X += b.Vx * Step; b.Y += b.Vy * Step;
            double a = b.W * Step, c = b.C - a * b.S, s = b.S + a * b.C, l = Math.Sqrt(c * c + s * s);
            b.C = c / l; b.S = s / l; b.Angle += a;
            b.Refresh();
        }
    }

    /// <summary>현재 자세에서 맞닿은 도형 쌍을 찾는다. 움직이는 물체가 닿으면 쉬던 물체도 깨어난다.</summary>
    public void Collide(bool everything = false)
    {
        Contacts.Clear();
        frame++;
        for (int i = 0; i < shapes.Count; i++)
        {
            var a = shapes[i];
            if (a.Body.Gone) continue;
            for (int j = i + 1; j < shapes.Count; j++)
            {
                var b = shapes[j];
                if (a.MaxX + Margin < b.MinX || b.MaxX + Margin < a.MinX || a.MaxY + Margin < b.MinY || b.MaxY + Margin < a.MinY) continue;
                if (a.Body.Part == b.Body.Part || b.Body.Gone) continue;
                bool awakeA = a.Body.Moves && !a.Body.Asleep, awakeB = b.Body.Moves && !b.Body.Asleep;
                if (!awakeA && !awakeB && !everything) continue;
                if (!cache.TryGetValue((i, j), out var c))
                    cache[(i, j)] = c = new Contact { A = a, B = b, Friction = Math.Sqrt(a.Body.Friction * b.Body.Friction), Bounce = Math.Max(a.Body.Bounce, b.Body.Bounce) };
                if (c.Frame != frame - 1) c.Count = 0;
                c.Frame = frame;
                Meet(c);
                if (c.Count == 0) continue;
                if (awakeA != awakeB && Deepest(c) <= .002)
                {
                    a.Body.Asleep = false; b.Body.Asleep = false;
                }
                Contacts.Add(c);
            }
        }
    }

    public static double Deepest(Contact c)
    {
        double gap = double.MaxValue;
        for (int i = 0; i < c.Count; i++) gap = Math.Min(gap, c.Points[i].Gap);
        return gap;
    }

    static void Set(Contact c, int slot, double x, double y, double gap, int id, (int Id, double Pn, double Pt) o0, (int Id, double Pn, double Pt) o1)
    {
        var p = c.Points[slot];
        p.X = x; p.Y = y; p.Gap = gap; p.Id = id;
        (p.Pn, p.Pt) = o0.Id == id ? (o0.Pn, o0.Pt) : o1.Id == id ? (o1.Pn, o1.Pt) : (0, 0);
    }

    static void Meet(Contact c)
    {
        var o0 = c.Count > 0 ? (c.Points[0].Id, c.Points[0].Pn, c.Points[0].Pt) : (-1, 0, 0);
        var o1 = c.Count > 1 ? (c.Points[1].Id, c.Points[1].Pn, c.Points[1].Pt) : (-1, 0, 0);
        c.Count = 0;
        Shape a = c.A, b = c.B;
        if (a.Radius > 0 && b.Radius > 0)
        {
            double dx = b.Wx - a.Wx, dy = b.Wy - a.Wy, d = Math.Sqrt(dx * dx + dy * dy), gap = d - a.Radius - b.Radius;
            if (gap > Margin) return;
            (c.Nx, c.Ny) = d > 1e-9 ? (dx / d, dy / d) : (0, 1);
            Set(c, 0, a.Wx + c.Nx * (a.Radius + gap / 2), a.Wy + c.Ny * (a.Radius + gap / 2), gap, 1, o0, o1);
            c.Count = 1;
        }
        else if (a.Radius > 0 || b.Radius > 0)
        {
            bool first = a.Radius > 0;
            var (o, p) = first ? (a, b) : (b, a);
            int n = p.X.Length, best = 0;
            double sep = double.MinValue;
            for (int i = 0; i < n; i++)
            {
                double s = p.Nx[i] * (o.Wx - p.X[i]) + p.Ny[i] * (o.Wy - p.Y[i]);
                if (s > sep) { sep = s; best = i; }
            }
            if (sep > o.Radius + Margin) return;
            int next = (best + 1) % n;
            double nx = p.Nx[best], ny = p.Ny[best];
            if (sep > 0)
            {
                double ex = p.X[next] - p.X[best], ey = p.Y[next] - p.Y[best];
                double t = ((o.Wx - p.X[best]) * ex + (o.Wy - p.Y[best]) * ey) / (ex * ex + ey * ey);
                if (t < 0 || t > 1)
                {
                    int v = t < 0 ? best : next;
                    double dx = o.Wx - p.X[v], dy = o.Wy - p.Y[v];
                    sep = Math.Sqrt(dx * dx + dy * dy);
                    if (sep > o.Radius + Margin) return;
                    nx = dx / sep; ny = dy / sep;
                }
            }
            double g = sep - o.Radius;
            Set(c, 0, o.Wx - nx * (o.Radius + g / 2), o.Wy - ny * (o.Radius + g / 2), g, 1, o0, o1);
            (c.Nx, c.Ny) = first ? (-nx, -ny) : (nx, ny);
            c.Count = 1;
        }
        else Polygons(c, a, b, o0, o1);
    }

    static (double Gap, int Edge) Separation(Shape p, Shape q)
    {
        double best = double.MinValue;
        int edge = 0;
        for (int i = 0; i < p.X.Length; i++)
        {
            double nx = p.Nx[i], ny = p.Ny[i], off = nx * p.X[i] + ny * p.Y[i], low = double.MaxValue;
            for (int k = 0; k < q.X.Length; k++)
            {
                double d = nx * q.X[k] + ny * q.Y[k] - off;
                if (d < low) low = d;
            }
            if (low > best) { best = low; edge = i; }
            if (best > Margin) break;
        }
        return (best, edge);
    }

    static void Polygons(Contact c, Shape a, Shape b, (int, double, double) o0, (int, double, double) o1)
    {
        var (sa, ea) = Separation(a, b);
        if (sa > Margin) return;
        var (sb, eb) = Separation(b, a);
        if (sb > Margin) return;
        bool flip = sb > sa + .0005;
        var (r, q, e) = flip ? (b, a, eb) : (a, b, ea);
        double nx = r.Nx[e], ny = r.Ny[e];
        int m = q.X.Length, inc = 0;
        double low = double.MaxValue;
        for (int i = 0; i < m; i++)
        {
            double d = q.Nx[i] * nx + q.Ny[i] * ny;
            if (d < low) { low = d; inc = i; }
        }
        int e2 = (e + 1) % r.X.Length, j = (inc + 1) % m;
        double tx = -ny, ty = nx, lo = tx * r.X[e] + ty * r.Y[e], hi = tx * r.X[e2] + ty * r.Y[e2];
        double x0 = q.X[inc], y0 = q.Y[inc], x1 = q.X[j], y1 = q.Y[j];
        double t0 = tx * x0 + ty * y0, t1 = tx * x1 + ty * y1;
        if (Math.Max(t0, t1) < lo || Math.Min(t0, t1) > hi) return;
        // 맞닿은 변을 기준 변의 양 끝으로 자른다.
        (double, double) Cut(double x, double y, double t, double ox, double oy, double ot)
        {
            double limit = t < lo ? lo : t > hi ? hi : t;
            if (limit == t) return (x, y);
            double f = (limit - t) / (ot - t);
            return (x + f * (ox - x), y + f * (oy - y));
        }
        var p0 = Cut(x0, y0, t0, x1, y1, t1); var p1 = Cut(x1, y1, t1, x0, y0, t0);
        double off = nx * r.X[e] + ny * r.Y[e];
        int key = (flip ? 4096 : 0) + e * 64 + inc * 4 + 2;
        for (int i = 0; i < 2; i++)
        {
            var (x, y) = i == 0 ? p0 : p1;
            double gap = nx * x + ny * y - off;
            if (gap > Margin) continue;
            Set(c, c.Count++, x - nx * gap / 2, y - ny * gap / 2, gap, key + i, o0, o1);
        }
        (c.Nx, c.Ny) = flip ? (-nx, -ny) : (nx, ny);
    }

    static void Prepare(Contact c)
    {
        Body a = c.A.Body, b = c.B.Body;
        double nx = c.Nx, ny = c.Ny, tx = -ny, ty = nx;
        for (int i = 0; i < c.Count; i++)
        {
            var p = c.Points[i];
            p.Rax = p.X - a.X; p.Ray = p.Y - a.Y; p.Rbx = p.X - b.X; p.Rby = p.Y - b.Y;
            double an = p.Rax * ny - p.Ray * nx, bn = p.Rbx * ny - p.Rby * nx, at = p.Rax * ty - p.Ray * tx, bt = p.Rbx * ty - p.Rby * tx;
            p.Kn = (a.Imx + b.Imx) * nx * nx + (a.Imy + b.Imy) * ny * ny + a.Ii * an * an + b.Ii * bn * bn;
            p.Kt = (a.Imx + b.Imx) * tx * tx + (a.Imy + b.Imy) * ty * ty + a.Ii * at * at + b.Ii * bt * bt;
            double vn = nx * (b.Vx - b.W * p.Rby - a.Vx + a.W * p.Ray) + ny * (b.Vy + b.W * p.Rbx - a.Vy - a.W * p.Rax);
            p.Bias = p.Gap > 0 ? p.Gap / Step : Math.Max(-1.5, .15 / Step * Math.Min(0, p.Gap + Slop));
            if (vn < -.6 && p.Gap < -vn * Step) p.Bias = Math.Min(p.Bias, c.Bounce * vn);
        }
        for (int i = 0; i < c.Count; i++) { var p = c.Points[i]; Apply(a, b, p, nx * p.Pn + tx * p.Pt, ny * p.Pn + ty * p.Pt); }
    }

    static void Solve(Contact c)
    {
        Body a = c.A.Body, b = c.B.Body;
        double nx = c.Nx, ny = c.Ny, tx = -ny, ty = nx;
        for (int i = 0; i < c.Count; i++)
        {
            var p = c.Points[i];
            if (p.Kt <= 0 || p.Kn <= 0) continue;
            double vx = b.Vx - b.W * p.Rby - a.Vx + a.W * p.Ray, vy = b.Vy + b.W * p.Rbx - a.Vy - a.W * p.Rax;
            double old = p.Pt, most = c.Friction * p.Pn;
            p.Pt = Math.Clamp(old - (vx * tx + vy * ty) / p.Kt, -most, most);
            Apply(a, b, p, tx * (p.Pt - old), ty * (p.Pt - old));
            vx = b.Vx - b.W * p.Rby - a.Vx + a.W * p.Ray; vy = b.Vy + b.W * p.Rbx - a.Vy - a.W * p.Rax;
            old = p.Pn;
            p.Pn = Math.Max(0, old - (vx * nx + vy * ny + p.Bias) / p.Kn);
            Apply(a, b, p, nx * (p.Pn - old), ny * (p.Pn - old));
        }
    }

    static void Apply(Body a, Body b, Contact.Point p, double x, double y)
    {
        a.Vx -= a.Imx * x; a.Vy -= a.Imy * y; a.W -= a.Ii * (p.Rax * y - p.Ray * x);
        b.Vx += b.Imx * x; b.Vy += b.Imy * y; b.W += b.Ii * (p.Rbx * y - p.Rby * x);
    }
}
