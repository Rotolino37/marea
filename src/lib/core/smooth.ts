// Curve morbide senza sovraelongazioni: interpolazione cubica monotona (Fritsch–Carlson).
export type Pt = [number, number];

export function monotonePath(pts: Pt[], move = true): string {
  const n = pts.length;
  if (!n) return '';
  const f = (v: number) => v.toFixed(1);
  if (n < 3) return pts.map((p, i) => `${i === 0 && move ? 'M' : 'L'}${f(p[0])} ${f(p[1])}`).join('');
  const dx: number[] = [], dy: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    dy[i] = pts[i + 1][1] - pts[i][1];
    m[i] = dx[i] ? dy[i] / dx[i] : 0;
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) t[i] = 0;
    else {
      const w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1];
      t[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
    }
  }
  t[n - 1] = m[n - 2];
  let d = `${move ? 'M' : 'L'}${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${f(pts[i][0] + h)} ${f(pts[i][1] + t[i] * h)} ${f(pts[i + 1][0] - h)} ${f(pts[i + 1][1] - t[i + 1] * h)} ${f(pts[i + 1][0])} ${f(pts[i + 1][1])}`;
  }
  return d;
}

/** Riduce una serie lunga mantenendo minimi e massimi locali (Largest-Triangle-Three-Buckets semplificato). */
export function downsample<T>(data: T[], max: number, y: (d: T) => number): T[] {
  if (data.length <= max) return data;
  const out: T[] = [data[0]];
  const bucket = (data.length - 2) / (max - 2);
  let a = 0;
  for (let i = 0; i < max - 2; i++) {
    const s = Math.floor((i + 1) * bucket) + 1, e = Math.min(Math.floor((i + 2) * bucket) + 1, data.length);
    const ns = Math.min(e, data.length - 1), ne = Math.min(Math.floor((i + 3) * bucket) + 1, data.length);
    let avgX = 0, avgY = 0, cnt = 0;
    for (let j = ns; j < ne; j++) { avgX += j; avgY += y(data[j]); cnt++; }
    if (cnt) { avgX /= cnt; avgY /= cnt; }
    let best = s, bestArea = -1;
    for (let j = s; j < e; j++) {
      const area = Math.abs((a - avgX) * (y(data[j]) - y(data[a])) - (a - j) * (avgY - y(data[a])));
      if (area > bestArea) { bestArea = area; best = j; }
    }
    out.push(data[best]); a = best;
  }
  out.push(data[data.length - 1]);
  return out;
}

export function niceTicks(min: number, max: number, n = 5): number[] {
  if (!(max > min)) max = min + 1;
  const step0 = (max - min) / n, mag = Math.pow(10, Math.floor(Math.log10(step0))), r = step0 / mag;
  const step = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step + step / 2; v += step) out.push(+v.toFixed(8));
  return out;
}
