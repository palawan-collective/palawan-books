import type { MetadataRoute } from "next";
import { APP_URL } from "@/config/brand";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/dashboard/", "/settings/", "/onboarding/"],
      },
    ],
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
