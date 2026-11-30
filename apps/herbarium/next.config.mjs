import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// Next config for a starter app (product-shell). The account and login routes (/v1/auth/*, /v1/login/*) are served by apps/api;
// the app proxies them so the session cookie is first-party. FP_API_ORIGIN names the API (default: the local stack).
const apiOrigin = process.env.FP_API_ORIGIN ?? "http://127.0.0.1:4101";
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  allowedDevOrigins: ["localhost", "127.0.0.1", "[::1]"],
  webpack(config, { isServer, webpack }) {
    // the browser bundle gets the browser entry of @fp/contract (the module host and the schemas without the registry that reads the disk)
    if (!isServer) config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^@fp\/contract$/, path.resolve(here, "../../packages/contract/src/browser.ts")));
    // the sources name their imports with .js (NodeNext); webpack must find the .ts and .tsx files behind them
    config.resolve.extensionAlias = { ...(config.resolve.extensionAlias ?? {}), ".js": [".ts", ".tsx", ".js", ".jsx"], ".mjs": [".mts", ".mjs"] };
    return config;
  },
  async rewrites() {
    return [
      { source: "/v1/:path*", destination: `${apiOrigin}/v1/:path*` },
      { source: "/signin/google/callback", destination: `${apiOrigin}/v1/login/google/callback` },
      { source: "/signin/microsoft/callback", destination: `${apiOrigin}/v1/login/microsoft/callback` },
    ];
  },
};
export default nextConfig;
