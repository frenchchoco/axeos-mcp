import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";
import { loadConfig } from "../src/config.js";

describe("createServer", () => {
  it("registers the documented tool set", async () => {
    const server = createServer({ config: loadConfig({ MINERS: "gamma@192.168.1.50" }) });
    const client = new Client({ name: "axeos-mcp-test", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const listed = await client.listTools();
      const names = listed.tools.map((t) => t.name).sort();
      expect(names).toEqual(
        [
          "get_ckpool_stats",
          "get_fleet_summary",
          "get_miner_asic",
          "get_miner_settings",
          "get_miner_statistics",
          "get_miner_status",
          "list_miners",
          "restart_miner",
          "set_miner_settings",
        ].sort(),
      );

      const listedMiners = await client.callTool({ name: "list_miners", arguments: {} });
      expect(listedMiners.isError).toBeFalsy();
      const text = (listedMiners.content as { type: string; text: string }[])[0]?.text;
      expect(text).toContain("gamma");
      expect(text).toContain("192.168.1.50");
    } finally {
      await client.close();
      await server.close();
    }
  });
});
