import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import path from "path";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const publicEnv = loadEnv(mode, process.cwd(), "VITE_");
  for (const name of Object.keys(publicEnv)) {
    if (
      !name.startsWith("VITE_VERCEL_") &&
      !["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"].includes(name)
    ) {
      throw new Error(
        `Unexpected browser variable ${name}. Only public Supabase settings are allowed.`,
      );
    }
  }
  if (process.env.VERCEL === '1') {
    publicEnv.VITE_SUPABASE_URL = process.env.SUPABASE_URL || publicEnv.VITE_SUPABASE_URL;
    publicEnv.VITE_SUPABASE_PUBLISHABLE_KEY =
      process.env.SUPABASE_PUBLISHABLE_KEY || publicEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
  }
  const key = publicEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (key && !key.startsWith("sb_publishable_")) {
    let role;
    try {
      role = JSON.parse(
        Buffer.from(key.split(".")[1], "base64url").toString(),
      ).role;
    } catch {
      /* Invalid legacy JWT */
    }
    if (role !== "anon")
      throw new Error("Use a Supabase publishable or legacy anon key only.");
  }
  return {
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(publicEnv.VITE_SUPABASE_URL || ''),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(key || ''),
    },
    envPrefix: ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"],
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: "copy-unbundled-src-assets",
        apply: "build",
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, "dist");
          const ocr = path.join(distDir, 'ocr');
          fs.mkdirSync(ocr, { recursive: true });
          const assets = [
            'tesseract.js/dist/worker.min.js',
            'tesseract.js-core/tesseract-core-lstm.wasm.js',
            ...['eng','sin','tam'].map(lang => '@tesseract.js-data/' + lang + '/4.0.0/' + lang + '.traineddata.gz'),
          ];
          for (const asset of assets)
            fs.copyFileSync(path.join('node_modules', asset), path.join(ocr, path.basename(asset)));
          const srcAssets = path.resolve(import.meta.dirname, "src/assets");
          const distAssets = path.resolve(distDir, "src/assets");
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    build: {
      chunkSizeWarningLimit: 650,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes("node_modules")) return undefined;
            if (id.includes("react-dom") || id.includes("/react/"))
              return "react-vendor";
            if (
              id.includes("@radix-ui") ||
              id.includes("lucide-react") ||
              id.includes("motion")
            ) {
              return "ui-vendor";
            }
            if (
              id.includes("react-markdown") ||
              id.includes("remark-") ||
              id.includes("micromark")
            ) {
              return "markdown-vendor";
            }
            if (
              id.includes("react-hook-form") ||
              id.includes("@hookform") ||
              id.includes("/zod/")
            ) {
              return "forms-vendor";
            }
            if (id.includes("@supabase")) return "supabase-vendor";
            return undefined;
          },
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: [
        "tesseract.js",
        "pdfjs-dist",
        "react",
        "react-dom",
        "react-dom/client",
        "lucide-react",
      ],
    },
    resolve: {
      dedupe: ["react", "react-dom"],
      alias: {
        "@": path.resolve(import.meta.dirname, "."),
      },
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== "true",
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === "true" ? null : {},
    },
  };
});
