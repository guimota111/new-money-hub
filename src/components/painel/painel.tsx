"use client";

import { useMemo, useState } from "react";
import { IncomeChart } from "@/components/charts/income-chart";
import { CLASS_COLOR } from "@/lib/chart-colors";
import { formatBRL, formatPercent } from "@/lib/format";
import { bucketLabel, shiftDays, todayBR } from "@/lib/granularity";
import {
  assetValue,
  change,
  daysToTarget,
  milestone,
  monthly,
  movers,
  pastPoints,
  pointAt,
  pricesAt,
  type Change,
} from "@/lib/painel-calc";
import type { PainelData } from "@/lib/painel-types";
import { Carteira } from "./carteira";
import { MonthlyChart, NetWorthChart } from "./charts";
import { useAnimatedNumber, useCookie, useLastVisit, useLiveQuotes } from "./hooks";
import { card, Delta, sectionTitle, Segmented } from "./ui";

const RANGES = [
  { value: "7", label: "7D" },
  { value: "30", label: "1M" },
  { value: "90", label: "3M" },
  { value: "180", label: "6M" },
  { value: "365", label: "1A" },
  { value: "all", label: "Tudo" },
] as const;
type Range = (typeof RANGES)[number]["value"];

const MOVER_RANGES = [
  { value: "1", label: "Hoje" },
  { value: "7", label: "7D" },
  { value: "30", label: "30D" },
] as const;
type MoverRange = (typeof MOVER_RANGES)[number]["value"];

const dayMonth = (d: string) => bucketLabel(d, "dia").slice(0, 5);

function timeBR(iso: string, today: string): string {
  const date = new Date(iso);
  const tz = { timeZone: "America/Sao_Paulo" } as const;
  const time = date.toLocaleTimeString("pt-BR", { ...tz, hour: "2-digit", minute: "2-digit" });
  const day = date.toLocaleDateString("en-CA", tz);
  return day === today ? `hoje às ${time}` : `${dayMonth(day)} às ${time}`;
}

export function Painel({
  data,
  initialView,
  initialHidden,
}: {
  data: PainelData;
  initialView: string;
  initialHidden: string;
}) {
  const { quotes, status, refresh } = useLiveQuotes(data.quotes);
  const [viewCookie, setView] = useCookie("nmh_visao", initialView);
  const [hiddenCookie, setHidden] = useCookie("nmh_ocultar", initialHidden);
  const [range, setRange] = useState<Range>("90");
  const [moverRange, setMoverRange] = useState<MoverRange>("1");
  const hidden = hiddenCookie === "1";
  const today = todayBR();

  const couple = data.members.length > 1;
  const views = [
    { value: "eu", label: data.members[0].name },
    ...(couple
      ? [
          { value: "par", label: data.members[1].name },
          { value: "casal", label: "Casal" },
        ]
      : []),
  ];
  const view = views.some((v) => v.value === viewCookie) ? viewCookie : "eu";

  const userIds = useMemo(
    () =>
      new Set(
        view === "casal"
          ? data.members.map((m) => m.id)
          : [data.members[view === "par" ? 1 : 0].id],
      ),
    [data.members, view],
  );
  const assets = useMemo(
    () => data.assets.filter((a) => userIds.has(a.userId)),
    [data.assets, userIds],
  );
  const past = useMemo(
    () => pastPoints(data.series, userIds, today),
    [data.series, userIds, today],
  );

  const total = assets.reduce((sum, a) => sum + assetValue(a, quotes), 0);
  const shown = useAnimatedNumber(total, view);
  const lastVisit = useLastVisit(`nmh_visita:${data.me}:${view}`, total);

  // ---- hoje: contra o último fechamento gravado ---------------------------
  const last = past.at(-1) ?? null;
  const base = useMemo(
    () => pricesAt(data.closes, past.at(-1)?.d ?? shiftDays(today, -1)),
    [data.closes, past, today],
  );
  const day = last ? change(last.v, total) : null;
  const dayLabel = !last || last.d === shiftDays(today, -1) ? "hoje" : `desde ${dayMonth(last.d)}`;
  const market = useMemo(
    () => movers(assets, quotes, base).reduce((sum, m) => sum + m.amount, 0),
    [assets, quotes, base],
  );

  // ---- gráfico -------------------------------------------------------------
  const chartPoints = useMemo(() => {
    const from = range === "all" ? "" : shiftDays(today, -Number(range));
    return [...past.filter((p) => p.d >= from), { d: today, v: total }];
  }, [past, range, today, total]);
  const rangeChange = chartPoints.length > 1 ? change(chartPoints[0].v, total) : null;

  // ---- placar --------------------------------------------------------------
  const goal = milestone(total);
  const goalPct = ((total - goal.prev) / (goal.next - goal.prev)) * 100;
  const goalDays = daysToTarget(past, total, today, goal.next);
  const best = past.reduce<(typeof past)[number] | null>(
    (top, p) => (!top || p.v > top.v ? p : top),
    null,
  );
  const isRecord = best != null && total > best.v;
  const months = monthly(past, total, today);
  let streak = 0;
  // o mês corrente só entra na sequência se já estiver positivo
  for (let i = months.length - 1; i >= 0; i--) {
    if (months[i].amount > 0) streak++;
    else if (i < months.length - 1) break;
  }
  const yearBase = pointAt(past, `${Number(today.slice(0, 4)) - 1}-12-31`);
  const year = yearBase ? change(yearBase.v, total) : null;
  const month = months.at(-1)?.ym === today.slice(0, 7) ? months.at(-1)! : null;

  // ---- o que mexeu ---------------------------------------------------------
  const moverRows = useMemo(() => {
    const from =
      moverRange === "1" ? base : pricesAt(data.closes, shiftDays(today, -Number(moverRange)));
    return movers(assets, quotes, from).filter((m) => Math.abs(m.amount) >= 0.01);
  }, [moverRange, base, data.closes, today, assets, quotes]);
  const topMovers = moverRows.slice(0, 7);
  const moverMax = Math.max(...topMovers.map((m) => Math.abs(m.amount)), 0.01);

  // ---- proventos -----------------------------------------------------------
  const proventos = useMemo(
    () => data.proventos.filter((p) => userIds.has(p.u)),
    [data.proventos, userIds],
  );
  const yearAgo = shiftDays(today, -365);
  const passive12 = proventos.filter((p) => p.d > yearAgo).reduce((s, p) => s + p.v, 0);
  const passiveMonth = proventos
    .filter((p) => p.d.slice(0, 7) === today.slice(0, 7))
    .reduce((s, p) => s + p.v, 0);
  const incomeCategories = [...new Map(proventos.map((p) => [p.s, p.n]))].map(([slug, name]) => ({
    slug,
    name,
  }));

  const money = (v: number) => (hidden ? "R$ ••••" : formatBRL(v));
  const signed = (v: number) =>
    hidden ? "R$ ••••" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatBRL(Math.abs(v))}`;
  const deltaText = (c: Change) =>
    `${money(Math.abs(c.amount))} (${formatPercent(Math.abs(c.pct), 2)})`;

  const updatedAt = Object.values(quotes)
    .map((q) => q.updatedAt)
    .filter((t): t is string => Boolean(t))
    .sort()
    .at(-1);
  const sinceVisit = lastVisit ? total - lastVisit.v : 0;

  const iconButton =
    "grid h-9 w-9 place-items-center rounded-lg border border-zinc-300 text-zinc-500 hover:text-zinc-950 dark:border-zinc-700 dark:hover:text-zinc-50";

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 space-y-4 px-4 py-4 sm:space-y-6 sm:px-6 sm:py-6">
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        <section className={`${card} lg:col-span-2`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {couple ? (
              <Segmented label="De quem" options={views} value={view} onChange={setView} />
            ) : (
              <h1 className={sectionTitle}>Patrimônio</h1>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHidden(hidden ? "0" : "1")}
                aria-pressed={hidden}
                aria-label={hidden ? "Mostrar valores" : "Ocultar valores"}
                title={hidden ? "Mostrar valores" : "Ocultar valores"}
                className={iconButton}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                  {hidden && <path d="M4 4l16 16" />}
                </svg>
              </button>
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={status === "loading"}
                aria-label="Atualizar cotações"
                title="Atualizar cotações"
                className={iconButton}
              >
                <svg
                  width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden
                  className={status === "loading" ? "motion-safe:animate-spin" : ""}
                >
                  <path d="M20 11a8 8 0 1 0-.6 4M20 4v7h-7" />
                </svg>
              </button>
            </div>
          </div>

          <p className="mt-5 text-4xl font-semibold tabular-nums tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-6xl">
            {money(shown)}
          </p>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {day && (
              <span className="text-lg">
                <Delta value={day.amount}>{deltaText(day)}</Delta>{" "}
                <span className="text-base text-zinc-500">{dayLabel}</span>
              </span>
            )}
            {isRecord && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-300">
                ★ Novo recorde
              </span>
            )}
          </div>
          {day && (
            <p className="mt-1 text-sm tabular-nums text-zinc-500">
              Cotações {signed(market)} · saldo, rendimento e aportes{" "}
              {signed(day.amount - market)}
            </p>
          )}
          {lastVisit && Math.abs(sinceVisit) >= 0.01 && (
            <p className="mt-1 text-sm tabular-nums text-zinc-500">
              Desde a sua última visita, {timeBR(new Date(lastVisit.at).toISOString(), today)}:{" "}
              <Delta value={sinceVisit}>{money(Math.abs(sinceVisit))}</Delta>
            </p>
          )}

          <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-zinc-500">
              {rangeChange ? (
                <>
                  <Delta value={rangeChange.amount}>{deltaText(rangeChange)}</Delta> desde{" "}
                  {bucketLabel(chartPoints[0].d, "dia")}
                </>
              ) : (
                "O gráfico ganha um ponto por dia, às 18h."
              )}
            </p>
            <Segmented label="Período" options={[...RANGES]} value={range} onChange={setRange} />
          </div>
          <NetWorthChart points={chartPoints} money={money} hidden={hidden} />
          <p className="mt-2 text-xs text-zinc-500" role="status">
            {status === "error"
              ? "Não deu para buscar cotações novas agora. "
              : status === "loading"
                ? "Buscando cotações… "
                : ""}
            {updatedAt && `Última cotação: ${timeBR(updatedAt, today)}.`}
          </p>
        </section>

        <div className="grid content-start gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-1">
          <section className={card}>
            <h2 className={sectionTitle}>Próximo marco</h2>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
              {money(goal.next)}
            </p>
            <div
              role="progressbar"
              aria-label="Progresso até o próximo marco"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(goalPct)}
              className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
            >
              <div
                className="h-full rounded-full transition-[width] duration-700"
                style={{ width: `${goalPct}%`, backgroundColor: "var(--series-1)" }}
              />
            </div>
            <p className="mt-2 text-sm tabular-nums text-zinc-500">
              Faltam {money(goal.next - total)}.
              {goalDays != null &&
                ` No ritmo dos últimos 90 dias, chega em ${new Date(
                  `${shiftDays(today, goalDays)}T12:00:00Z`,
                ).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })}.`}
            </p>
          </section>

          <section className={card}>
            <h2 className={sectionTitle}>Recorde</h2>
            {best ? (
              <>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                  {money(isRecord ? total : best.v)}
                </p>
                <p className="mt-1 text-sm tabular-nums text-zinc-500">
                  {isRecord
                    ? `É agora. O anterior era ${money(best.v)}, em ${bucketLabel(best.d, "dia")}.`
                    : `Em ${bucketLabel(best.d, "dia")}. Faltam ${money(best.v - total)} para bater.`}
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-zinc-500">Aparece depois do primeiro dia de histórico.</p>
            )}
          </section>

          <section className={`${card} sm:col-span-2 lg:col-span-1`}>
            <h2 className={sectionTitle}>Acumulado</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-zinc-500">Este mês</dt>
                <dd><Delta value={month?.amount ?? null}>{month && deltaText(month)}</Delta></dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-zinc-500">Este ano</dt>
                <dd><Delta value={year?.amount ?? null}>{year && deltaText(year)}</Delta></dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-zinc-500">Proventos no mês</dt>
                <dd className="font-medium tabular-nums text-zinc-950 dark:text-zinc-50">
                  {money(passiveMonth)}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
        <section className={card}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className={sectionTitle}>O que mexeu</h2>
            <Segmented
              label="Período da variação"
              options={[...MOVER_RANGES]}
              value={moverRange}
              onChange={setMoverRange}
            />
          </div>
          {topMovers.length === 0 ? (
            <p className="text-sm text-zinc-500">
              Nenhuma cotação mudou neste período. A B3 abre às 10h em dias úteis; cripto muda a
              qualquer hora.
            </p>
          ) : (
            <ul className="space-y-3">
              {topMovers.map((m) => (
                <li key={m.key} className="text-sm tabular-nums">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: CLASS_COLOR[m.classSlug] ?? "var(--chart-muted)" }}
                      />
                      <span className="truncate font-medium text-zinc-950 dark:text-zinc-50">
                        {m.name}
                      </span>
                    </span>
                    <Delta value={m.amount}>{deltaText(m)}</Delta>
                  </div>
                  <div aria-hidden className="mt-1 grid h-1.5 grid-cols-2">
                    {[-1, 1].map((side) => (
                      <div key={side} className={`flex ${side < 0 ? "justify-end" : ""}`}>
                        {Math.sign(m.amount) === side && (
                          <div
                            className={side < 0 ? "rounded-l" : "rounded-r"}
                            style={{
                              width: `${(Math.abs(m.amount) / moverMax) * 100}%`,
                              backgroundColor: side < 0 ? "var(--delta-down)" : "var(--delta-up)",
                            }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={card}>
          <h2 className={sectionTitle}>Mês a mês</h2>
          <p className="mb-4 mt-1 text-sm text-zinc-500">
            {streak >= 2
              ? `${streak} meses seguidos crescendo. Inclui aportes e retiradas.`
              : "Quanto o patrimônio mudou em cada mês, com aportes e retiradas."}
          </p>
          {months.length > 0 ? (
            <MonthlyChart rows={months.slice(-12)} signed={signed} hidden={hidden} />
          ) : (
            <p className="text-sm text-zinc-500">Aparece quando houver dois meses de histórico.</p>
          )}
        </section>
      </div>

      <Carteira
        assets={assets}
        quotes={quotes}
        base={base}
        me={data.me}
        ownerName={
          view === "casal" ? (id) => data.members.find((m) => m.id === id)?.name ?? "" : undefined
        }
        hidden={hidden}
      />

      <section className={card}>
        <h2 className={sectionTitle}>Renda passiva</h2>
        <p className="mb-4 mt-1 text-sm tabular-nums text-zinc-500">
          {money(passive12)} nos últimos 12 meses, média de {money(passive12 / 12)} por mês.
        </p>
        <IncomeChart
          entries={proventos.map((p) => ({ date: p.d, slug: p.s, amount: p.v }))}
          categories={incomeCategories}
          hidden={hidden}
        />
      </section>
    </main>
  );
}
