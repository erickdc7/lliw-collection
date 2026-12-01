import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El año del «©» del pie: se fija al publicar (con cacheComponents, `new Date()` no se puede leer al
  // generar la página).
  env: { NEXT_PUBLIC_BUILD_YEAR: String(new Date().getFullYear()) },
  cacheComponents: true,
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
