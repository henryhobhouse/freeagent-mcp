import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { lineItemSchemas } from "./line-items.js";
import { resourceRefs } from "./refs.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly, isoDate, isoTimestamp } from "../utils.js";

export function registerEstimateTools(server: McpServer, client: FreeAgentClient): void {
  const refs = resourceRefs(client);
  const items = lineItemSchemas(refs);
  // List estimates
  server.tool(
    "freeagent_list_estimates",
    "List estimates from FreeAgent with optional filtering",
    {
      view: z
        .enum(["all", "recent", "draft", "non_draft", "sent", "approved", "rejected", "invoiced"])
        .optional()
        .describe("Filter estimates by view"),
      from_date: isoDate.optional().describe("Filter estimates from this date (YYYY-MM-DD)"),
      to_date: isoDate.optional().describe("Filter estimates to this date (YYYY-MM-DD)"),
      updated_since: isoTimestamp
        .optional()
        .describe("Only return estimates updated since this ISO 8601 date"),
      nested_estimate_items: z
        .boolean()
        .optional()
        .describe("Include nested estimate items in the response"),
      contact: refs.contact.optional().describe("Filter by contact ID or URL"),
      project: refs.project.optional().describe("Filter by project ID or URL"),
      ...paginationParams,
    },
    async (args) => {
      logToolCall("freeagent_list_estimates", args);
      try {
        const params = buildParams(args);
        const data = await client.getList("/estimates", params);
        return listResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Get estimate
  server.tool(
    "freeagent_get_estimate",
    "Get a single estimate from FreeAgent by ID",
    {
      estimate_id: safeId.describe("The estimate ID"),
    },
    async ({ estimate_id }) => {
      logToolCall("freeagent_get_estimate", { estimate_id });
      try {
        const data = await client.get(`/estimates/${estimate_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Create estimate
  server.tool(
    "freeagent_create_estimate",
    "Create a new estimate in FreeAgent",
    {
      contact: refs.contact,
      estimate_type: z
        .enum(["Estimate", "Quote", "Proposal"])
        .describe("Type of estimate"),
      dated_on: isoDate.describe("Estimate date (YYYY-MM-DD)"),
      currency: z.string().describe("Currency code"),
      reference: z.string().optional().describe("Estimate reference"),
      notes: z.string().optional().describe("Additional text shown on the estimate"),
      estimate_items: z.array(items.estimateItem).optional().describe("The estimate's line items"),
    },
    async ({
      contact,
      estimate_type,
      dated_on,
      currency,
      reference,
      notes,
      estimate_items,
    }) => {
      logToolCall("freeagent_create_estimate", { contact, estimate_type, dated_on, currency });
      try {
        const estimate = definedOnly({
          contact,
          estimate_type,
          dated_on,
          currency,
          reference,
          notes,
          estimate_items,
        });

        const data = await client.postJson("/estimates", { estimate });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Update estimate
  server.tool(
    "freeagent_update_estimate",
    "Update an existing estimate in FreeAgent",
    {
      estimate_id: safeId.describe("The estimate ID"),
      dated_on: isoDate.optional().describe("Estimate date (YYYY-MM-DD)"),
      reference: z.string().optional().describe("Estimate reference"),
      notes: z.string().optional().describe("Additional text shown on the estimate"),
    },
    async ({ estimate_id, ...rest }) => {
      logToolCall("freeagent_update_estimate", { estimate_id, ...rest });
      try {
        const estimate = definedOnly(rest);
        const data = await client.putJson(`/estimates/${estimate_id}`, { estimate });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Delete estimate
  server.tool(
    "freeagent_delete_estimate",
    "Delete an estimate from FreeAgent",
    {
      estimate_id: safeId.describe("The estimate ID"),
    },
    async ({ estimate_id }) => {
      logToolCall("freeagent_delete_estimate", { estimate_id });
      try {
        const data = await client.deleteReq(`/estimates/${estimate_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Mark estimate as sent
  server.tool(
    "freeagent_mark_estimate_as_sent",
    "Mark an estimate as sent in FreeAgent",
    {
      estimate_id: safeId.describe("The estimate ID"),
    },
    async ({ estimate_id }) => {
      logToolCall("freeagent_mark_estimate_as_sent", { estimate_id });
      try {
        const data = await client.putJson(
          `/estimates/${estimate_id}/transitions/mark_as_sent`,
          {}
        );
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Mark estimate as approved
  server.tool(
    "freeagent_mark_estimate_as_approved",
    "Mark an estimate as approved in FreeAgent",
    {
      estimate_id: safeId.describe("The estimate ID"),
    },
    async ({ estimate_id }) => {
      logToolCall("freeagent_mark_estimate_as_approved", { estimate_id });
      try {
        const data = await client.putJson(
          `/estimates/${estimate_id}/transitions/mark_as_approved`,
          {}
        );
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Estimate items have their own endpoints: unlike invoices, an estimate's items
  // can't be changed through the estimate itself.
  server.tool(
    "freeagent_create_estimate_item",
    "Add a line item to an existing estimate",
    {
      estimate_id: safeId.describe("The ID of the estimate to add the item to"),
      ...items.estimateItem.shape,
    },
    async ({ estimate_id, ...item }) => {
      logToolCall("freeagent_create_estimate_item", { estimate_id, ...item });
      try {
        const data = await client.postJson("/estimate_items", {
          estimate: client.resourceUrl(`/estimates/${estimate_id}`),
          estimate_item: definedOnly(item),
        });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.tool(
    "freeagent_update_estimate_item",
    "Change a line item on an estimate. Takes the item ID from its URL, e.g. https://api.freeagent.com/v2/estimate_items/123.",
    {
      estimate_item_id: safeId.describe("The ID of the estimate item"),
      ...items.estimateItem.partial().shape,
    },
    async ({ estimate_item_id, ...item }) => {
      logToolCall("freeagent_update_estimate_item", { estimate_item_id, ...item });
      try {
        const data = await client.putJson(`/estimate_items/${estimate_item_id}`, {
          estimate_item: definedOnly(item),
        });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.tool(
    "freeagent_delete_estimate_item",
    "Delete a line item from an estimate. Takes the item ID from its URL, e.g. https://api.freeagent.com/v2/estimate_items/123.",
    {
      estimate_item_id: safeId.describe("The ID of the estimate item"),
    },
    async ({ estimate_item_id }) => {
      logToolCall("freeagent_delete_estimate_item", { estimate_item_id });
      try {
        const data = await client.deleteReq(`/estimate_items/${estimate_item_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
