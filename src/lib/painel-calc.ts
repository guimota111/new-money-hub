// Contas do painel (puras, rodam no cliente). "Ao vivo" = posição x cotação
// mais recente; o histórico vem dos snapshots diários das 18h.

import { shiftDays } from "@/lib/granularity";
import type { CloseRow, PainelAsset, Quotes, SeriesRow } from "@/lib/painel-types";

export interface Point {
  d: string;
  v: number;
}

export function assetValue(asset: PainelAsset, quotes: Quotes): number {
  if (asset.classSlug === "conta_corrente") return asset.quantity;
  const quote = asset.instrumentId ? quotes[asset.instrumentId]?.price : null;
  return asset.quantity * (quote ?? asset.averagePrice ?? 0);
}

/** resultado sobre o custo, em BRL ou US$ conforme o ativo */
export function assetResult(
  asset: PainelAsset,
  quotes: Quotes,
): { amount: number; pct: number } | null {
  if (asset.applied != null) {
    const amount = asset.quantity - asset.applied;
    return { amount, pct: (amount / asset.applied) * 100 };
  }
  const quote = asset.instrumentId ? quotes[asset.instrumentId] : null;
  const price = asset.usd ? quote?.native : quote?.price;
  if (price == null || !asset.averagePrice) return null;
  return {
    amount: (price - asset.averagePrice) * asset.quantity,
    pct: (price / asset.averagePrice - 1) * 100,
  };
}

/** patrimônio por dia somado entre as pessoas da visão, só até ontem */
export function pastPoints(series: SeriesRow[], userIds: Set<string>, today: string): Point[] {
  const byDay = new Map<string, number>();
  for (const row of series) {
    if (row.d >= today || !userIds.has(row.u)) continue;
    byDay.set(row.d, (byDay.get(row.d) ?? 0) + row.v);
  }
  return [...byDay.entries()].map(([d, v]) => ({ d, v })).sort((a, b) => a.d.localeCompare(b.d));
}

/** último ponto em ou antes do dia */
export function pointAt(points: Point[], day: string): Point | null {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].d <= day) return points[i];
  return null;
}

export interface Change {
  amount: number;
  pct: number;
}

export function change(from: number, to: number): Change | null {
  return from > 0 ? { amount: to - from, pct: (to / from - 1) * 100 } : null;
}

/** instrumento -> preço no último fechamento em ou antes do dia */
export function pricesAt(closes: CloseRow[], day: string): Map<string, number> {
  const best = new Map<string, CloseRow>();
  for (const row of closes) {
    if (row.d > day) continue;
    const current = best.get(row.i);
    if (!current || row.d > current.d) best.set(row.i, row);
  }
  return new Map([...best].map(([i, row]) => [i, row.p]));
}

export interface Mover extends Change {
  key: string;
  name: string;
  classSlug: string;
}

/** variação por PREÇO desde a base; o mesmo papel das duas pessoas soma */
export function movers(
  assets: PainelAsset[],
  quotes: Quotes,
  base: Map<string, number>,
): Mover[] {
  const out = new Map<string, Mover>();
  for (const a of assets) {
    if (!a.instrumentId || a.classSlug === "conta_corrente" || a.quantity === 0) continue;
    const now = quotes[a.instrumentId]?.price;
    const before = base.get(a.instrumentId);
    if (now == null || !before) continue;
    const row = out.get(a.instrumentId) ?? {
      key: a.instrumentId,
      name: a.name,
      classSlug: a.classSlug,
      amount: 0,
      pct: (now / before - 1) * 100,
    };
    row.amount += (now - before) * a.quantity;
    out.set(a.instrumentId, row);
  }
  return [...out.values()].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

/** marcos redondos: o passo cresce junto com o patrimônio */
export function milestone(value: number): { prev: number; next: number } {
  const step =
    value < 10_000 ? 1_000
    : value < 100_000 ? 10_000
    : value < 500_000 ? 50_000
    : value < 1_000_000 ? 100_000
    : value < 5_000_000 ? 250_000
    : 1_000_000;
  const prev = Math.floor(Math.max(0, value) / step) * step;
  return { prev, next: prev + step };
}

/** dias até o alvo no ritmo médio dos últimos 90 dias; null se não dá para estimar */
export function daysToTarget(points: Point[], live: number, today: string, target: number) {
  const from = pointAt(points, shiftDays(today, -90)) ?? points[0];
  if (!from) return null;
  const days = (Date.parse(today) - Date.parse(from.d)) / 86_400_000;
  const perDay = (live - from.v) / days;
  if (days < 30 || perDay <= 0) return null;
  const left = Math.ceil((target - live) / perDay);
  return left <= 3650 ? left : null;
}

export interface MonthRow extends Change {
  ym: string;
  close: number;
}

/** variação mês a mês (fechamento contra fechamento), com o mês atual ao vivo */
export function monthly(points: Point[], live: number, today: string): MonthRow[] {
  const closes = new Map<string, number>();
  for (const p of points) closes.set(p.d.slice(0, 7), p.v);
  closes.set(today.slice(0, 7), live);
  const rows = [...closes.entries()];
  const out: MonthRow[] = [];
  for (let i = 1; i < rows.length; i++) {
    const delta = change(rows[i - 1][1], rows[i][1]);
    if (delta) out.push({ ym: rows[i][0], close: rows[i][1], ...delta });
  }
  return out;
}
