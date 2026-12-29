/** @type {import('next').NextConfig} */
const nextConfig = {
  // Media processing (yt-dlp / whisper) runs via child processes in API routes.
  // Keep server external packages empty — we only shell out, no native deps.
  experimental: {},

  // For everything that isn't a page: data, pictures, files. None of it may load
  // or run anything, even when it is opened on its own. Pages need more, so
  // middleware.js gives them a policy of their own.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "content-security-policy",
            value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox",
          },
          { key: "x-content-type-options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
