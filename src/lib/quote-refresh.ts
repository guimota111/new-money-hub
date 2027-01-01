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

// idade mínima (min) antes de buscar de novo. O plano grátis da brapi tem cota
// mensal e cobra uma requisição por ativo, daí o intervalo maior na B3.
const B3_MIN = Number(process.env.BRAPI_REFRESH_MINUTES) || 60;
const US_MIN = 15;
const CRYPTO_MIN = 5;
const MAX_PER_CALL = 50; // Finnhub: 60 chamadas/min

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
      "market_instruments!inner(id, ticker, current_price, current_price_native, current_price_updated_at, asset_classes(slug))",
    );
  if (error) throw new Error(error.message);

  const instruments = new Map<string, Instrument>();
  for (const row of data ?? []) {
    const inst = row.market_instruments as unknown as Instrument;
    instruments.set(inst.id, inst);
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

  const b3Open = isOpen(now, 10 * 60 + 15, 19 * 60 + 30);
  // cobre o pregão de NY com e sem horário de verão
  const usOpen = isOpen(now, 10 * 60 + 30, 18 * 60 + 30);
  const brapiToken = process.env.BRAPI_TOKEN;
  const finnhubToken = process.env.FINNHUB_TOKEN;

  const b3 =
    b3Open && brapiToken
      ? all.filter((i) => (slug(i) === "acoes" || slug(i) === "fiis") && stale(i, B3_MIN))
      : [];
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
