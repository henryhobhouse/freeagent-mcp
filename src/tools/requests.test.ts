// What each tool sends to FreeAgent, checked against the API docs
// (https://dev.freeagent.com/docs). Tools are called through their input schema,
// as the MCP SDK calls them, so a field the schema rejects or renames shows up here.
import { describe, it, expect } from "vitest";
import { toolHarness, silenceToolLogs } from "./test-helpers.js";
import { registerInvoiceTools } from "./invoices.js";
import { registerCreditNoteTools } from "./credit-notes.js";
import { registerBillTools } from "./bills.js";
import { registerEstimateTools } from "./estimates.js";

silenceToolLogs();

describe("list view filters", () => {
  const h = toolHarness(
    registerInvoiceTools,
    registerCreditNoteTools,
    registerBillTools,
    registerEstimateTools
  );

  it("invoices take the documented views, including last_N_months", () => {
    for (const view of ["scheduled_to_email", "thank_you_emails", "reminder_emails", "paid", "open_or_overdue", "last_3_months", "last_12_months"]) {
      expect(h.accepts("freeagent_list_invoices", { view }), view).toBe(true);
    }
    for (const view of ["scheduled", "thank_you", "reminder", "last_0_months", "last_N_months"]) {
      expect(h.accepts("freeagent_list_invoices", { view }), view).toBe(false);
    }
  });

  it("credit notes take open_or_overdue and last_N_months", () => {
    expect(h.accepts("freeagent_list_credit_notes", { view: "open_or_overdue" })).toBe(true);
    expect(h.accepts("freeagent_list_credit_notes", { view: "last_6_months" })).toBe(true);
  });

  it("bills take the payment, refund, hire purchase and CIS views", () => {
    for (const view of ["open_or_overdue_payments", "open_or_overdue_refunds", "hire_purchase", "cis"]) {
      expect(h.accepts("freeagent_list_bills", { view }), view).toBe(true);
    }
  });

  it("estimates take only the documented views", () => {
    expect(h.accepts("freeagent_list_estimates", { view: "non_draft" })).toBe(true);
    expect(h.accepts("freeagent_list_estimates", { view: "open" })).toBe(false);
  });

  it("passes the view through as a query parameter", async () => {
    await h.call("freeagent_list_invoices", { view: "last_3_months" });
    expect(h.client.getList).toHaveBeenCalledWith("/invoices", { view: "last_3_months" });
  });
});
