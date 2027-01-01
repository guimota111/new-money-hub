import type { MetadataRoute } from "next";

// permite "Adicionar à tela de início" e abrir como app
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "New Money Hub",
    short_name: "Money Hub",
    description: "O patrimônio do casal, ao vivo",
    lang: "pt-BR",
    start_url: "/",
    display: "standalone",
    background_color: "#050810",
    theme_color: "#050810",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
