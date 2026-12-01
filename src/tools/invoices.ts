import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { lineItemSchemas } from "./line-items.js";
import { resourceRefs } from "./refs.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly, viewWithLastMonths, isoDate, isoTimestamp, sortBy, decimal } from "../utils.js";

export function registerInvoiceTools(server: McpServer, client: FreeAgentClient): void {
  const refs = resourceRefs(client);
  const items = lineItemSchemas(refs);
  // List invoices
  server.registerTool(
    "freeagent_list_invoices",
    {
      title: "List Invoices",
      description: "List invoices from FreeAgent, optionally filtered by view, sort order, contact, project, or updated date",
      inputSchema: {
        view: viewWithLastMonths([
          "all",
          "recent_open_or_overdue",
          "open",
          "overdue",
          "open_or_overdue",
          "draft",
          "paid",
          "scheduled_to_email",
          "thank_you_emails",
          "reminder_emails",
        ])
          .optional()
          .describe('Filter invoices by status view, or "last_N_months" such as "last_3_months"'),
        sort: sortBy(["created_at", "updated_at"])
          .optional()
          .describe('Sort order; prefix with "-" for descending, e.g. "-updated_at"'),
        contact: refs.contact.optional().describe("Filter by contact ID or URL"),
        project: refs.project.optional().describe("Filter by project ID or URL"),
        updated_since: isoTimestamp.optional().describe("Filter invoices updated since this date (ISO 8601)"),
        nested_invoice_items: z.boolean().optional().describe("Whether to include nested invoice items in the response"),
        ...paginationParams,
      },
    },
    async (args) => {
      logToolCall("freeagent_list_invoices", args);
      try {
        const params = buildParams(args);
        const data = await client.getList("/invoices", params);
        return listResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Get invoice
  server.registerTool(
    "freeagent_get_invoice",
    {
      title: "Get Invoice",
      description: "Get a single invoice from FreeAgent by ID",
      inputSchema: {
        invoice_id: safeId.describe("The invoice ID"),
      },
    },
    async ({ invoice_id }) => {
      logToolCall("freeagent_get_invoice", { invoice_id });
      try {
        const data = await client.get(`/invoices/${invoice_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Create invoice
  server.registerTool(
    "freeagent_create_invoice",
    {
      title: "Create Invoice",
      description: "Create a new invoice in FreeAgent",
      inputSchema: {
        contact: refs.contact,
        dated_on: isoDate.describe("Invoice date (YYYY-MM-DD)"),
        payment_terms_in_days: z.number().int().min(0).describe("Payment terms in days (e.g. 30)"),
        reference: z.string().optional().describe("Invoice reference"),
        currency: z.string().optional().describe("Currency code (e.g. GBP, USD)"),
        exchange_rate: decimal.optional().describe("Exchange rate"),
        payment_methods: z
          .strictObject({
            paypal: z.boolean().optional(),
            gocardless_preauth: z.boolean().optional(),
            gocardless_instant_bank_pay: z.boolean().optional(),
            stripe: z.boolean().optional(),
            tyl: z.boolean().optional(),
          })
          .optional()
          .describe("Online payment methods to offer on the invoice, e.g. {\"stripe\": true}"),
        comments: z.string().optional().describe("Comments to appear on the invoice"),
        ec_status: z
          .enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge", "EC VAT MOSS"])
          .optional()
          .describe("VAT status for reporting; EC Goods and EC Services no longer apply to GB companies from 2021"),
        invoice_items: z.array(items.invoiceItem).optional().describe("The invoice's line items"),
      },
    },
    async (args) => {
      logToolCall("freeagent_create_invoice", args);
      try {
        const invoice = definedOnly(args);
        const data = await client.postJson("/invoices", { invoice });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Update invoice
  server.registerTool(
    "freeagent_update_invoice",
    {
      title: "Update Invoice",
      description: "Update an existing invoice in FreeAgent",
      inputSchema: {
        invoice_id: safeId.describe("The invoice ID"),
        dated_on: isoDate.optional().describe("Invoice date (YYYY-MM-DD)"),
        payment_terms_in_days: z.number().int().min(0).optional().describe("Payment terms in days"),
        reference: z.string().optional().describe("Invoice reference"),
        currency: z.string().optional().describe("Currency code"),
        comments: z.string().optional().describe("Comments to appear on the invoice"),
        invoice_items: z
          .array(items.invoiceItemChange)
          .optional()
          .describe("Items to add (no id), change (id and the fields to change) or delete (id and _destroy: 1)"),
      },
    },
    async ({ invoice_id, ...rest }) => {
      logToolCall("freeagent_update_invoice", { invoice_id, ...rest });
      try {
        const invoice = definedOnly(rest);
        const data = await client.putJson(`/invoices/${invoice_id}`, { invoice });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Delete invoice
  server.registerTool(
    "freeagent_delete_invoice",
    {
      title: "Delete Invoice",
      description: "Delete an invoice from FreeAgent",
      inputSchema: {
        invoice_id: safeId.describe("The invoice ID"),
      },
    },
    async ({ invoice_id }) => {
      logToolCall("freeagent_delete_invoice", { invoice_id });
      try {
        const data = await client.deleteReq(`/invoices/${invoice_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Mark invoice as sent
  server.registerTool(
    "freeagent_mark_invoice_as_sent",
    {
      title: "Mark Invoice as Sent",
      description: "Mark an invoice as sent in FreeAgent",
      inputSchema: {
        invoice_id: safeId.describe("The invoice ID"),
      },
    },
    async ({ invoice_id }) => {
      logToolCall("freeagent_mark_invoice_as_sent", { invoice_id });
      try {
        const data = await client.putJson(`/invoices/${invoice_id}/transitions/mark_as_sent`, {});
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Mark invoice as draft
  server.registerTool(
    "freeagent_mark_invoice_as_draft",
    {
      title: "Mark Invoice as Draft",
      description: "Mark an invoice as draft in FreeAgent",
      inputSchema: {
        invoice_id: safeId.describe("The invoice ID"),
      },
    },
    async ({ invoice_id }) => {
      logToolCall("freeagent_mark_invoice_as_draft", { invoice_id });
      try {
        const data = await client.putJson(`/invoices/${invoice_id}/transitions/mark_as_draft`, {});
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Mark invoice as cancelled
  server.registerTool(
    "freeagent_mark_invoice_as_cancelled",
    {
      title: "Mark Invoice as Cancelled",
      description: "Cancel an invoice in FreeAgent",
      inputSchema: {
        invoice_id: safeId.describe("The invoice ID"),
      },
    },
    async ({ invoice_id }) => {
      logToolCall("freeagent_mark_invoice_as_cancelled", { invoice_id });
      try {
        const data = await client.putJson(`/invoices/${invoice_id}/transitions/mark_as_cancelled`, {});
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Send invoice email
  server.registerTool(
    "freeagent_send_invoice_email",
    {
      title: "Send Invoice Email",
      description: "Send an invoice by email from FreeAgent: either with the company's invoice email template (use_template), or with to, subject and body given here",
      inputSchema: {
        invoice_id: safeId.describe("The invoice ID"),
        use_template: z
          .boolean()
          .optional()
          .describe("Send using the invoice email template set up in FreeAgent; no other fields needed"),
        to: z.string().optional().describe("Recipient email address; required unless use_template is true"),
        from_email: z
          .string()
          .optional()
          .describe("Sender address, which must belong to a FreeAgent user, e.g. \"Jo Bloggs <jo@example.com>\""),
        subject: z.string().optional().describe("Email subject line"),
        body: z.string().optional().describe("Email body text"),
        email_to_sender: z.boolean().optional().describe("Also send a copy to the sender (FreeAgent's default is true)"),
      },
    },
    async ({ invoice_id, use_template, to, from_email, subject, body, email_to_sender }) => {
      logToolCall("freeagent_send_invoice_email", { invoice_id, use_template, to, from_email, subject });
      try {
        if (!use_template && !to) {
          throw new Error("Give the recipient in to, or set use_template to send with the email template");
        }
        const emailBody = definedOnly({ use_template, to, from: from_email, subject, body, email_to_sender });
        const data = await client.postJson(`/invoices/${invoice_id}/send_email`, { invoice: { email: emailBody } });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
