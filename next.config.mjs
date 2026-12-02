/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core", "pg"],
  experimental: { serverActions: { bodySizeLimit: "500mb" } },
  outputFileTracingIncludes: { "/api/proposals/**": ["./node_modules/@sparticuz/chromium/bin/**"] },
};
export default nextConfig;
