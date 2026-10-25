import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AuthContext } from "@/lib/api/auth-context";
import { registerAllTools } from "./tools";
import { APP_SLUG } from "@/config/brand";

export function createMcpServer(ctx: AuthContext): McpServer {
  const server = new McpServer({
    name: APP_SLUG,
    version: "0.1.0",
  });

  registerAllTools(server, ctx);

  return server;
}
