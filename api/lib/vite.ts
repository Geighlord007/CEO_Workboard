import type { Hono } from "hono";
import type { HttpBindings } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import fs from "fs";
import path from "path";

type App = Hono<{ Bindings: HttpBindings }>;

export function serveStaticFiles(app: App) {
  const distPath = path.resolve(import.meta.dirname, "../dist/public");

  app.use("*", serveStatic({
    root: "./dist/public",
    rewriteRequestPath: (pathname) => pathname === "/manual" || pathname === "/manual/"
      ? "/manual.html"
      : pathname,
  }));

  app.notFound((c) => {
    const p = c.req.path;
    if (c.req.method !== "GET" || p.startsWith("/api/") || /\.[a-z0-9]{1,8}$/i.test(p)) {
      c.header("Cache-Control", "private, no-store");
      return c.json({ error: "Not Found" }, 404);
    }
    const indexPath = path.resolve(distPath, "index.html");
    const content = fs.readFileSync(indexPath, "utf-8");
    c.header("Cache-Control", "private, no-cache");
    return c.html(content);
  });
}
