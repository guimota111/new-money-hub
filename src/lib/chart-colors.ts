// Slots de cor fixos por entidade (nunca por ordem de aparição) — a cor
// acompanha a classe/categoria mesmo quando um filtro muda quais aparecem.

export const CLASS_COLOR: Record<string, string> = {
  acoes: "var(--series-1)",
  fiis: "var(--series-2)",
  renda_fixa: "var(--series-3)",
  conta_corrente: "var(--series-4)",
  bitcoin: "var(--series-5)",
  cripto: "var(--series-5)",
  bolsa_eua: "var(--series-7)",
};

export const INCOME_COLOR: Record<string, string> = {
  rendimento_fii: "var(--series-1)",
  dividendos: "var(--series-2)",
  jcp: "var(--series-3)",
  outros: "var(--series-4)",
  rendimento_renda_fixa: "var(--series-5)",
  salario: "var(--series-6)",
};

// Categorias do Consultor de Alocação: slots fixos para as padrão (Renda Fixa e
// FIIs repetem a cor da classe correspondente); as criadas pelo usuário caem
// no hash de colorForSlug.
export const ALLOCATION_COLOR: Record<string, string> = {
  acoes_br: "var(--series-1)",
  fiis: "var(--series-2)",
  renda_fixa: "var(--series-3)",
  acoes_eua: "var(--series-7)",
  internacional: "var(--series-6)",
  cripto: "var(--series-5)",
};

export function allocationColor(slug: string): string {
  return ALLOCATION_COLOR[slug] ?? colorForSlug(slug);
}

// Categorias criadas pelo usuário não têm slot fixo — o hash do slug escolhe
// um slot estável (a mesma categoria sempre ganha a mesma cor).
export function colorForSlug(slug: string): string {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return `var(--series-${(h % 8) + 1})`;
}
