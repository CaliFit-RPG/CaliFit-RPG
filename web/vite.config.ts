import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import preact from "@preact/preset-vite";
import { defineConfig, type Plugin } from "vite";
import { revisionMaterial } from "./src/precache-revision";

function contentSha(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function precacheManifestPlugin(): Plugin {
  let outDir = join(__dirname, "dist");
  return {
    name: "califit-precache-manifest",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files: string[] = ["/", "/index.html", "/manifest.webmanifest", "/sw.js"];
      const walk = (dir: string, prefix: string) => {
        for (const name of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, name.name);
          if (name.isDirectory()) {
            walk(full, `${prefix}/${name.name}`);
          } else if (name.isFile() && !name.name.endsWith(".map")) {
            const rel = relative(outDir, full).replaceAll("\\", "/");
            files.push(`/${rel}`);
          }
        }
      };
      const assetsDir = join(outDir, "assets");
      if (existsSync(assetsDir)) {
        walk(assetsDir, "/assets");
      }
      for (const icon of ["icon-192.png", "icon-512.png", "icon-maskable-512.png"]) {
        files.push(`/${icon}`);
      }
      const stilDir = join(outDir, "art", "stil");
      if (existsSync(stilDir)) {
        for (const name of readdirSync(stilDir)) {
          if (name.endsWith(".webp") || name.endsWith(".woff2")) {
            files.push(`/art/stil/${name}`);
          }
        }
      }
      const unique = [...new Set(files)].sort();
      writeFileSync(join(outDir, "precache.json"), `${JSON.stringify(unique)}\n`);
      const swPath = join(outDir, "sw.js");
      const entries = unique.map((url) => {
        const rel = url === "/" ? "index.html" : url.replace(/^\//, "");
        const full = join(outDir, rel);
        return { url, sha256: existsSync(full) ? contentSha(full) : undefined };
      });
      const revision = createHash("sha256").update(revisionMaterial(entries)).digest("hex").slice(0, 16);
      writeFileSync(join(outDir, "cache-revision.txt"), `${revision}\n`);
      let sw = readFileSync(swPath, "utf8");
      if (!sw.includes("__CALIFIT_CACHE_REVISION__")) {
        throw new Error("sw.js missing __CALIFIT_CACHE_REVISION__ placeholder");
      }
      sw = sw.replaceAll("__CALIFIT_CACHE_REVISION__", revision);
      writeFileSync(swPath, sw);
    },
  };
}

function devHealthPlugin(): Plugin {
  return {
    name: "califit-dev-health",
    configureServer(server) {
      server.middlewares.use("/v1/health", (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ schemaVersion: 1, minAppVersion: "0.8.0", familyJoin: true }));
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [preact(), precacheManifestPlugin(), devHealthPlugin()],
  resolve: {
    alias: {
      "#doll-probe": join(__dirname, mode === "probe" ? "src/bilderbuch/doll-probe.ts" : "src/bilderbuch/doll-probe-empty.ts"),
    },
  },
  build: {
    outDir: mode === "probe" ? "dist-probe" : "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: join(__dirname, "index.html"),
        sw: join(__dirname, "src/sw.ts"),
        ...(mode === "probe"
          ? {
              bilderbuch: join(__dirname, "bilderbuch.html"),
              bausteine: join(__dirname, "bausteine.html"),
              monsterbogen: join(__dirname, "monster-bogen.html"),
              gebietkacheln: join(__dirname, "gebiet-kacheln.html"),
              ausruestungbogen: join(__dirname, "ausruestung-bogen.html"),
              uniquesbogen: join(__dirname, "uniques-bogen.html"),
              skillsbogen: join(__dirname, "skills-bogen.html"),
            }
          : {}),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === "sw" ? "sw.js" : "assets/[name]-[hash].js"),
        manualChunks(id) {
          const norm = id.replaceAll("\\", "/");
          if (norm.includes("/node_modules/")) {
            return "vendor";
          }
          if (norm.includes("/src/engine/")) {
            return "engine";
          }
          if (
            norm.includes("/src/bilderbuch/") &&
            !norm.includes("-sheet.") &&
            !norm.endsWith("-main.tsx") &&
            !norm.endsWith("/main.tsx")
          ) {
            return "storybook-art";
          }
          if (norm.includes("/src/game/")) {
            return "game";
          }
          if (norm.includes("/src/ui/skill-fx.") || norm.includes("/src/ui/area-scene.")) {
            return "combat-art";
          }
          if (norm.includes("/src/sync/") || norm.includes("/src/store/")) {
            return "sync-store";
          }
          return undefined;
        },
      },
    },
    sourcemap: false,
    target: "es2022",
  },
  server: {
    port: 5173,
    strictPort: true,
  },
}));
