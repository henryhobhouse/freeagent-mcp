import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { resourceRefs, type ResourceRefs } from "./refs.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly, BANK_API_VERSION, isoDate, isoTimestamp, decimal } from "../utils.js";
import { readAttachments, mb, MAX_ATTACHMENT_BYTES } from "../attachment.js";

/** FreeAgent accepts at most 10 files per attachments request. */
const MAX_FILES_PER_REQUEST = 10;

// Fields shared by create and update. Values are strings, as elsewhere in this server,
// so decimals reach FreeAgent exactly as given.
const explanationFields = (refs: ResourceRefs) => ({
  dated_on: isoDate.describe("Date of the explanation (YYYY-MM-DD)"),
  gross_value: decimal
    .describe("Gross amount in the bank account's currency; negative for money out, e.g. \"-120.00\""),
  description: z.string().optional().describe("Description (not needed for transfers or invoice receipts)"),
  category: refs.category
    .optional()
    .describe("Category ID (nominal code) or URL. Not needed when paying a bill or invoice, or for a transfer"),
  sales_tax_status: z
    .enum(["TAXABLE", "EXEMPT", "OUT_OF_SCOPE"])
    .optional()
    .describe("Whether the item is taxable, exempt or out of scope for VAT"),
  sales_tax_rate: decimal.optional().describe("VAT rate, e.g. \"20.0\""),
  sales_tax_value: decimal.optional().describe("VAT amount, if not derived from the rate"),
  ec_status: z
    .enum(["UK/Non-EC", "EC Goods", "EC Services", "Reverse Charge", "EC VAT MOSS"])
    .optional()
    .describe("EC VAT status"),
  paid_bill: refs.bill.optional().describe("Bill ID or URL, to explain the transaction as a bill payment or refund"),
  paid_invoice: refs.invoice
    .optional()
    .describe("Invoice ID or URL, to explain the transaction as an invoice receipt or credit note refund"),
  paid_user: refs.user.optional().describe("User ID or URL, for money paid to or received from a user"),
  transfer_bank_account: refs.bankAccount
    .optional()
    .describe("Bank account ID or URL, to explain the transaction as a transfer to or from that account"),
  foreign_currency_value: decimal
    .optional()
    .describe("Equivalent of gross_value in the bill's or invoice's currency, when it is foreign"),
  project: refs.project.optional().describe("Project ID or URL, to rebill the cost to a project"),
  rebill_type: z.enum(["cost", "markup", "price"]).optional().describe("How to rebill to the project"),
  rebill_factor: decimal.optional().describe("Markup or price factor; required for markup and price"),
  receipt_reference: z.string().optional(),
  cheque_number: z.string().optional(),
  marked_for_review: z
    .boolean()
    .optional()
    .describe("True while the explanation awaits approval; set false to approve a guessed one"),
});

export function registerExplanationTools(server: McpServer, unversioned: FreeAgentClient): void {
  const client = unversioned.withApiVersion(BANK_API_VERSION);
  const refs = resourceRefs(client);
  const fields = explanationFields(refs);

  server.registerTool(
    "freeagent_list_bank_transaction_explanations",
    {
      title: "List Bank Transaction Explanations",
      description: "List bank transaction explanations for a bank account. To find transactions that still need explaining, use freeagent_list_bank_transactions with view \"unexplained\".",
      inputSchema: {
        bank_account: refs.bankAccount,
        from_date: isoDate.optional().describe("Start date for filtering (YYYY-MM-DD)"),
        to_date: isoDate.optional().describe("End date for filtering (YYYY-MM-DD)"),
        updated_since: isoTimestamp
          .optional()
          .describe("Only return explanations updated since this ISO 8601 date"),
        ...paginationParams,
      },
    },
    async (args) => {
      logToolCall("freeagent_list_bank_transaction_explanations", args);
      try {
        const data = await client.getList("/bank_transaction_explanations", buildParams(args));
        return listResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_get_bank_transaction_explanation",
    {
      title: "Get Bank Transaction Explanation",
      description: "Get a single bank transaction explanation from FreeAgent by ID",
      inputSchema: {
        explanation_id: safeId.describe("The ID of the explanation to retrieve"),
      },
    },
    async ({ explanation_id }) => {
      logToolCall("freeagent_get_bank_transaction_explanation", { explanation_id });
      try {
        const data = await client.get(`/bank_transaction_explanations/${explanation_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_create_bank_transaction_explanation",
    {
      title: "Create Bank Transaction Explanation",
      description: "Explain a bank transaction in FreeAgent: categorise it, or match it to a bill, invoice, user or transfer. " +
        "Set bank_transaction to explain an existing transaction, or bank_account to create the transaction along with its explanation. " +
        "Attach receipts afterwards with freeagent_add_bank_transaction_explanation_attachments.",
      inputSchema: {
        bank_transaction: refs.bankTransaction
          .optional()
          .describe("ID or URL of the bank transaction to explain. Give this or bank_account"),
        bank_account: refs.bankAccount
          .optional()
          .describe("ID or URL of a bank account, to create a new transaction with this explanation. Give this or bank_transaction"),
        ...fields,
      },
    },
    async (args) => {
      logToolCall("freeagent_create_bank_transaction_explanation", {
        bank_transaction: args.bank_transaction,
        bank_account: args.bank_account,
        dated_on: args.dated_on,
        gross_value: args.gross_value,
      });
      try {
        if (!args.bank_transaction === !args.bank_account) {
          throw new Error("Give exactly one of bank_transaction or bank_account");
        }
        const data = await client.postJson("/bank_transaction_explanations", {
          bank_transaction_explanation: definedOnly(args),
        });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_update_bank_transaction_explanation",
    {
      title: "Update Bank Transaction Explanation",
      description: "Update a bank transaction explanation, e.g. to correct or approve one FreeAgent guessed",
      inputSchema: {
        explanation_id: safeId.describe("The ID of the explanation to update"),
        ...fields,
        dated_on: fields.dated_on.optional(),
        gross_value: fields.gross_value.optional(),
      },
    },
    async ({ explanation_id, ...rest }) => {
      logToolCall("freeagent_update_bank_transaction_explanation", { explanation_id });
      try {
        const data = await client.putJson(`/bank_transaction_explanations/${explanation_id}`, {
          bank_transaction_explanation: definedOnly(rest),
        });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_delete_bank_transaction_explanation",
    {
      title: "Delete Bank Transaction Explanation",
      description: "Delete a bank transaction explanation, leaving the transaction unexplained",
      inputSchema: {
        explanation_id: safeId.describe("The ID of the explanation to delete"),
      },
    },
    async ({ explanation_id }) => {
      logToolCall("freeagent_delete_bank_transaction_explanation", { explanation_id });
      try {
        const data = await client.deleteReq(`/bank_transaction_explanations/${explanation_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // ── Attachments ────────────────────────────────────────────────────

  server.registerTool(
    "freeagent_list_bank_transaction_explanation_attachments",
    {
      title: "List Bank Transaction Explanation Attachments",
      description: "List the files attached to a bank transaction explanation. Save one locally with freeagent_download_attachment.",
      inputSchema: {
        explanation_id: safeId.describe("The ID of the explanation"),
      },
    },
    async ({ explanation_id }) => {
      logToolCall("freeagent_list_bank_transaction_explanation_attachments", { explanation_id });
      try {
        const data = await client.get(`/bank_transaction_explanations/${explanation_id}/attachments`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_add_bank_transaction_explanation_attachments",
    {
      title: "Add Bank Transaction Explanation Attachments",
      description: `Attach local receipt or invoice files to a bank transaction explanation (up to ${MAX_FILES_PER_REQUEST} per call, 50 per explanation). ` +
        "Files are read from FREEAGENT_ATTACHMENTS_DIR only.",
      inputSchema: {
        explanation_id: safeId.describe("The ID of the explanation"),
        attachment_paths: z
          .array(z.string().min(1).max(1024))
          .min(1)
          .max(MAX_FILES_PER_REQUEST)
          .describe(`Paths to local files to attach (PDF, PNG, JPEG or GIF, max ${mb(MAX_ATTACHMENT_BYTES)} each)`),
        description: z.string().optional().describe("Description applied to each attached file"),
      },
    },
    async ({ explanation_id, attachment_paths, description }) => {
      logToolCall("freeagent_add_bank_transaction_explanation_attachments", { explanation_id, attachment_paths });
      try {
        const attachments = (await readAttachments(attachment_paths)).map((a) =>
          definedOnly({ ...a, description })
        );
        const data = await client.postJson(`/bank_transaction_explanations/${explanation_id}/attachments`, {
          attachments,
        });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_remove_bank_transaction_explanation_attachment",
    {
      title: "Remove Bank Transaction Explanation Attachment",
      description: "Remove one file from a bank transaction explanation. Takes the attachment ID from its URL, e.g. https://api.freeagent.com/v2/attachments/123.",
      inputSchema: {
        explanation_id: safeId.describe("The ID of the explanation"),
        attachment_id: safeId.describe("The ID of the attachment to remove"),
      },
    },
    async ({ explanation_id, attachment_id }) => {
      logToolCall("freeagent_remove_bank_transaction_explanation_attachment", { explanation_id, attachment_id });
      try {
        const url = client.resourceUrl(`/attachments/${attachment_id}`);
        const data = await client.putJson(`/bank_transaction_explanations/${explanation_id}/attachments`, {
          attachments: [{ url, _destroy: "true" }],
        });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
