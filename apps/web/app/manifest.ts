import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Juntos — agenda e refeições",
    short_name: "Juntos",
    description: "Agenda, refeições e compras compartilhadas para organizar a vida a dois.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f4f1e9",
    theme_color: "#f4f1e9",
    orientation: "portrait-primary",
    categories: ["productivity", "lifestyle"],
    shortcuts: [
      { name: "Agenda", short_name: "Agenda", url: "/agenda" },
      { name: "Cardápio", short_name: "Comidas", url: "/comidas" },
      { name: "Lista de compras", short_name: "Compras", url: "/compras" },
    ],
    icons: [
      {
        src: "/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
