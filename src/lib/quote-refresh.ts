import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { isCryptoClass, isUsClass } from "@/lib/portfolio";
import { fetchBrapiQuote, fetchCryptoBRL, fetchFinnhubQuote } from "@/lib/prices";
import type { Quotes } from "@/lib/painel-types";

// Atualização sob demanda: roda quando alguém está com o painel aberto. Só
// mexe no preço atual; histórico e snapshot do dia continuam com o cron das
// 18h, que é a referência do "hoje".

interface Instrument {
  id: string;
  ticker: string | null;
  current_price: number | string | null;
  current_price_native: number | string | null;
  current_price_updated_at: string | null;
  asset_classes: { slug: string } | null;
}

// idade mínima (min) antes de buscar de novo; a da B3 sai da cota (b3Plan)
const US_MIN = 15;
const CRYPTO_MIN = 5;
const MAX_PER_CALL = 50; // Finnhub: 60 chamadas/min

// Cota mensal da brapi, 1 requisição por ativo. O site deles cita 1.000 e
// 15.000 no plano grátis; o padrão supõe o pior caso.
const BRAPI_QUOTA = Number(process.env.BRAPI_MONTHLY_QUOTA) || 1000;
const B3_WINDOW = { from: 10 * 60 + 15, to: 19 * 60 + 30 };
const MAX_BUSINESS_DAYS = 23;

// Divide a cota: 10% de folga, 1 busca por ativo para o cron de cada dia útil,
// e o que sobra vira atualização com o painel aberto. Se não der uma rodada
// completa por dia, só as maiores posições atualizam.
export function b3Plan(instruments: number, quota = BRAPI_QUOTA) {
  const perDay = Math.max(0, Math.floor((quota * 0.9) / MAX_BUSINESS_DAYS) - instruments);
  const rounds = Math.max(1, Math.floor(perDay / Math.max(1, instruments)));
  return {
    limit: Math.min(instruments, perDay),
    // o plano grátis já entrega com ~30 min de atraso: menos que isso é gasto à toa
    minutes: Math.max(30, Math.ceil((B3_WINDOW.to - B3_WINDOW.from) / rounds) + 1),
  };
}

// ticker sem cotação não pode ser tentado a cada abertura do app
const lastAttempt = new Map<string, number>();

function isOpen(now: Date, from: number, to: number): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  if (get("weekday") === "Sat" || get("weekday") === "Sun") return false;
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  return minutes >= from && minutes <= to;
}

async function inBatches<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.allSettled(items.slice(i, i + size).map(run));
  }
}

export async function refreshQuotes(supabase: SupabaseClient): Promise<Quotes> {
  // RLS: só instrumentos em carteira do usuário ou do parceiro
  const { data, error } = await supabase
    .from("assets")
    .select(
      "quantity, market_instruments!inner(id, ticker, current_price, current_price_native, current_price_updated_at, asset_classes(slug))",
    );
  if (error) throw new Error(error.message);

  const instruments = new Map<string, Instrument>();
  const held = new Map<string, number>(); // valor da posição, soma do casal
  for (const row of data ?? []) {
    const inst = row.market_instruments as unknown as Instrument;
    instruments.set(inst.id, inst);
    const value = Number(row.quantity) * Number(inst.current_price ?? 0);
    held.set(inst.id, (held.get(inst.id) ?? 0) + value);
  }

  const now = new Date();
  const stale = (i: Instrument, minutes: number) => {
    const last = Math.max(
      i.current_price_updated_at ? Date.parse(i.current_price_updated_at) : 0,
      lastAttempt.get(i.id) ?? 0,
    );
    return Boolean(i.ticker) && now.getTime() - last > minutes * 60_000;
  };
  const all = [...instruments.values()];
  const slug = (i: Instrument) => i.asset_classes?.slug;

  const b3Open = isOpen(now, B3_WINDOW.from, B3_WINDOW.to);
  // cobre o pregão de NY com e sem horário de verão
  const usOpen = isOpen(now, 10 * 60 + 30, 18 * 60 + 30);
  const brapiToken = process.env.BRAPI_TOKEN;
  const finnhubToken = process.env.FINNHUB_TOKEN;

  let b3: Instrument[] = [];
  const heldB3 = all
    .filter((i) => i.ticker && (slug(i) === "acoes" || slug(i) === "fiis"))
    .sort((a, b) => (held.get(b.id) ?? 0) - (held.get(a.id) ?? 0));
  if (b3Open && brapiToken && heldB3.length > 0) {
    // a cota é do app inteiro: conta todos os papéis que o cron busca
    const { count } = await supabase
      .from("market_instruments")
      .select("id, asset_classes!inner(slug)", { count: "exact", head: true })
      .not("ticker", "is", null)
      .in("asset_classes.slug", ["acoes", "fiis"]);
    const plan = b3Plan(Math.max(count ?? 0, heldB3.length));
    b3 = heldB3.slice(0, plan.limit).filter((i) => stale(i, plan.minutes));
  }
  const us =
    usOpen && finnhubToken ? all.filter((i) => isUsClass(slug(i)) && stale(i, US_MIN)) : [];
  const crypto = all.filter((i) => isCryptoClass(slug(i)) && stale(i, CRYPTO_MIN));

  const updates: { inst: Instrument; price: number; native: number }[] = [];
  const due = [...b3, ...us, ...crypto];
  for (const i of due) lastAttempt.set(i.id, now.getTime());

  await Promise.allSettled([
    inBatches(b3.slice(0, MAX_PER_CALL), 6, async (inst) => {
      const price = await fetchBrapiQuote(inst.ticker!, brapiToken!);
      if (price != null) updates.push({ inst, price, native: price });
    }),
    (async () => {
      if (us.length === 0) return;
      const { data: fx } = await supabase
        .from("fx_rates")
        .select("rate")
        .eq("pair", "USDBRL")
        .maybeSingle();
      const rate = Number(fx?.rate);
      if (!(rate > 0)) return;
      await inBatches(us.slice(0, MAX_PER_CALL), 6, async (inst) => {
        const usd = await fetchFinnhubQuote(inst.ticker!, finnhubToken!);
        if (usd != null) updates.push({ inst, price: usd * rate, native: usd });
      });
    })(),
    (async () => {
      if (crypto.length === 0) return;
      const prices = await fetchCryptoBRL(crypto.map((i) => i.ticker!));
      for (const inst of crypto) {
        const price = prices.get(inst.ticker!);
        if (price != null) updates.push({ inst, price, native: price });
      }
    })(),
  ]);

  if (updates.length > 0) {
    const admin = createAdminClient();
    const stamp = now.toISOString();
    await Promise.all(
      updates.map(async ({ inst, price, native }) => {
        const { error: writeError } = await admin
          .from("market_instruments")
          .update({
            current_price: price,
            current_price_native: native,
            current_price_updated_at: stamp,
          })
          .eq("id", inst.id);
        if (writeError) return;
        inst.current_price = price;
        inst.current_price_native = native;
        inst.current_price_updated_at = stamp;
      }),
    );
  }

  const quotes: Quotes = {};
  for (const i of all) {
    const price = i.current_price != null ? Number(i.current_price) : null;
    quotes[i.id] = {
      price,
      native: i.current_price_native != null ? Number(i.current_price_native) : price,
      updatedAt: i.current_price_updated_at,
    };
  }
  return quotes;
}
