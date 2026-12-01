// What each tool sends to FreeAgent, checked against the API docs
// (https://dev.freeagent.com/docs). Tools are called through their input schema,
// as the MCP SDK calls them, so a field the schema rejects or renames shows up here.
import { describe, it, expect } from "vitest";
import { toolHarness, sent, silenceToolLogs } from "./test-helpers.js";
import { registerInvoiceTools } from "./invoices.js";
import { registerCreditNoteTools } from "./credit-notes.js";
import { registerBillTools } from "./bills.js";
import { registerEstimateTools } from "./estimates.js";
import { registerBankingTools } from "./banking.js";
import { registerProjectTools } from "./projects.js";
import { registerTaskTools } from "./tasks.js";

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

describe("estimates", () => {
  it("send notes, FreeAgent's field for the estimate's additional text", async () => {
    const h = toolHarness(registerEstimateTools);
    await h.call("freeagent_create_estimate", {
      contact: "https://api.freeagent.com/v2/contacts/1",
      estimate_type: "Quote",
      dated_on: "2026-12-01",
      currency: "GBP",
      notes: "Valid for 30 days",
    });
    expect(sent(h.client.postJson)[1].estimate).toMatchObject({ notes: "Valid for 30 days" });

    await h.call("freeagent_update_estimate", { estimate_id: "7", notes: "Revised" });
    expect(sent(h.client.putJson)).toEqual(["/estimates/7", { estimate: { notes: "Revised" } }]);
  });

  it("have no comments or payment terms fields", () => {
    const h = toolHarness(registerEstimateTools);
    for (const tool of ["freeagent_create_estimate", "freeagent_update_estimate"]) {
      expect(Object.keys(h.schema(tool).shape)).not.toContain("comments");
      expect(Object.keys(h.schema(tool).shape)).not.toContain("payment_terms_in_days");
    }
  });
});

describe("bank accounts", () => {
  it("require name and opening balance, not the bank's name", async () => {
    const h = toolHarness(registerBankingTools);
    const tool = "freeagent_create_bank_account";
    expect(h.accepts(tool, { type: "StandardBankAccount", name: "Current" })).toBe(false);
    await h.call(tool, { type: "StandardBankAccount", name: "Current", opening_balance: "0.00" });
    expect(sent(h.client.postJson)).toEqual([
      "/bank_accounts",
      { bank_account: { type: "StandardBankAccount", name: "Current", opening_balance: "0.00" } },
    ]);
  });
});

describe("projects and tasks", () => {
  const h = toolHarness(registerProjectTools, registerTaskTools);

  it("bill by the hour or the day only", () => {
    for (const tool of ["freeagent_update_project", "freeagent_update_task"]) {
      expect(h.accepts(tool, { [tool.includes("project") ? "project_id" : "task_id"]: "1", billing_period: "day" })).toBe(true);
      expect(h.accepts(tool, { [tool.includes("project") ? "project_id" : "task_id"]: "1", billing_period: "week" })).toBe(false);
    }
  });

  it("create a project without a budget", () => {
    expect(
      h.accepts("freeagent_create_project", {
        contact: "https://api.freeagent.com/v2/contacts/1",
        name: "Website",
        status: "Active",
        budget_units: "Hours",
        currency: "GBP",
      })
    ).toBe(true);
  });
});

describe("invoices", () => {
  const contact = "https://api.freeagent.com/v2/contacts/1";
  const base = { contact, dated_on: "2026-12-01", payment_terms_in_days: 30 };

  it("send payment_methods as an object of flags", async () => {
    const h = toolHarness(registerInvoiceTools);
    await h.call("freeagent_create_invoice", { ...base, payment_methods: { stripe: true, paypal: false } });
    expect(sent(h.client.postJson)[1].invoice.payment_methods).toEqual({ stripe: true, paypal: false });
    expect(h.accepts("freeagent_create_invoice", { ...base, payment_methods: "stripe" })).toBe(false);
    expect(h.accepts("freeagent_create_invoice", { ...base, payment_methods: { bitcoin: true } })).toBe(false);
  });
});
