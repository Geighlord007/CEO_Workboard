import { describe, expect, it } from "vitest";
import { handleMcpMessage } from "../../mcp/server";

describe("workboard-mcp JSON-RPC handler", () => {
  it("handles initialize and tools/list with expected tool catalog", async () => {
    const initRes = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize" })) as {
      result?: { protocolVersion: string; serverInfo: { name: string } };
    };
    expect(initRes.result?.protocolVersion).toBe("2024-11-05");
    expect(initRes.result?.serverInfo.name).toBe("workboard-mcp");

    const listRes = (await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" })) as {
      result?: { tools: { name: string }[] };
    };
    const names = listRes.result?.tools.map((t) => t.name) ?? [];
    expect(names).toEqual([
      "wb_briefing",
      "wb_search",
      "wb_molecule_dossier",
      "wb_dossier",
      "wb_stats",
      "wb_ceo_report",
      "wb_propose_changes",
      "wb_apply_changes",
    ]);
  });

  it("ignores notifications and rejects unknown methods or tools cleanly", async () => {
    const notif = await handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notif).toBeNull();

    const unknown = (await handleMcpMessage({ jsonrpc: "2.0", id: 3, method: "nope/unknown" })) as {
      error?: { code: number };
    };
    expect(unknown.error?.code).toBe(-32601);

    const badTool = (await handleMcpMessage({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "wb_unknown", arguments: {} },
    })) as { result?: { isError: boolean } };
    expect(badTool.result?.isError).toBe(true);
  });
});
