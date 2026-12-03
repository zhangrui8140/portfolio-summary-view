import path from "node:path";
import type { Server } from "node:http";
import { openDatabase } from "./db.ts";
import { createHttpServer } from "./http.ts";
import { startScheduler } from "./scheduler.ts";
import { seedIfEmpty } from "./seed.ts";

export type AppOptions = {
  dbPath: string;
  enableScheduler: boolean;
  serveStatic: boolean;
  testTriggers: boolean;
  staticDir?: string;
};

export type App = {
  listen(port: number, host: string): Promise<number>;
  close(): Promise<void>;
};

export function createApp(options: AppOptions): App {
  const db = openDatabase(options.dbPath);
  seedIfEmpty(db);
  const stopScheduler = options.enableScheduler ? startScheduler(db) : () => undefined;
  const server = createHttpServer({
    db,
    testTriggers: options.testTriggers,
    serveStatic: options.serveStatic,
    staticDir: path.resolve(options.staticDir ?? "dist/client"),
  });
  return {
    listen(port, host) {
      return new Promise((resolve) => {
        server.listen(port, host, () => {
          const address = server.address();
          resolve(typeof address === "object" && address ? address.port : port);
        });
      });
    },
    close() {
      stopScheduler();
      return closeServer(server, db);
    },
  };
}

function closeServer(server: Server, db: { close(): void }): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      try { db.close(); } catch { /* already closed */ }
      if (error) reject(error);
      else resolve();
    });
  });
}
