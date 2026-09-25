import { signal } from "station-signal";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { fetchUniverse } from "../../lib/markets/provider.ts";
import { createSnapshot, snapshotSchema } from "../../lib/markets/engine.ts";
export const publishIndex = signal("publishIndex")
  .timeout(90_000)
  .retries(2)
  .run(async () => {
    const directory = path.resolve(process.env.AJEY_DATA_DIR ?? "../data");
    const destination = path.join(directory, "market-snapshot.json");
    let previous;
    try {
      previous = snapshotSchema.parse(
        JSON.parse(await readFile(destination, "utf8")),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const tokens = await fetchUniverse();
    const snapshot = createSnapshot(tokens, previous);
    await mkdir(directory, { recursive: true });
    const temp = path.join(directory, `snapshot-${process.pid}.tmp`);
    await writeFile(temp, JSON.stringify(snapshot, null, 2) + "\n");
    await rename(temp, destination);
    return {
      observedAt: snapshot.observedAt,
      universeCount: tokens.length,
      eligibleCount: snapshot.eligibleCount,
      counts: snapshot.indexes.map((i) => ({
        ticker: i.ticker,
        count: i.holdings.length,
      })),
    };
  });
