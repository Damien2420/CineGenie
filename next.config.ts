import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // 只允許最佳化 TMDB 圖片 CDN 的海報，其他外部網址一律回 400
    remotePatterns: [
      {
        protocol: "https",
        hostname: "image.tmdb.org",
        port: "",
        pathname: "/t/p/**",
        search: "",
      },
    ],
  },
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
