import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // página visitada ou pré-carregada fica pronta no navegador por 5 min. As
    // ações que gravam dados limpam esse cache (revalidatePath) e o painel
    // busca cotação nova sozinho ao abrir.
    staleTimes: { dynamic: 300, static: 300 },
  },
  // telas que saíram do menu; quem tiver o link salvo cai no painel
  async redirects() {
    return ["/assets", "/months", "/years", "/incomes", "/expenses", "/settings"].map(
      (source) => ({ source, destination: "/", permanent: false }),
    );
  },
};

export default nextConfig;
