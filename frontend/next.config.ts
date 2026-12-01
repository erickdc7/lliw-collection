import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El año del «©» del pie: se fija al publicar (con cacheComponents, `new Date()` no se puede leer al
  // generar la página).
  env: { NEXT_PUBLIC_BUILD_YEAR: String(new Date().getFullYear()) },
  cacheComponents: true,
  // Direcciones antiguas: el closet y la prueba virtual ahora son parte del Probador. Redirigir aquí (y no
  // con una página que redirige) responde sin armar ninguna página.
  async redirects() {
    return [
      { source: "/closet", destination: "/probador", permanent: true },
      { source: "/prueba", destination: "/probador", permanent: true },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
