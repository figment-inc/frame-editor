import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import path from "path";
import type { Plugin } from "vite";

function saveEndpoint(): Plugin {
  const outputDir = path.resolve(__dirname, "public", "output");

  return {
    name: "save-endpoint",
    configureServer(server) {
      // POST /api/save — save a single file (supports subdirectories via x-filename)
      server.middlewares.use("/api/save", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method not allowed");
          return;
        }

        const filename = (req.headers["x-filename"] as string) || "output.webm";
        const fullPath = path.join(outputDir, filename);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });

        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.from(chunk));
        }
        const buffer = Buffer.concat(chunks);
        fs.writeFileSync(fullPath, buffer);

        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ url: `/output/${filename}` }));
      });

      // GET /api/list?dir=02-chromakey — list files in an output subdirectory
      server.middlewares.use("/api/list", (req, res) => {
        const url = new URL(req.url!, "http://localhost");
        const dir = url.searchParams.get("dir") || "";
        const fullDir = path.join(outputDir, dir);

        if (!fs.existsSync(fullDir)) {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ files: [] }));
          return;
        }

        const files = fs.readdirSync(fullDir).filter(f => !f.startsWith(".")).sort();
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ files }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), saveEndpoint()],
});
