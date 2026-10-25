import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { AuthContext } from "@/lib/api/auth-context";
import { wrapTool } from "@/lib/mcp/errors";
import { BIR_ARCHIVE_ROLE, requireBirRole } from "@/lib/bir/roles";
import { runBirArchiveForOrg } from "@/lib/bir/archive/run";

/**
 * BIR archive tools.
 *
 * The repo convention (AGENTS.md) is that every user-facing feature has an MCP
 * tool, and the archive endpoint is no exception. This mirrors
 * POST /api/v1/bir/archive/run: same core function, same Admin-only rule through
 * the same guard, same synchronous behaviour — so the two surfaces cannot drift
 * apart in what they permit.
 */
export function registerBirArchiveTools(server: McpServer, ctx: AuthContext) {
  server.tool(
    "run_bir_archive",
    "Export a closed BIR year to object storage for this organisation. Writes three artefacts (invoices JSON, Sales Book CSV and a manifest carrying checksums) under bir-archive/{organizationId}/{untilYear}/, overwriting any previous run for that year. Requires the BIR Admin role. Returns the object keys, the bytes written and record counts.",
    {
      untilYear: z
        .number()
        .int()
        .min(2000)
        .max(2100)
        .optional()
        .describe(
          "The last calendar year to include (2025 archives everything issued on or before 2025-12-31). Defaults to the previous year, because the current year is still open and still issuing numbers."
        ),
    },
    (params) =>
      wrapTool(ctx, async () => {
        // Throws AuthError (surfaced as a 403 by wrapTool), exactly as the REST
        // endpoint does.
        requireBirRole(ctx, BIR_ARCHIVE_ROLE);

        const result = await runBirArchiveForOrg(ctx.organizationId, {
          untilYear: params.untilYear,
        });

        return {
          organizationId: result.organizationId,
          untilYear: result.untilYear,
          keys: result.keys,
          bytes: result.bytes,
          counts: result.counts,
        };
      })
  );
}
