"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { bucketLabel } from "@/lib/granularity";
import type { MonthRow, Point } from "@/lib/painel-calc";

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

const tick = { fill: "var(--chart-muted)", fontSize: 12 };
const tooltipStyle = {
  backgroundColor: "var(--chart-surface)",
  border: "1px solid var(--chart-grid)",
  borderRadius: 8,
  fontSize: 13,
};

export function NetWorthChart({
  points,
  money,
  hidden,
}: {
  points: Point[];
  money: (v: number) => string;
  hidden: boolean;
}) {
  const values = points.map((p) => p.v);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // o eixo não começa em zero (senão a linha vira uma reta), então o
  // preenchimento é só um degradê leve, sem sugerir proporção
  const pad = Math.max((max - min) * 0.12, max * 0.002, 1);
  return (
    <div className="h-56 w-full sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="patrimonio" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--chart-grid)" strokeWidth={1} vertical={false} />
          <XAxis
            dataKey="d"
            tickFormatter={(d) => bucketLabel(String(d), "dia").slice(0, 5)}
            tick={tick}
            axisLine={{ stroke: "var(--chart-grid)" }}
            tickLine={false}
            minTickGap={40}
          />
          <YAxis
            hide={hidden}
            domain={[min - pad, max + pad]}
            tickFormatter={(v) => compact.format(v)}
            tick={tick}
            axisLine={false}
            tickLine={false}
            width={60}
          />
          <Tooltip
            formatter={(v) => [money(Number(v)), "Patrimônio"]}
            labelFormatter={(d) => bucketLabel(String(d), "dia")}
            contentStyle={tooltipStyle}
            cursor={{ stroke: "var(--chart-muted)", strokeWidth: 1 }}
          />
          <Area
            type="linear"
            dataKey="v"
            stroke="var(--series-1)"
            strokeWidth={2}
            fill="url(#patrimonio)"
            isAnimationActive={false}
            dot={points.length === 1}
            activeDot={{ r: 5, stroke: "var(--chart-surface)", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyChart({
  rows,
  signed,
  hidden,
}: {
  rows: MonthRow[];
  signed: (v: number) => string;
  hidden: boolean;
}) {
  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" strokeWidth={1} vertical={false} />
          <XAxis
            dataKey="ym"
            tickFormatter={(ym) => bucketLabel(String(ym), "mes")}
            tick={tick}
            axisLine={false}
            tickLine={false}
            minTickGap={12}
          />
          <YAxis
            hide={hidden}
            tickFormatter={(v) => compact.format(v)}
            tick={tick}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <ReferenceLine y={0} stroke="var(--chart-muted)" />
          <Tooltip
            formatter={(v, _name, item) => [
              `${signed(Number(v))} (${(item.payload as MonthRow).pct.toFixed(1).replace(".", ",")}%)`,
              "Variação",
            ]}
            labelFormatter={(ym) => bucketLabel(String(ym), "mes")}
            contentStyle={tooltipStyle}
            cursor={{ fill: "var(--chart-grid)", opacity: 0.4 }}
          />
          <Bar dataKey="amount" maxBarSize={28} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {rows.map((r) => (
              <Cell key={r.ym} fill={r.amount >= 0 ? "var(--delta-up)" : "var(--delta-down)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
