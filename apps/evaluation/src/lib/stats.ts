export const mean = (xs: readonly number[]) =>
  xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : Number.NaN;

/** Percentile with linear interpolation between ranks (p in 0–100). */
export function percentile(xs: readonly number[], p: number): number {
  if (!xs.length) return Number.NaN;
  const sorted = [...xs].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (rank - lo);
}

export function stdDev(xs: readonly number[]): number {
  if (xs.length < 2) return Number.NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

// Two-sided 95 % Student t critical values by degrees of freedom; 1.96 beyond the table.
const T95 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145,
  2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048,
  2.045, 2.042,
];
const t95 = (df: number) => (df >= 1 && df <= T95.length ? T95[df - 1]! : 1.96);

/** Mean with a 95 % confidence interval (Student t). */
export function meanCi(xs: readonly number[]) {
  const m = mean(xs);
  const half =
    xs.length > 1 ? (t95(xs.length - 1) * stdDev(xs)) / Math.sqrt(xs.length) : Number.NaN;
  return { n: xs.length, mean: m, low: m - half, high: m + half };
}

/** Wilson score interval for a proportion (95 %): honest for rates near 100 %. */
export function wilson(successes: number, n: number, z = 1.96) {
  if (n === 0) return { rate: Number.NaN, low: Number.NaN, high: Number.NaN };
  const p = successes / n;
  const denom = 1 + z ** 2 / n;
  const centre = (p + z ** 2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z ** 2 / (4 * n ** 2))) / denom;
  return { rate: p, low: centre - half, high: centre + half };
}

/**
 * System Usability Scale score (0–100) from ten answers on a 1–5 scale. Odd items are
 * positive (answer − 1), even items negative (5 − answer); the sum is multiplied by 2.5.
 */
export function susScore(answers: readonly number[]): number {
  if (answers.length !== 10 || answers.some((a) => !Number.isInteger(a) || a < 1 || a > 5)) {
    throw new Error('SUS needs ten answers from 1 to 5.');
  }
  const sum = answers.reduce((s, a, i) => s + (i % 2 === 0 ? a - 1 : 5 - a), 0);
  return sum * 2.5;
}

export const round = (x: number, digits = 1) =>
  Number.isFinite(x) ? Number(x.toFixed(digits)) : Number.NaN;
