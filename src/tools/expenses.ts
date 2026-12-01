import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { resourceRefs, type ResourceRefs } from "./refs.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly, isoDate, isoTimestamp, decimal } from "../utils.js";
import { readAttachment, attachmentPathSchema } from "../attachment.js";

// Shared by create and update: update takes every field as optional.
const expenseFields = (refs: ResourceRefs) => ({
  user: refs.user.describe("User claiming the expense: ID or URL"),
  category: refs.expenseCategory,
  dated_on: isoDate.describe("Date of the expense (YYYY-MM-DD)"),
  description: z.string().describe("Description of the expense"),
  gross_value: decimal
    .optional()
    .describe(
      'Gross value as a decimal string; negative for a cost the claimant paid, e.g. "-12.50". Required unless category is "Mileage"'
    ),
  currency: z.string().optional().describe("Currency code (e.g. GBP, USD)"),
  sales_tax_rate: decimal.optional().describe("Sales tax rate as a decimal string"),
  project: refs.project.optional().describe("Project ID or URL, to rebill the expense to a project"),
  rebill_type: z.enum(["cost", "markup", "price"]).optional().describe("How to rebill to the project"),
  rebill_factor: decimal
    .optional()
    .describe("Markup or price factor; required when rebill_type is markup or price"),
  receipt_reference: z.string().optional().describe("Receipt reference for the expense"),
  // Mileage claims (category "Mileage"): FreeAgent works out the value from these.
  mileage: decimal.optional().describe('Miles travelled, for a mileage claim, e.g. "42"'),
  vehicle_type: z.enum(["Car", "Motorcycle", "Bicycle"]).optional().describe("Vehicle, for a mileage claim"),
  engine_type: z
    .string()
    .optional()
    .describe(
      'Car or motorcycle engine: Petrol (default), Diesel, LPG, Electric, "Electric (Home charger)" or "Electric (Public charger)". The options valid on a date are in freeagent_get_mileage_settings'
    ),
  engine_size: z
    .string()
    .optional()
    .describe('Car or motorcycle engine size, e.g. "1401-2000cc", as listed by freeagent_get_mileage_settings'),
  reclaim_mileage: z
    .union([z.literal(0), z.literal(1)])
    .optional()
    .describe("1 to reclaim at HMRC's approved mileage (AMAP) rate; 0 (default) to only rebill"),
  have_vat_receipt: z.boolean().optional().describe("Whether there is a VAT receipt for fuel, when reclaiming"),
});

/** What FreeAgent requires of a new expense beyond the schema's own required fields. */
function checkNewExpense(fields: { category: string; gross_value?: string; mileage?: string; vehicle_type?: string }) {
  if (fields.category === "Mileage") {
    if (fields.mileage === undefined || fields.vehicle_type === undefined) {
      throw new Error("A mileage claim needs mileage and vehicle_type");
    }
  } else if (fields.gross_value === undefined) {
    throw new Error('gross_value is required unless category is "Mileage"');
  }
}

export function registerExpenseTools(server: McpServer, client: FreeAgentClient): void {
  const refs = resourceRefs(client);
  const expenseShape = expenseFields(refs);
  server.registerTool(
    "freeagent_list_expenses",
    {
      title: "List Expenses",
      description: "List expenses from FreeAgent with optional filtering by view, date range, and project",
      inputSchema: {
        view: z
          .enum(["recent", "recurring"])
          .optional()
          .describe("Filter expenses by view"),
        from_date: isoDate
          .optional()
          .describe("Start date filter (YYYY-MM-DD)"),
        to_date: isoDate
          .optional()
          .describe("End date filter (YYYY-MM-DD)"),
        updated_since: isoTimestamp
          .optional()
          .describe("Only return expenses updated since this ISO 8601 timestamp"),
        project: refs.project.optional().describe("Filter by project ID or URL"),
        ...paginationParams,
      },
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

  server.registerTool(
    "freeagent_get_expense",
    {
      title: "Get Expense",
      description: "Get a single expense from FreeAgent by ID",
      inputSchema: {
        expense_id: safeId.describe("The ID of the expense to retrieve"),
      },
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

  server.registerTool(
    "freeagent_create_expense",
    {
      title: "Create Expense",
      description: "Create a new expense in FreeAgent",
      inputSchema: {
        ...expenseShape,
        attachment_path: attachmentPathSchema,
      },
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
        checkNewExpense(fields);
        const expense = definedOnly(fields);
        if (attachment_path !== undefined) expense.attachment = await readAttachment(attachment_path);

        const data = await client.postJson("/expenses", { expense });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_update_expense",
    {
      title: "Update Expense",
      description: "Update an existing expense in FreeAgent",
      inputSchema: {
        expense_id: safeId.describe("The ID of the expense to update"),
        ...z.object(expenseShape).partial().shape,
        attachment_path: attachmentPathSchema,
      },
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

  server.registerTool(
    "freeagent_delete_expense",
    {
      title: "Delete Expense",
      description: "Delete an expense from FreeAgent",
      inputSchema: {
        expense_id: safeId.describe("The ID of the expense to delete"),
      },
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

  server.registerTool(
    "freeagent_get_mileage_settings",
    {
      title: "Get Mileage Settings",
      description: "Get FreeAgent's mileage settings: the engine types and sizes valid for a mileage claim on each date range, and the mileage rates",
      inputSchema: {},
    },
    async () => {
      logToolCall("freeagent_get_mileage_settings");
      try {
        const data = await client.get("/expenses/mileage_settings");
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
