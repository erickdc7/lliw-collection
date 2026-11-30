import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // /taller es la carga de prendas del personal: no se indexa.
    rules: { userAgent: "*", allow: "/", disallow: ["/taller"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
