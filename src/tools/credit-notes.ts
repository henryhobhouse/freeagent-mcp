import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { lineItemSchemas } from "./line-items.js";
import { resourceRefs } from "./refs.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly, viewWithLastMonths, isoDate, isoTimestamp, sortBy } from "../utils.js";

export function registerCreditNoteTools(server: McpServer, client: FreeAgentClient): void {
  const refs = resourceRefs(client);
  const items = lineItemSchemas(refs);
  // List credit notes
  server.registerTool(
    "freeagent_list_credit_notes",
    {
      title: "List Credit Notes",
      description: "List credit notes from FreeAgent with optional filtering and sorting",
      inputSchema: {
        view: viewWithLastMonths([
          "all",
          "recent_open_or_overdue",
          "open",
          "overdue",
          "open_or_overdue",
          "draft",
          "refunded",
        ])
          .optional()
          .describe('Filter credit notes by view, or "last_N_months" such as "last_3_months"'),
        updated_since: isoTimestamp
          .optional()
          .describe("Only return credit notes updated since this ISO 8601 date"),
        sort: sortBy(["created_at", "updated_at"])
          .optional()
          .describe('Sort order; prefix with "-" for descending, e.g. "-updated_at"'),
        contact: refs.contact.optional().describe("Filter by contact ID or URL"),
        project: refs.project.optional().describe("Filter by project ID or URL"),
        nested_credit_note_items: z
          .boolean()
          .optional()
          .describe("Whether to include nested credit note items in the response"),
        ...paginationParams,
      },
    },
    async (args) => {
      logToolCall("freeagent_list_credit_notes", args);
      try {
        const params = buildParams(args);
        const data = await client.getList("/credit_notes", params);
        return listResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Get credit note
  server.registerTool(
    "freeagent_get_credit_note",
    {
      title: "Get Credit Note",
      description: "Get a single credit note from FreeAgent by ID",
      inputSchema: {
        credit_note_id: safeId.describe("The ID of the credit note to retrieve"),
      },
    },
    async ({ credit_note_id }) => {
      logToolCall("freeagent_get_credit_note", { credit_note_id });
      try {
        const data = await client.get(`/credit_notes/${credit_note_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Create credit note
  server.registerTool(
    "freeagent_create_credit_note",
    {
      title: "Create Credit Note",
      description: "Create a new credit note in FreeAgent",
      inputSchema: {
        contact: refs.contact,
        dated_on: isoDate.describe("Credit note date in YYYY-MM-DD format"),
        payment_terms_in_days: z
          .number()
          .int()
          .min(0)
          .describe("Payment terms in days; 0 shows 'Due on Receipt'"),
        currency: z
          .string()
          .optional()
          .describe("Currency code, e.g. GBP, USD"),
        comments: z
          .string()
          .optional()
          .describe("Comments or notes for the credit note"),
        credit_note_items: z.array(items.creditNoteItem).optional().describe("The credit note's line items"),
      },
    },
    async (args) => {
      logToolCall("freeagent_create_credit_note", { contact: args.contact, dated_on: args.dated_on, currency: args.currency });
      try {
        const credit_note = definedOnly(args);

        const data = await client.postJson("/credit_notes", { credit_note });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Update credit note
  server.registerTool(
    "freeagent_update_credit_note",
    {
      title: "Update Credit Note",
      description: "Update an existing credit note in FreeAgent",
      inputSchema: {
        credit_note_id: safeId.describe("The ID of the credit note to update"),
        dated_on: isoDate
          .optional()
          .describe("Credit note date in YYYY-MM-DD format"),
        payment_terms_in_days: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Payment terms in days"),
        comments: z
          .string()
          .optional()
          .describe("Comments or notes for the credit note"),
        credit_note_items: z
          .array(items.creditNoteItemChange)
          .optional()
          .describe("Items to add (no id), change (id and the fields to change) or delete (id and _destroy: 1)"),
      },
    },
    async ({ credit_note_id, ...rest }) => {
      logToolCall("freeagent_update_credit_note", { credit_note_id });
      try {
        const credit_note = definedOnly(rest);

        const data = await client.putJson(`/credit_notes/${credit_note_id}`, { credit_note });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Delete credit note
  server.registerTool(
    "freeagent_delete_credit_note",
    {
      title: "Delete Credit Note",
      description: "Delete a credit note from FreeAgent",
      inputSchema: {
        credit_note_id: safeId.describe("The ID of the credit note to delete"),
      },
    },
    async ({ credit_note_id }) => {
      logToolCall("freeagent_delete_credit_note", { credit_note_id });
      try {
        const data = await client.deleteReq(`/credit_notes/${credit_note_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );


  // A credit note is created as a draft and stays one until marked as sent.
  // FreeAgent removed mark_as_cancelled for credit notes in 2024.
  server.registerTool(
    "freeagent_mark_credit_note_as_sent",
    {
      title: "Mark Credit Note as Sent",
      description: "Mark a draft credit note as sent",
      inputSchema: {
        credit_note_id: safeId.describe("The ID of the credit note"),
      },
    },
    async ({ credit_note_id }) => {
      logToolCall("freeagent_mark_credit_note_as_sent", { credit_note_id });
      try {
        const data = await client.putJson(`/credit_notes/${credit_note_id}/transitions/mark_as_sent`, {});
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_mark_credit_note_as_draft",
    {
      title: "Mark Credit Note as Draft",
      description: "Return a sent credit note to draft",
      inputSchema: {
        credit_note_id: safeId.describe("The ID of the credit note"),
      },
    },
    async ({ credit_note_id }) => {
      logToolCall("freeagent_mark_credit_note_as_draft", { credit_note_id });
      try {
        const data = await client.putJson(`/credit_notes/${credit_note_id}/transitions/mark_as_draft`, {});
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
