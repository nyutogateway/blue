// Calls one tool on the MCP server the way Claude Code does (stdio). For trying the server by hand.
// Usage: node packages/mcp/scripts/call.ts <tool> [json args | @file.json] [image out dir]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [tool, rawArgs = "{}", outDir = "."] = process.argv.slice(2);
if (!tool) throw new Error("usage: call.ts <tool> [json args | @file.json] [image out dir]");
const args = JSON.parse(rawArgs.startsWith("@") ? readFileSync(rawArgs.slice(1), "utf8") : rawArgs);

const transport = new StdioClientTransport({
  command: "node",
  args: ["--env-file-if-exists=packages/mcp/.env", "packages/mcp/src/server.ts"],
  stderr: "inherit",
  env: Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined)) as Record<string, string>,
});
const client = new Client({ name: "call-script", version: "0.0.0" });
await client.connect(transport);
const res = await client.callTool({ name: tool, arguments: args });
let n = 0;
for (const c of res.content as { type: string; text?: string; data?: string }[]) {
  if (c.type === "text") console.log(c.text);
  if (c.type === "image" && c.data) {
    const file = `${outDir}/${tool}-${++n}.png`;
    mkdirSync(outDir, { recursive: true });
    writeFileSync(file, Buffer.from(c.data, "base64"));
    console.log(`[image saved: ${file}]`);
  }
}
if (res.isError) process.exitCode = 1;
await client.close();
