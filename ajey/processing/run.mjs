import path from "node:path";
import { fileURLToPath } from "node:url";
import { SignalRunner, ConsoleSubscriber } from "station-signal";
import { SqliteAdapter } from "station-adapter-sqlite";
const directory = path.dirname(fileURLToPath(import.meta.url));
process.env.AJEY_DATA_DIR = path.resolve(
  process.env.AJEY_DATA_DIR ?? path.join(directory, "../data"),
);
const adapter = new SqliteAdapter({ dbPath: path.join(directory, "jobs.db") });

const runner = new SignalRunner({
  adapter,
  signalsDir: path.join(directory, "signals"),
  maxConcurrent: 1,
  subscribers: [new ConsoleSubscriber()],
  pollIntervalMs: 250,
  retryBackoffMs: 2500,
});
await runner.initialize();
const running = runner.start();
try {
  const { publishIndex } = await import("./signals/snapshot.ts");
  const id = await publishIndex.trigger({});
  const run = await runner.waitForRun(id, { timeoutMs: 280_000, pollMs: 250 });
  if (run?.status !== "completed")
    throw new Error(run?.error ?? "Station processing did not complete");
  console.log(run.output);
} finally {
  await runner.stop({ graceful: true, timeoutMs: 5000 });
  await running;
}
