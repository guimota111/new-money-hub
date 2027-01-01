import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionUser } from "@/lib/supabase/session";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { isMissingTableError } from "@/lib/supabase/errors";
import { INSTRUMENT_SELECT, INSTRUMENT_SELECT_FULL } from "@/lib/portfolio";
import { dayBR } from "@/lib/granularity";
import type {
  CloseRow,
  PainelAsset,
  PainelData,
  ProventoRow,
  Quotes,
  SeriesRow,
} from "@/lib/painel-types";

// renda passiva = renda de investimento; "outros" ficou ambíguo desde que Pix
// recebidos entram como receita, então a lista é explícita
const PASSIVE_SLUGS = ["dividendos", "jcp", "rendimento_fii", "rendimento_renda_fixa"];

interface RawAsset {
  id: string;
  user_id: string;
  name: string;
  quantity: number | string;
  average_price: number | string | null;
  metadata: Record<string, unknown> | null;
  asset_classes: { name: string; slug: string } | null;
  market_instruments: {
    id: string;
    ticker: string | null;
    current_price: number | string | null;
    current_price_updated_at: string | null;
    currency?: string | null;
    current_price_native?: number | string | null;
  } | null;
}

const num = (v: number | string | null | undefined) => (v == null ? null : Number(v));

function subtitleOf(slug: string, meta: Record<string, unknown>, ticker: string | null, name: string) {
  const parts: string[] = [];
  if (slug === "renda_fixa") {
    if (meta.indexador) parts.push(String(meta.indexador).toUpperCase());
    if (meta.taxa_contratada != null) parts.push(`${meta.taxa_contratada}% a.a.`);
    if (meta.vencimento) parts.push(`venc. ${String(meta.vencimento)}`);
  } else if (slug === "conta_corrente") {
    if (meta.tipo === "caixinha") {
      if (meta.taxa_cdi != null) parts.push(`${meta.taxa_cdi}% CDI`);
      if (meta.vencimento) parts.push(`venc. ${String(meta.vencimento)}`);
    } else if (meta.banco) parts.push(String(meta.banco));
  } else if (ticker && ticker !== name) parts.push(ticker);
  return parts.join(" · ") || null;
}

async function loadAssets(supabase: SupabaseClient) {
  const select = (instrument: string) =>
    supabase
      .from("assets")
      .select(
        `id, user_id, name, quantity, average_price, metadata, asset_classes(name, slug), market_instruments(id, ${instrument})`,
      );
  const first = await select(INSTRUMENT_SELECT_FULL);
  const res = isMissingTableError(first.error) ? await select(INSTRUMENT_SELECT) : first;
  if (res.error) throw new Error(`Não foi possível carregar os ativos: ${res.error.message}`);
  return (res.data ?? []) as unknown as RawAsset[];
}

interface History {
  series: SeriesRow[];
  closes: CloseRow[];
  proventos: ProventoRow[];
}

async function loadHistory(supabase: SupabaseClient): Promise<History> {
  const { data, error } = await supabase.rpc("painel_dados");
  if (!error && data) return data as History;

  // migração 0012 pendente: soma aqui, com várias idas ao banco
  const since = new Date(Date.now() - 45 * 86_400_000).toISOString();
  const [snapshots, prices, incomes] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("asset_snapshots")
        .select("snapshot_date, total_value, assets!inner(user_id)")
        .order("snapshot_date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("instrument_price_history")
        .select("instrument_id, price, fetched_at")
        .gt("fetched_at", since)
        .order("fetched_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("incomes")
        .select("user_id, amount, received_at, income_categories!inner(name, slug)")
        .in("income_categories.slug", PASSIVE_SLUGS)
        .order("received_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
  ]);

  const byDay = new Map<string, SeriesRow>();
  for (const s of snapshots) {
    const u = (s.assets as unknown as { user_id: string }).user_id;
    const key = `${u}|${s.snapshot_date}`;
    const row = byDay.get(key) ?? { u, d: String(s.snapshot_date), v: 0 };
    row.v += Number(s.total_value);
    byDay.set(key, row);
  }
  // em ordem crescente, o último preço do dia vence
  const byClose = new Map<string, CloseRow>();
  for (const p of prices) {
    const d = dayBR(new Date(p.fetched_at));
    byClose.set(`${p.instrument_id}|${d}`, { i: p.instrument_id, d, p: Number(p.price) });
  }
  return {
    series: [...byDay.values()],
    closes: [...byClose.values()],
    proventos: incomes.map((i) => {
      const cat = i.income_categories as unknown as { name: string; slug: string };
      return { u: i.user_id, d: String(i.received_at), s: cat.slug, n: cat.name, v: Number(i.amount) };
    }),
  };
}

// Uma leva só de consultas em paralelo; o RLS já limita tudo ao usuário e a
// quem divide o household com ele. null = ainda não fez o onboarding.
export async function loadPainel(
  supabase: SupabaseClient,
  user: SessionUser,
): Promise<PainelData | null> {
  const [membersRes, profilesRes, rawAssets, history] = await Promise.all([
    supabase.from("household_members").select("user_id"),
    supabase.from("profiles").select("id, name"),
    loadAssets(supabase),
    loadHistory(supabase),
  ]);
  if (membersRes.error) throw new Error(membersRes.error.message);

  const memberIds = new Set((membersRes.data ?? []).map((m) => String(m.user_id)));
  if (!memberIds.has(user.id)) return null;

  const names = new Map((profilesRes.data ?? []).map((p) => [String(p.id), String(p.name)]));
  const members = [user.id, ...[...memberIds].filter((id) => id !== user.id)].map((id) => ({
    id,
    name: (names.get(id) ?? (id === user.id ? user.name : "Parceiro(a)")).split(" ")[0],
  }));

  const quotes: Quotes = {};
  const assets = rawAssets.map((a): PainelAsset => {
    const meta = a.metadata ?? {};
    const slug = a.asset_classes?.slug ?? "outros";
    const inst = a.market_instruments;
    if (inst) {
      quotes[inst.id] = {
        price: num(inst.current_price),
        native: num(inst.current_price_native ?? inst.current_price),
        updatedAt: inst.current_price_updated_at,
      };
    }
    const applied = Number(meta.valor_aplicado);
    return {
      id: a.id,
      userId: a.user_id,
      name: a.name,
      subtitle: subtitleOf(slug, meta, inst?.ticker ?? null, a.name),
      classSlug: slug,
      className: a.asset_classes?.name ?? "Outros",
      quantity: Number(a.quantity),
      averagePrice: num(a.average_price),
      applied: slug === "conta_corrente" && applied > 0 ? applied : null,
      instrumentId: inst?.id ?? null,
      usd: inst?.currency === "USD",
    };
  });

  return { me: user.id, members, assets, quotes, ...history };
}
