// Formato único dos dados do painel: o servidor monta, o cliente filtra por
// pessoa/casal e recalcula com as cotações ao vivo sem voltar ao servidor.

export interface PainelAsset {
  id: string;
  userId: string;
  name: string;
  subtitle: string | null;
  classSlug: string;
  className: string;
  quantity: number;
  averagePrice: number | null;
  /** rendimento da caixinha (saldo - aplicado), quando conhecido */
  applied: number | null;
  instrumentId: string | null;
  usd: boolean;
}

export interface Quote {
  /** sempre em BRL */
  price: number | null;
  /** preço na moeda do ativo (US$ na bolsa americana) */
  native: number | null;
  updatedAt: string | null;
}

export type Quotes = Record<string, Quote>;

export interface SeriesRow {
  u: string;
  d: string;
  v: number;
}

export interface CloseRow {
  i: string;
  d: string;
  p: number;
}

export interface ProventoRow {
  u: string;
  d: string;
  s: string;
  n: string;
  v: number;
}

export interface PainelData {
  me: string;
  /** o próprio usuário vem primeiro */
  members: { id: string; name: string }[];
  assets: PainelAsset[];
  quotes: Quotes;
  series: SeriesRow[];
  closes: CloseRow[];
  proventos: ProventoRow[];
}
