import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, isoDate } from "../utils.js";

export function registerAccountingTools(server: McpServer, client: FreeAgentClient): void {
  server.registerTool(
    "freeagent_get_profit_and_loss",
    {
      title: "Get Profit and Loss",
      description: "Get the profit and loss summary from FreeAgent for an accounting period or a date range (default: the current accounting period)",
      inputSchema: {
        accounting_period: z
          .string()
          .regex(/^\d{4}\/\d{2}$/, 'Use the form "2025/26"')
          .optional()
          .describe('Accounting period by its start and end years, e.g. "2025/26"; instead of from_date and to_date'),
        from_date: isoDate
          .optional()
          .describe("Start date for the P&L report in YYYY-MM-DD format"),
        to_date: isoDate
          .optional()
          .describe("End date for the P&L report in YYYY-MM-DD format"),
      },
    },
    async (args) => {
      logToolCall("freeagent_get_profit_and_loss", args);
      try {
        const params = buildParams(args);
        const data = await client.get("/accounting/profit_and_loss/summary", params);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_get_balance_sheet",
    {
      title: "Get Balance Sheet",
      description: "Get the balance sheet from FreeAgent, optionally as at a specific date",
      inputSchema: {
        as_at_date: isoDate
          .optional()
          .describe("Date to retrieve the balance sheet as at, in YYYY-MM-DD format"),
      },
    },
    async (args) => {
      logToolCall("freeagent_get_balance_sheet", args);
      try {
        const params = buildParams(args);
        const data = await client.get("/accounting/balance_sheet", params);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_get_opening_balances",
    {
      title: "Get Opening Balances",
      description: "Get the opening balances from the FreeAgent balance sheet",
      inputSchema: {},
    },
    async () => {
      logToolCall("freeagent_get_opening_balances");
      try {
        const data = await client.get("/accounting/balance_sheet/opening_balances");
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_get_trial_balance",
    {
      title: "Get Trial Balance",
      description: "Get the trial balance summary from FreeAgent with optional date range filtering",
      inputSchema: {
        from_date: isoDate
          .optional()
          .describe("Start date for the trial balance in YYYY-MM-DD format"),
        to_date: isoDate
          .optional()
          .describe("End date for the trial balance in YYYY-MM-DD format"),
      },
    },
    async (args) => {
      logToolCall("freeagent_get_trial_balance", args);
      try {
        const params = buildParams(args);
        const data = await client.get("/accounting/trial_balance/summary", params);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_get_trial_balance_opening",
    {
      title: "Get Trial Balance Opening",
      description: "Get the trial balance opening balances from FreeAgent",
      inputSchema: {},
    },
    async () => {
      logToolCall("freeagent_get_trial_balance_opening");
      try {
        const data = await client.get("/accounting/trial_balance/summary/opening_balances");
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
