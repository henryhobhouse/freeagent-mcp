import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { FreeAgentClient } from "./client.js";
import { registerCompanyTools } from "./tools/company.js";
import { registerUserTools } from "./tools/users.js";
import { registerContactTools } from "./tools/contacts.js";
import { registerProjectTools } from "./tools/projects.js";
import { registerTaskTools } from "./tools/tasks.js";
import { registerTimeslipTools } from "./tools/timeslips.js";
import { registerInvoiceTools } from "./tools/invoices.js";
import { registerEstimateTools } from "./tools/estimates.js";
import { registerBillTools } from "./tools/bills.js";
import { registerCreditNoteTools } from "./tools/credit-notes.js";
import { registerExpenseTools } from "./tools/expenses.js";
import { registerBankingTools } from "./tools/banking.js";
import { registerExplanationTools } from "./tools/explanations.js";
import { registerCategoryTools } from "./tools/categories.js";
import { registerAccountingTools } from "./tools/accounting.js";
import { registerAttachmentTools } from "./tools/attachments.js";

type Register = (server: McpServer, client: FreeAgentClient) => void;

/**
 * The groups FREEAGENT_TOOLSETS chooses between; every tool file belongs to exactly
 * one. Every tool's definition is sent to the model in each conversation, so loading
 * only the groups a job needs leaves more room for the work.
 */
export const TOOLSETS: Readonly<Record<string, readonly Register[]>> = {
  company: [registerCompanyTools],
  users: [registerUserTools],
  contacts: [registerContactTools],
  projects: [registerProjectTools],
  tasks: [registerTaskTools],
  timeslips: [registerTimeslipTools],
  invoices: [registerInvoiceTools],
  estimates: [registerEstimateTools],
  bills: [registerBillTools],
  credit_notes: [registerCreditNoteTools],
  expenses: [registerExpenseTools],
  // Explaining transactions is most of what banking is for, so they travel together.
  banking: [registerBankingTools, registerExplanationTools],
  categories: [registerCategoryTools],
  accounting: [registerAccountingTools],
  attachments: [registerAttachmentTools],
};

/**
 * The toolset names a FREEAGENT_TOOLSETS value selects: a comma-separated list, or
 * empty / "all" for every toolset. An unknown name throws rather than being skipped,
 * so a typo can't quietly start the server without the tools someone expected.
 */
export function parseToolsets(value: string | undefined): string[] {
  const names = (value ?? "")
    .split(",")
    .map((n) => n.trim().toLowerCase().replace(/-/g, "_"))
    .filter(Boolean);
  if (names.length === 0 || names.includes("all")) return Object.keys(TOOLSETS);

  const unknown = names.filter((n) => !(n in TOOLSETS));
  if (unknown.length) {
    throw new Error(
      `Unknown FREEAGENT_TOOLSETS ${unknown.map((n) => JSON.stringify(n)).join(", ")}. ` +
        `Choose from: ${Object.keys(TOOLSETS).join(", ")}, or all`
    );
  }
  return Object.keys(TOOLSETS).filter((n) => names.includes(n));
}

/** Registers the tools of each named toolset. */
export function registerToolsets(server: McpServer, client: FreeAgentClient, names: string[]): void {
  for (const name of names) for (const register of TOOLSETS[name]) register(server, client);
}
