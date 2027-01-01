"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CLASS_COLOR } from "@/lib/chart-colors";
import { formatBRL, formatPercent, formatQuantity, formatUSD } from "@/lib/format";
import { assetResult, assetValue } from "@/lib/painel-calc";
import type { PainelAsset, Quotes } from "@/lib/painel-types";
import { CLASS_ORDER } from "@/lib/portfolio";
import { card, Delta, sectionTitle } from "./ui";

type SortKey = "name" | "today" | "value" | "result" | "quantity" | "average" | "price";

const colorOf = (slug: string) => CLASS_COLOR[slug] ?? "var(--chart-muted)";
const MASK = "••••";

export function Carteira({
  assets,
  quotes,
  base,
  me,
  ownerName,
  hidden,
}: {
  assets: PainelAsset[];
  quotes: Quotes;
  /** preço de referência do "hoje", por instrumento */
  base: Map<string, number>;
  me: string;
  /** presente só na visão do casal */
  ownerName?: (userId: string) => string;
  hidden: boolean;
}) {
  const [filter, setFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "value", dir: -1 });

  const rows = useMemo(
    () =>
      assets.map((asset) => {
        const quote = asset.instrumentId ? quotes[asset.instrumentId] : undefined;
        const before = asset.instrumentId ? base.get(asset.instrumentId) : undefined;
        const result = assetResult(asset, quotes);
        return {
          asset,
          name: asset.name,
          value: assetValue(asset, quotes),
          today: quote?.price != null && before ? (quote.price / before - 1) * 100 : null,
          result: result?.pct ?? null,
          resultAmount: result?.amount ?? null,
          quantity: asset.classSlug === "conta_corrente" ? null : asset.quantity,
          average: asset.averagePrice,
          price: (asset.usd ? quote?.native : quote?.price) ?? null,
        };
      }),
    [assets, quotes, base],
  );

  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const classes = CLASS_ORDER.map((slug) => {
    const inClass = rows.filter((r) => r.asset.classSlug === slug);
    return {
      slug,
      name: inClass[0]?.asset.className ?? slug,
      value: inClass.reduce((sum, r) => sum + r.value, 0),
    };
  }).filter((c) => c.value > 0);
  // trocar de pessoa pode tirar a classe filtrada da lista
  const active = classes.some((c) => c.slug === filter) ? filter : null;

  const visible = rows
    .filter((r) => !active || r.asset.classSlug === active)
    .sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      const order = typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y);
      return order * sort.dir;
    });

  const brl = (v: number) => (hidden ? `R$ ${MASK}` : formatBRL(v));
  const toggle = (slug: string) => setFilter(active === slug ? null : slug);

  const header = (key: SortKey, label: string, className = "") => (
    <th
      className={`px-3 py-2 font-medium sm:px-4 ${className}`}
      aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() =>
          setSort((s) =>
            s.key === key
              ? { key, dir: s.dir === 1 ? -1 : 1 }
              : { key, dir: key === "name" ? 1 : -1 },
          )
        }
        className="whitespace-nowrap py-1 uppercase tracking-wide hover:text-zinc-950 dark:hover:text-zinc-50"
      >
        {sort.key === key && (
          <span aria-hidden className="mr-1">
            {sort.dir === 1 ? "↑" : "↓"}
          </span>
        )}
        {label}
      </button>
    </th>
  );
  const wide = "hidden lg:table-cell";

  return (
    <section id="carteira" className={`${card} scroll-mt-20`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className={sectionTitle}>Carteira</h2>
        <Link
          href="/assets/new"
          className="rounded-md bg-zinc-950 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          Adicionar ativo
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">
          Nenhum ativo ainda. Adicione o primeiro para começar a acompanhar o patrimônio.
        </p>
      ) : (
        <>
          <div aria-hidden className="flex h-4 w-full gap-0.5 overflow-hidden rounded">
            {classes.map((c) => (
              <div
                key={c.slug}
                style={{
                  width: `${(c.value / total) * 100}%`,
                  minWidth: 3,
                  backgroundColor: colorOf(c.slug),
                  opacity: !active || active === c.slug ? 1 : 0.25,
                }}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {classes.map((c) => (
              <button
                key={c.slug}
                type="button"
                aria-pressed={active === c.slug}
                onClick={() => toggle(c.slug)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                  active === c.slug
                    ? "border-zinc-950 dark:border-cyan-400"
                    : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-500"
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: colorOf(c.slug) }}
                />
                <span className="text-zinc-700 dark:text-zinc-300">{c.name}</span>
                <span className="font-medium tabular-nums text-zinc-950 dark:text-zinc-50">
                  {formatPercent((c.value / total) * 100)}
                </span>
                <span className="hidden tabular-nums text-zinc-500 sm:inline">{brl(c.value)}</span>
              </button>
            ))}
          </div>

          <div className="-mx-4 mt-4 overflow-x-auto sm:-mx-6">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
                  {header("name", "Ativo")}
                  {header("today", "Hoje", "text-right")}
                  {header("value", "Valor", "text-right")}
                  {header("result", "Resultado", "hidden text-right sm:table-cell")}
                  {header("quantity", "Qtd.", `text-right ${wide}`)}
                  {header("average", "Preço médio", `text-right ${wide}`)}
                  {header("price", "Cotação", `text-right ${wide}`)}
                </tr>
              </thead>
              <tbody>
                {visible.map(({ asset, ...r }) => {
                  const fmt = asset.usd ? formatUSD : formatBRL;
                  const label = (
                    <>
                      <span className="block font-medium text-zinc-950 dark:text-zinc-50">
                        {asset.name}
                      </span>
                      <span className="block text-xs text-zinc-500">
                        {[asset.subtitle, ownerName?.(asset.userId)].filter(Boolean).join(" · ")}
                      </span>
                    </>
                  );
                  return (
                    <tr
                      key={asset.id}
                      className="border-b border-zinc-100 last:border-0 hover:bg-zinc-50 dark:border-zinc-900 dark:hover:bg-zinc-900/60"
                    >
                      <td
                        className="border-l-4 px-3 py-2.5 sm:px-4"
                        style={{ borderLeftColor: colorOf(asset.classSlug) }}
                      >
                        {asset.userId === me ? (
                          <Link
                            href={`/assets/${asset.id}/edit`}
                            prefetch={false}
                            title="Editar ativo"
                            className="block hover:underline"
                          >
                            {label}
                          </Link>
                        ) : (
                          label
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right sm:px-4">
                        <Delta value={r.today}>
                          {r.today != null && formatPercent(Math.abs(r.today), 2)}
                        </Delta>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right sm:px-4">
                        <span className="block font-medium text-zinc-950 dark:text-zinc-50">
                          {brl(r.value)}
                        </span>
                        <span className="block text-xs text-zinc-500">
                          {total > 0 ? formatPercent((r.value / total) * 100) : "—"}
                        </span>
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-2.5 text-right sm:table-cell sm:px-4">
                        <Delta value={r.result}>
                          {r.result != null && formatPercent(Math.abs(r.result))}
                        </Delta>
                        {r.resultAmount != null && (
                          <span className="block text-xs text-zinc-500">
                            {hidden ? MASK : fmt(r.resultAmount)}
                          </span>
                        )}
                      </td>
                      <td className={`px-4 py-2.5 text-right text-zinc-700 dark:text-zinc-300 ${wide}`}>
                        {r.quantity == null ? "—" : hidden ? MASK : formatQuantity(r.quantity)}
                      </td>
                      <td className={`px-4 py-2.5 text-right text-zinc-700 dark:text-zinc-300 ${wide}`}>
                        {r.average != null ? fmt(r.average) : "—"}
                      </td>
                      <td className={`px-4 py-2.5 text-right text-zinc-700 dark:text-zinc-300 ${wide}`}>
                        {r.price != null ? fmt(r.price) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
