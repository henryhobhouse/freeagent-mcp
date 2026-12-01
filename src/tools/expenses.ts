import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly } from "../utils.js";
import { readAttachment, attachmentPathSchema } from "../attachment.js";

// Shared by create and update: update takes every field as optional.
const expenseFields = {
  user: z.string().describe("URL of the user claiming the expense"),
  category: z.string().describe("Category URL for the expense"),
  dated_on: z.string().describe("Date of the expense (YYYY-MM-DD)"),
  description: z.string().describe("Description of the expense"),
  gross_value: z
    .string()
    .describe('Gross value as a decimal string; negative for a cost the claimant paid, e.g. "-12.50"'),
  currency: z.string().optional().describe("Currency code (e.g. GBP, USD)"),
  sales_tax_rate: z.string().optional().describe("Sales tax rate as a decimal string"),
  project: z.string().optional().describe("Project URL, to rebill the expense to a project"),
  rebill_type: z.enum(["cost", "markup", "price"]).optional().describe("How to rebill to the project"),
  rebill_factor: z
    .string()
    .optional()
    .describe("Markup or price factor; required when rebill_type is markup or price"),
  receipt_reference: z.string().optional().describe("Receipt reference for the expense"),
};

export function registerExpenseTools(server: McpServer, client: FreeAgentClient): void {
  server.tool(
    "freeagent_list_expenses",
    "List expenses from FreeAgent with optional filtering by view, date range, and project",
    {
      view: z
        .enum(["recent", "recurring"])
        .optional()
        .describe("Filter expenses by view"),
      from_date: z
        .string()
        .optional()
        .describe("Start date filter (YYYY-MM-DD)"),
      to_date: z
        .string()
        .optional()
        .describe("End date filter (YYYY-MM-DD)"),
      updated_since: z
        .string()
        .optional()
        .describe("Only return expenses updated since this ISO 8601 timestamp"),
      project: z
        .string()
        .optional()
        .describe("Filter by project URL"),
      ...paginationParams,
    },
    async (args) => {
      logToolCall("freeagent_list_expenses", args);
      try {
        const params = buildParams(args);
        const data = await client.getList("/expenses", params);
        return listResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.tool(
    "freeagent_get_expense",
    "Get a single expense from FreeAgent by ID",
    {
      expense_id: safeId.describe("The ID of the expense to retrieve"),
    },
    async ({ expense_id }) => {
      logToolCall("freeagent_get_expense", { expense_id });
      try {
        const data = await client.get(`/expenses/${expense_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.tool(
    "freeagent_create_expense",
    "Create a new expense in FreeAgent",
    {
      ...expenseFields,
      attachment_path: attachmentPathSchema,
    },
    async ({ attachment_path, ...fields }) => {
      logToolCall("freeagent_create_expense", {
        user: fields.user,
        category: fields.category,
        dated_on: fields.dated_on,
        gross_value: fields.gross_value,
        attachment_path,
      });
      try {
        const expense = definedOnly(fields);
        if (attachment_path !== undefined) expense.attachment = await readAttachment(attachment_path);

        const data = await client.postJson("/expenses", { expense });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.tool(
    "freeagent_update_expense",
    "Update an existing expense in FreeAgent",
    {
      expense_id: safeId.describe("The ID of the expense to update"),
      ...z.object(expenseFields).partial().shape,
      attachment_path: attachmentPathSchema,
    },
    async ({ expense_id, attachment_path, ...fields }) => {
      logToolCall("freeagent_update_expense", { expense_id, attachment_path });
      try {
        const expense = definedOnly(fields);
        if (attachment_path !== undefined) expense.attachment = await readAttachment(attachment_path);

        const data = await client.putJson(`/expenses/${expense_id}`, { expense });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.tool(
    "freeagent_delete_expense",
    "Delete an expense from FreeAgent",
    {
      expense_id: safeId.describe("The ID of the expense to delete"),
    },
    async ({ expense_id }) => {
      logToolCall("freeagent_delete_expense", { expense_id });
      try {
        const data = await client.deleteReq(`/expenses/${expense_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
