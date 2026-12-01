import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { resourceRefs } from "./refs.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly, BANK_API_VERSION, isoDate, isoTimestamp, decimal } from "../utils.js";

export function registerBankingTools(server: McpServer, client: FreeAgentClient): void {
  const refs = resourceRefs(client);
  // ── Bank Accounts ──────────────────────────────────────────────────

  server.registerTool(
    "freeagent_list_bank_accounts",
    {
      title: "List Bank Accounts",
      description: "List bank accounts from FreeAgent with optional view filter",
      inputSchema: {
        view: z
          .enum(["standard_bank_accounts", "credit_card_accounts", "paypal_accounts"])
          .optional()
          .describe("Filter bank accounts by type"),
        ...paginationParams,
      },
    },
    async (args) => {
      logToolCall("freeagent_list_bank_accounts", args);
      try {
        const params = buildParams(args);
        const data = await client.getList("/bank_accounts", params);
        return listResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_get_bank_account",
    {
      title: "Get Bank Account",
      description: "Get a single bank account from FreeAgent by ID",
      inputSchema: {
        bank_account_id: safeId.describe("The ID of the bank account to retrieve"),
      },
    },
    async ({ bank_account_id }) => {
      logToolCall("freeagent_get_bank_account", { bank_account_id });
      try {
        const data = await client.get(`/bank_accounts/${bank_account_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_create_bank_account",
    {
      title: "Create Bank Account",
      description: "Create a new bank account in FreeAgent",
      inputSchema: {
        type: z
          .enum(["StandardBankAccount", "CreditCardAccount", "EcommerceAccount"])
          .describe("The type of bank account"),
        name: z.string().describe("Name for the bank account"),
        opening_balance: decimal
          .describe('Balance at the company\'s FreeAgent start date, e.g. "0.00"'),
        bank_name: z.string().optional().describe("Name of the bank"),
        currency: z.string().optional().describe("Currency code (e.g. GBP, USD)"),
        is_personal: z.boolean().optional().describe("Whether this is a personal account"),
        is_primary: z.boolean().optional().describe("Whether this is the primary account"),
        account_number: z.string().optional().describe("Bank account number"),
        sort_code: z.string().optional().describe("Bank sort code"),
        iban: z.string().optional().describe("IBAN number"),
        bic: z.string().optional().describe("BIC/SWIFT code"),
      },
    },
    async ({
      type,
      name,
      bank_name,
      currency,
      opening_balance,
      is_personal,
      is_primary,
      account_number,
      sort_code,
      iban,
      bic,
    }) => {
      logToolCall("freeagent_create_bank_account", { type, name, bank_name });
      try {
        const bank_account = definedOnly({
          type,
          name,
          bank_name,
          currency,
          opening_balance,
          is_personal,
          is_primary,
          account_number,
          sort_code,
          iban,
          bic,
        });

        const data = await client.postJson("/bank_accounts", { bank_account });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_update_bank_account",
    {
      title: "Update Bank Account",
      description: "Update an existing bank account in FreeAgent",
      inputSchema: {
        bank_account_id: safeId.describe("The ID of the bank account to update"),
        name: z.string().optional().describe("Name for the bank account"),
        bank_name: z.string().optional().describe("Name of the bank"),
        is_primary: z.boolean().optional().describe("Whether this is the primary account"),
      },
    },
    async ({ bank_account_id, name, bank_name, is_primary }) => {
      logToolCall("freeagent_update_bank_account", { bank_account_id });
      try {
        const bank_account = definedOnly({ name, bank_name, is_primary });

        const data = await client.putJson(`/bank_accounts/${bank_account_id}`, { bank_account });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_delete_bank_account",
    {
      title: "Delete Bank Account",
      description: "Delete a bank account from FreeAgent",
      inputSchema: {
        bank_account_id: safeId.describe("The ID of the bank account to delete"),
      },
    },
    async ({ bank_account_id }) => {
      logToolCall("freeagent_delete_bank_account", { bank_account_id });
      try {
        const data = await client.deleteReq(`/bank_accounts/${bank_account_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // ── Bank Transactions ──────────────────────────────────────────────

  // Same version as the explanation tools, so a transaction's explanations and
  // their attachments come back in the shape those tools expect.
  const transactions = client.withApiVersion(BANK_API_VERSION);

  server.registerTool(
    "freeagent_list_bank_transactions",
    {
      title: "List Bank Transactions",
      description: "List bank transactions from FreeAgent for a specific bank account",
      inputSchema: {
        bank_account: refs.bankAccount.describe("ID or URL of the bank account to list transactions for"),
        from_date: isoDate.optional().describe("Start date for filtering (YYYY-MM-DD)"),
        to_date: isoDate.optional().describe("End date for filtering (YYYY-MM-DD)"),
        updated_since: isoTimestamp
          .optional()
          .describe("Only return transactions updated since this ISO 8601 date"),
        view: z
          .enum(["all", "unexplained", "explained", "manual", "imported", "marked_for_review"])
          .optional()
          .describe("Filter transactions by view"),
        ...paginationParams,
      },
    },
    async (args) => {
      logToolCall("freeagent_list_bank_transactions", args);
      try {
        const params = buildParams(args);
        const data = await transactions.getList("/bank_transactions", params);
        return listResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  server.registerTool(
    "freeagent_get_bank_transaction",
    {
      title: "Get Bank Transaction",
      description: "Get a single bank transaction from FreeAgent by ID",
      inputSchema: {
        bank_transaction_id: safeId.describe("The ID of the bank transaction to retrieve"),
      },
    },
    async ({ bank_transaction_id }) => {
      logToolCall("freeagent_get_bank_transaction", { bank_transaction_id });
      try {
        const data = await transactions.get(`/bank_transactions/${bank_transaction_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
