#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { FreeAgentClient } from "./client.js";
import { runAuthFlow, getValidAccessToken, getApiBase } from "./auth.js";
import type { OAuthConfig } from "./auth.js";
import { withToolPolicy } from "./policy.js";
import { TOOLSETS, parseToolsets, registerToolsets } from "./toolsets.js";

// Inlined from package.json by scripts/bundle.mjs.
declare const PACKAGE_VERSION: string;

const FREEAGENT_ACCESS_TOKEN = process.env.FREEAGENT_ACCESS_TOKEN;
const FREEAGENT_CLIENT_ID = process.env.FREEAGENT_CLIENT_ID;
const FREEAGENT_CLIENT_SECRET = process.env.FREEAGENT_CLIENT_SECRET;
const FREEAGENT_SANDBOX = process.env.FREEAGENT_SANDBOX === "true";
const FREEAGENT_BASE_URL = process.env.FREEAGENT_BASE_URL;
const FREEAGENT_ENABLE_SENSITIVE_TOOLS =
  process.env.FREEAGENT_ENABLE_SENSITIVE_TOOLS === "true";
const FREEAGENT_READ_ONLY = parseReadOnly(process.env.FREEAGENT_READ_ONLY);
const FREEAGENT_TOOLSETS = parseToolsetsOrExit(process.env.FREEAGENT_TOOLSETS);

function parseToolsetsOrExit(value: string | undefined): string[] {
  try {
    return parseToolsets(value);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

// A safety switch must fail closed: FREEAGENT_READ_ONLY=1 or TRUE silently starting
// with every write tool would be worse than refusing to start.
function parseReadOnly(value: string | undefined): boolean {
  const v = value?.trim().toLowerCase();
  if (!v || v === "false" || v === "0" || v === "no") return false;
  if (v === "true" || v === "1" || v === "yes") return true;
  console.error(`FREEAGENT_READ_ONLY must be true or false, got ${JSON.stringify(value)}`);
  process.exit(1);
}

function buildOAuthConfig(): OAuthConfig | null {
  if (FREEAGENT_CLIENT_ID && FREEAGENT_CLIENT_SECRET) {
    return {
      clientId: FREEAGENT_CLIENT_ID,
      clientSecret: FREEAGENT_CLIENT_SECRET,
      sandbox: FREEAGENT_SANDBOX,
    };
  }
  return null;
}

// Handle `npx freeagent-mcp-server auth` subcommand
if (process.argv[2] === "auth") {
  const config = buildOAuthConfig();
  if (!config) {
    console.error(
      "Missing FREEAGENT_CLIENT_ID and FREEAGENT_CLIENT_SECRET environment variables.\n" +
        "Set these from your FreeAgent Developer Dashboard app credentials."
    );
    process.exit(1);
  }
  runAuthFlow(config)
    .then(() => {
      console.log("Authentication complete! Tokens saved.");
      console.log("You can now start the MCP server.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Authentication failed:", err.message);
      process.exit(1);
    });
} else {
  // Normal server mode
  let client: FreeAgentClient;

  if (FREEAGENT_ACCESS_TOKEN) {
    // Legacy: direct access token
    client = new FreeAgentClient(
      FREEAGENT_ACCESS_TOKEN,
      FREEAGENT_BASE_URL || getApiBase(FREEAGENT_SANDBOX)
    );
  } else {
    const config = buildOAuthConfig();
    if (!config) {
      console.error(
        "Missing credentials. Provide one of:\n" +
          "  1. FREEAGENT_CLIENT_ID + FREEAGENT_CLIENT_SECRET (recommended)\n" +
          "  2. FREEAGENT_ACCESS_TOKEN (legacy)\n\n" +
          "For option 1, run `npx freeagent-mcp-server auth` first to authenticate."
      );
      process.exit(1);
    }
    const baseUrl = FREEAGENT_BASE_URL || getApiBase(config.sandbox);
    client = new FreeAgentClient(
      () => getValidAccessToken(config),
      baseUrl
    );
  }

  const instructions: string[] = [];
  if (FREEAGENT_READ_ONLY) {
    instructions.push(
      "This FreeAgent server is in read-only mode (FREEAGENT_READ_ONLY): only list and get tools exist. " +
        "Nothing can be created, changed, deleted or sent; say so rather than looking for a tool."
    );
  }
  if (FREEAGENT_TOOLSETS.length < Object.keys(TOOLSETS).length) {
    instructions.push(
      `Only these FreeAgent tool groups are loaded (FREEAGENT_TOOLSETS): ${FREEAGENT_TOOLSETS.join(", ")}. ` +
        "Other parts of FreeAgent can't be reached from here; say so rather than looking for a tool."
    );
  }
  const server = new McpServer(
    { name: "freeagent-mcp", version: PACKAGE_VERSION },
    instructions.length ? { instructions: instructions.join(" ") } : undefined
  );
  const tools = withToolPolicy(server, {
    allowSensitive: FREEAGENT_ENABLE_SENSITIVE_TOOLS,
    readOnly: FREEAGENT_READ_ONLY,
  });

  registerToolsets(tools, client, FREEAGENT_TOOLSETS);

  async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("FreeAgent MCP Server running on stdio");
  }

  main().catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
  });
}
