import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { lineItemSchemas, billItemsForUpdate } from "./line-items.js";
import { resourceRefs } from "./refs.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly, isoDate, isoTimestamp } from "../utils.js";
import { readAttachment, attachmentPathSchema } from "../attachment.js";

export function registerBillTools(server: McpServer, client: FreeAgentClient): void {
  const refs = resourceRefs(client);
  const items = lineItemSchemas(refs);
  // List bills
  server.registerTool(
    "freeagent_list_bills",
    {
      title: "List Bills",
      description: "List bills from FreeAgent with optional filtering by view, date range, contact, or project",
      inputSchema: {
        view: z
          .enum([
            "all",
            "open",
            "overdue",
            "open_or_overdue",
            "open_or_overdue_payments",
            "open_or_overdue_refunds",
            "paid",
            "recurring",
            "hire_purchase",
            "cis",
          ])
          .optional()
          .describe("Filter bills by view"),
        from_date: isoDate
          .optional()
          .describe("Filter bills from this date (YYYY-MM-DD)"),
        to_date: isoDate
          .optional()
          .describe("Filter bills to this date (YYYY-MM-DD)"),
        updated_since: isoTimestamp
          .optional()
          .describe("Only return bills updated since this ISO 8601 date"),
        contact: refs.contact.optional().describe("Filter by contact ID or URL"),
        project: refs.project.optional().describe("Filter by project ID or URL"),
        nested_bill_items: z
          .boolean()
          .optional()
          .describe("Whether to include nested bill items in the response"),
        ...paginationParams,
      },
    },
    async (args) => {
      logToolCall("freeagent_list_bills", args);
      try {
        const params = buildParams(args);
        const data = await client.getList("/bills", params);
        return listResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Get bill
  server.registerTool(
    "freeagent_get_bill",
    {
      title: "Get Bill",
      description: "Get a single bill from FreeAgent by ID",
      inputSchema: {
        bill_id: safeId.describe("The ID of the bill to retrieve"),
      },
    },
    async ({ bill_id }) => {
      logToolCall("freeagent_get_bill", { bill_id });
      try {
        const data = await client.get(`/bills/${bill_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Create bill
  server.registerTool(
    "freeagent_create_bill",
    {
      title: "Create Bill",
      description: "Create a new bill in FreeAgent, with up to 40 line items",
      inputSchema: {
        contact: refs.contact,
        reference: z.string().describe("Bill reference"),
        dated_on: isoDate.describe("Bill date (YYYY-MM-DD)"),
        due_on: isoDate.describe("Bill due date (YYYY-MM-DD)"),
        bill_items: z.array(items.billItem).min(1).max(40).describe("The bill's line items"),
        currency: z.string().optional().describe("Currency code, e.g. GBP"),
        comments: z.string().optional().describe("Comments on the bill"),
        attachment_path: attachmentPathSchema,
      },
    },
    async ({ contact, reference, dated_on, due_on, bill_items, currency, comments, attachment_path }) => {
      logToolCall("freeagent_create_bill", { contact, reference, dated_on, due_on, attachment_path });
      try {
        const bill = definedOnly({
          contact,
          reference,
          dated_on,
          due_on,
          bill_items,
          currency,
          comments,
        });
        if (attachment_path !== undefined) bill.attachment = await readAttachment(attachment_path);

        const data = await client.postJson("/bills", { bill });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Update bill
  server.registerTool(
    "freeagent_update_bill",
    {
      title: "Update Bill",
      description: "Update an existing bill in FreeAgent",
      inputSchema: {
        bill_id: safeId.describe("The ID of the bill to update"),
        reference: z.string().optional().describe("Bill reference"),
        dated_on: isoDate.optional().describe("Bill date (YYYY-MM-DD)"),
        due_on: isoDate.optional().describe("Bill due date (YYYY-MM-DD)"),
        comments: z.string().optional().describe("Comments on the bill"),
        bill_items: z
          .array(items.billItemChange)
          .max(40)
          .optional()
          .describe("Items to add (no url), change (url and the fields to change) or delete (url and _destroy: 1)"),
        attachment_path: attachmentPathSchema,
      },
    },
    async ({ bill_id, attachment_path, bill_items, ...rest }) => {
      logToolCall("freeagent_update_bill", { bill_id, ...rest, attachment_path });
      try {
        const bill = definedOnly(rest);
        if (bill_items !== undefined) bill.bill_items = billItemsForUpdate(bill_items);
        // Destructured out of `rest` above: this is a local path, not a bill field.
        if (attachment_path !== undefined) bill.attachment = await readAttachment(attachment_path);
        const data = await client.putJson(`/bills/${bill_id}`, { bill });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Delete bill
  server.registerTool(
    "freeagent_delete_bill",
    {
      title: "Delete Bill",
      description: "Delete a bill from FreeAgent",
      inputSchema: {
        bill_id: safeId.describe("The ID of the bill to delete"),
      },
    },
    async ({ bill_id }) => {
      logToolCall("freeagent_delete_bill", { bill_id });
      try {
        const data = await client.deleteReq(`/bills/${bill_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
