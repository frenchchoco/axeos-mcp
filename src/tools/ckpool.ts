import { CkpoolClient, type CkpoolReadResult } from "../ckpool/client.js";
import type { RuntimeDeps } from "./miners.js";

export async function getCkpoolStats(
  deps: RuntimeDeps,
  args: { user?: string; includePool?: boolean } = {},
): Promise<CkpoolReadResult> {
  const user = args.user ?? deps.config.ckpool.user;
  const includePool = args.includePool ?? true;
  const client = new CkpoolClient({
    logDir: deps.config.ckpool.logDir,
    url: deps.config.ckpool.url,
    timeoutMs: deps.config.timeoutMs,
    fetchImpl: deps.fetchImpl,
  });

  const result: CkpoolReadResult = { source: "" };
  const sources: string[] = [];

  if (includePool || !user) {
    const pool = await client.readPool();
    result.pool = pool.pool;
    sources.push(pool.source);
  }
  if (user) {
    const userStats = await client.readUser(user);
    result.user = userStats.user;
    sources.push(userStats.source);
  }
  result.source = sources.join(" + ");
  return result;
}
