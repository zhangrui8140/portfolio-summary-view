import { createApp } from "./app.ts";

const port = Number(process.env.PORT ?? 47231);
const host = process.env.HOST ?? "0.0.0.0";
const app = createApp({
  dbPath: process.env.DATABASE_PATH ?? "./data/portfolio.sqlite",
  enableScheduler: process.env.SCHEDULER !== "false",
  serveStatic: process.env.SERVE_STATIC === "true",
  testTriggers: process.env.ENABLE_TEST_TRIGGERS !== "false",
});

const actual = await app.listen(port, host);
console.log(`portfolio-monitor http://${host}:${actual}`);
