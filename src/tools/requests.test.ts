// What each tool sends to FreeAgent, checked against the API docs
// (https://dev.freeagent.com/docs). Tools are called through their input schema,
// as the MCP SDK calls them, so a field the schema rejects or renames shows up here.
import { describe, it, expect, vi } from "vitest";
import { toolHarness, sent, silenceToolLogs, createMockClient } from "./test-helpers.js";
import { registerInvoiceTools } from "./invoices.js";
import { registerCreditNoteTools } from "./credit-notes.js";
import { registerBillTools } from "./bills.js";
import { registerEstimateTools } from "./estimates.js";
import { registerBankingTools } from "./banking.js";
import { registerProjectTools } from "./projects.js";
import { registerContactTools } from "./contacts.js";
import { registerUserTools } from "./users.js";
import { registerTaskTools } from "./tasks.js";
import { registerTimeslipTools } from "./timeslips.js";
import { registerExplanationTools } from "./explanations.js";
import { registerExpenseTools } from "./expenses.js";
import { registerAccountingTools } from "./accounting.js";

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

describe("fields FreeAgent requires", () => {
  const h = toolHarness(registerExplanationTools, registerExpenseTools, registerCreditNoteTools);

  it("explanations need a gross value when created, not when updated", () => {
    const explanation = { bank_transaction: "https://api.freeagent.com/v2/bank_transactions/1", dated_on: "2026-12-01" };
    expect(h.accepts("freeagent_create_bank_transaction_explanation", explanation)).toBe(false);
    expect(h.accepts("freeagent_create_bank_transaction_explanation", { ...explanation, gross_value: "-12.00" })).toBe(true);
    expect(h.accepts("freeagent_update_bank_transaction_explanation", { explanation_id: "1", marked_for_review: false })).toBe(true);
  });

  it("expenses need a description", () => {
    const expense = {
      user: "https://api.freeagent.com/v2/users/1",
      category: "https://api.freeagent.com/v2/categories/285",
      dated_on: "2026-12-01",
      gross_value: "-12.00",
    };
    expect(h.accepts("freeagent_create_expense", expense)).toBe(false);
    expect(h.accepts("freeagent_create_expense", { ...expense, description: "Train" })).toBe(true);
  });

  it("credit notes need payment terms", async () => {
    const note = { contact: "https://api.freeagent.com/v2/contacts/1", dated_on: "2026-12-01" };
    expect(h.accepts("freeagent_create_credit_note", note)).toBe(false);
    await h.call("freeagent_create_credit_note", { ...note, payment_terms_in_days: 0 });
    expect(sent(h.client.postJson)).toEqual(["/credit_notes", { credit_note: { ...note, payment_terms_in_days: 0 } }]);
  });
});

describe("credit note transitions", () => {
  it.each([
    ["freeagent_mark_credit_note_as_sent", "mark_as_sent"],
    ["freeagent_mark_credit_note_as_draft", "mark_as_draft"],
  ])("%s puts to the %s transition", async (tool, transition) => {
    const h = toolHarness(registerCreditNoteTools);
    await h.call(tool, { credit_note_id: "42" });
    expect(sent(h.client.putJson)).toEqual([`/credit_notes/42/transitions/${transition}`, {}]);
  });
});

describe("line items", () => {
  const contact = "https://api.freeagent.com/v2/contacts/1";
  const category = "https://api.freeagent.com/v2/categories/285";
  const h = toolHarness(registerInvoiceTools, registerCreditNoteTools, registerEstimateTools, registerBillTools);

  it("are sent as arrays, not JSON strings", async () => {
    const items = [{ item_type: "Hours", quantity: "7.5", price: "60.00", description: "Consulting" }];
    await h.call("freeagent_create_invoice", { contact, dated_on: "2026-12-01", payment_terms_in_days: 30, invoice_items: items });
    expect(sent(h.client.postJson)[1].invoice.invoice_items).toEqual(items);

    await h.call("freeagent_create_credit_note", { contact, dated_on: "2026-12-01", payment_terms_in_days: 0, credit_note_items: items });
    expect(sent(h.client.postJson)[1].credit_note.credit_note_items).toEqual(items);

    await h.call("freeagent_create_estimate", { contact, estimate_type: "Quote", dated_on: "2026-12-01", currency: "GBP", estimate_items: items });
    expect(sent(h.client.postJson)[1].estimate.estimate_items).toEqual(items);

    const billItems = [{ category, description: "Hosting", total_value: "120.00", sales_tax_rate: "20.0" }];
    await h.call("freeagent_create_bill", { contact, reference: "INV-9", dated_on: "2026-12-01", due_on: "2026-12-31", bill_items: billItems });
    expect(sent(h.client.postJson)[1].bill.bill_items).toEqual(billItems);
  });

  it("reject a JSON string, as the schema says", () => {
    const items = JSON.stringify([{ description: "Consulting", price: "60" }]);
    expect(h.accepts("freeagent_create_invoice", { contact, dated_on: "2026-12-01", payment_terms_in_days: 30, invoice_items: items })).toBe(false);
  });

  it("take only each resource's documented item types", () => {
    const invoice = { contact, dated_on: "2026-12-01", payment_terms_in_days: 30 };
    const line = (item_type: string) => [{ item_type, description: "x", price: "1" }];
    expect(h.accepts("freeagent_create_invoice", { ...invoice, invoice_items: line("Services") })).toBe(true);
    expect(h.accepts("freeagent_create_invoice", { ...invoice, invoice_items: line("Rebilling") })).toBe(false);
    expect(h.accepts("freeagent_create_credit_note", { ...invoice, credit_note_items: line("Stock") })).toBe(false);
    const estimate = { contact, estimate_type: "Quote", dated_on: "2026-12-01", currency: "GBP" };
    expect(h.accepts("freeagent_create_estimate", { ...estimate, estimate_items: line("-no unit-") })).toBe(true);
    expect(h.accepts("freeagent_create_estimate", { ...estimate, estimate_items: line("VAT") })).toBe(false);
  });

  it("take amounts as plain decimal strings", () => {
    const invoice = { contact, dated_on: "2026-12-01", payment_terms_in_days: 30 };
    expect(h.accepts("freeagent_create_invoice", { ...invoice, invoice_items: [{ description: "x", price: "1,200.00" }] })).toBe(false);
    expect(h.accepts("freeagent_create_invoice", { ...invoice, invoice_items: [{ description: "x", price: "-12.5" }] })).toBe(true);
  });

  it("need a bill item total, with or without tax", () => {
    const bill = { contact, reference: "INV-9", dated_on: "2026-12-01", due_on: "2026-12-31" };
    expect(h.accepts("freeagent_create_bill", { ...bill, bill_items: [{ category }] })).toBe(false);
    expect(h.accepts("freeagent_create_bill", { ...bill, bill_items: [{ category, total_value_ex_tax: "100.00" }] })).toBe(true);
    expect(h.accepts("freeagent_create_bill", { ...bill, bill_items: [] })).toBe(false);
  });
});

describe("changing line items", () => {
  const h = toolHarness(registerInvoiceTools, registerCreditNoteTools, registerBillTools);

  it("invoices and credit notes add, change and delete items by id", async () => {
    const items = [
      { description: "New line", price: "10.00" },
      { id: 11, quantity: "2" },
      { id: 12, _destroy: 1 },
    ];
    await h.call("freeagent_update_invoice", { invoice_id: "5", invoice_items: items });
    expect(sent(h.client.putJson)).toEqual(["/invoices/5", { invoice: { invoice_items: items } }]);

    await h.call("freeagent_update_credit_note", { credit_note_id: "6", credit_note_items: items });
    expect(sent(h.client.putJson)).toEqual(["/credit_notes/6", { credit_note: { credit_note_items: items } }]);
  });

  it("refuse a delete without an id, or a new item without a description", () => {
    expect(h.accepts("freeagent_update_invoice", { invoice_id: "5", invoice_items: [{ _destroy: 1 }] })).toBe(false);
    expect(h.accepts("freeagent_update_invoice", { invoice_id: "5", invoice_items: [{ price: "1" }] })).toBe(false);
  });

  it("bills identify items by url, sending an empty url for a new item", async () => {
    const existing = "https://api.freeagent.com/v2/bill_items/100001";
    await h.call("freeagent_update_bill", {
      bill_id: "9",
      bill_items: [
        { url: existing, total_value: "172.50" },
        { url: "https://api.freeagent.com/v2/bill_items/100002", _destroy: 1 },
        { category: "https://api.freeagent.com/v2/categories/285", total_value: "5.00" },
      ],
    });
    expect(sent(h.client.putJson)).toEqual([
      "/bills/9",
      {
        bill: {
          bill_items: [
            { url: existing, total_value: "172.50" },
            { url: "https://api.freeagent.com/v2/bill_items/100002", _destroy: 1 },
            { url: "", category: "https://api.freeagent.com/v2/categories/285", total_value: "5.00" },
          ],
        },
      },
    ]);
  });

  it("refuse a new bill item without a category and total", () => {
    expect(h.accepts("freeagent_update_bill", { bill_id: "9", bill_items: [{ description: "x" }] })).toBe(false);
  });
});

describe("estimate items", () => {
  const h = toolHarness(registerEstimateTools);
  const item = { item_type: "Days", quantity: "3", price: "500.00", description: "Discovery" };

  it("are added with the estimate's URL alongside the item", async () => {
    await h.call("freeagent_create_estimate_item", { estimate_id: "4", ...item });
    expect(sent(h.client.postJson)).toEqual([
      "/estimate_items",
      { estimate: "https://api.freeagent.com/v2/estimates/4", estimate_item: item },
    ]);
  });

  it("are changed and deleted through their own endpoint", async () => {
    await h.call("freeagent_update_estimate_item", { estimate_item_id: "8", price: "450.00" });
    expect(sent(h.client.putJson)).toEqual(["/estimate_items/8", { estimate_item: { price: "450.00" } }]);
    await h.call("freeagent_delete_estimate_item", { estimate_item_id: "8" });
    expect(sent(h.client.deleteReq)).toEqual(["/estimate_items/8"]);
  });
});

describe("invoice email", () => {
  const h = toolHarness(registerInvoiceTools);

  it("can send with the FreeAgent email template alone", async () => {
    await h.call("freeagent_send_invoice_email", { invoice_id: "3", use_template: true });
    expect(sent(h.client.postJson)).toEqual(["/invoices/3/send_email", { invoice: { email: { use_template: true } } }]);
  });

  it("sends from as the sender and keeps email_to_sender", async () => {
    await h.call("freeagent_send_invoice_email", {
      invoice_id: "3",
      to: "ap@example.com",
      from_email: "jo@example.com",
      subject: "Invoice 003",
      body: "Attached",
      email_to_sender: false,
    });
    expect(sent(h.client.postJson)[1].invoice.email).toEqual({
      to: "ap@example.com",
      from: "jo@example.com",
      subject: "Invoice 003",
      body: "Attached",
      email_to_sender: false,
    });
  });

  it("needs a recipient when not using the template", async () => {
    vi.mocked(h.client.postJson).mockClear();
    const result = await h.call("freeagent_send_invoice_email", { invoice_id: "3", subject: "Hi" });
    expect(result.isError).toBe(true);
    expect(h.client.postJson).not.toHaveBeenCalled();
  });
});

describe("expenses", () => {
  const h = toolHarness(registerExpenseTools);
  const expense = {
    user: "https://api.freeagent.com/v2/users/1",
    category: "https://api.freeagent.com/v2/categories/285",
    dated_on: "2026-12-01",
    description: "Train to client",
    gross_value: "-42.10",
  };

  it("rebill to a project by cost, markup or price", async () => {
    const rebill = { project: "https://api.freeagent.com/v2/projects/2", rebill_type: "markup", rebill_factor: "0.1" };
    await h.call("freeagent_create_expense", { ...expense, ...rebill });
    expect(sent(h.client.postJson)).toEqual(["/expenses", { expense: { ...expense, ...rebill } }]);
    expect(h.accepts("freeagent_create_expense", { ...expense, rebill_type: "at_cost" })).toBe(false);
  });

  it("can change the claimant, currency and rebilling on update", async () => {
    const change = { user: "https://api.freeagent.com/v2/users/2", currency: "EUR", rebill_type: "cost" };
    await h.call("freeagent_update_expense", { expense_id: "3", ...change });
    expect(sent(h.client.putJson)).toEqual(["/expenses/3", { expense: change }]);
  });
});

describe("mileage claims", () => {
  const h = toolHarness(registerExpenseTools);
  const claim = {
    user: "https://api.freeagent.com/v2/users/1",
    category: "Mileage",
    dated_on: "2026-12-01",
    description: "Client visit",
  };

  it("need mileage and a vehicle, not a gross value", async () => {
    const trip = { ...claim, mileage: "42", vehicle_type: "Car", engine_type: "Diesel", engine_size: "1601-2000cc", reclaim_mileage: 1 };
    await h.call("freeagent_create_expense", trip);
    expect(sent(h.client.postJson)).toEqual(["/expenses", { expense: trip }]);

    const result = await h.call("freeagent_create_expense", { ...claim, mileage: "42" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("vehicle_type");
  });

  it("other expenses still need a gross value", async () => {
    const result = await h.call("freeagent_create_expense", { ...claim, category: "https://api.freeagent.com/v2/categories/285" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("gross_value");
  });

  it("reclaim_mileage is 0 or 1", () => {
    expect(h.accepts("freeagent_create_expense", { ...claim, mileage: "1", vehicle_type: "Bicycle", reclaim_mileage: 2 })).toBe(false);
  });

  it("settings come from /expenses/mileage_settings", async () => {
    await h.call("freeagent_get_mileage_settings", {});
    expect(sent(h.client.get)).toEqual(["/expenses/mileage_settings"]);
  });
});

describe("profit and loss", () => {
  it("takes an accounting period such as 2025/26", async () => {
    const h = toolHarness(registerAccountingTools);
    await h.call("freeagent_get_profit_and_loss", { accounting_period: "2025/26" });
    expect(sent(h.client.get)).toEqual(["/accounting/profit_and_loss/summary", { accounting_period: "2025/26" }]);
    expect(h.accepts("freeagent_get_profit_and_loss", { accounting_period: "2025-26" })).toBe(false);
  });
});

describe("bank transactions", () => {
  it("use the pinned bank API version; bank accounts don't need one", async () => {
    const client = createMockClient();
    const versioned = createMockClient();
    vi.mocked(client.withApiVersion).mockReturnValue(versioned);
    const tools = new Map<string, (args: any) => Promise<unknown>>();
    registerBankingTools({ registerTool: (...a: any[]) => tools.set(a[0], a[a.length - 1]) } as any, client);

    expect(client.withApiVersion).toHaveBeenCalledWith("2026-09-01");
    await tools.get("freeagent_list_bank_transactions")!({ bank_account: "https://api.freeagent.com/v2/bank_accounts/1" });
    await tools.get("freeagent_get_bank_transaction")!({ bank_transaction_id: "5" });
    expect(versioned.getList).toHaveBeenCalledWith("/bank_transactions", expect.anything());
    expect(versioned.get).toHaveBeenCalledWith("/bank_transactions/5");

    await tools.get("freeagent_list_bank_accounts")!({});
    expect(client.getList).toHaveBeenCalledWith("/bank_accounts", {});
  });
});

describe("references by ID or URL", () => {
  const api = "https://api.freeagent.com/v2";
  const h = toolHarness(
    registerInvoiceTools,
    registerBillTools,
    registerBankingTools,
    registerExplanationTools,
    registerExpenseTools,
    registerTaskTools,
    registerTimeslipTools
  );

  it("turn IDs into URLs in request bodies, including inside line items", async () => {
    await h.call("freeagent_create_invoice", {
      contact: "12",
      dated_on: "2026-12-01",
      payment_terms_in_days: 30,
      invoice_items: [{ description: "Work", price: "1.00", category: "001", project: `${api}/projects/4` }],
    });
    const invoice = sent(h.client.postJson)[1].invoice;
    expect(invoice.contact).toBe(`${api}/contacts/12`);
    expect(invoice.invoice_items[0]).toMatchObject({ category: `${api}/categories/001`, project: `${api}/projects/4` });

    await h.call("freeagent_update_bill", { bill_id: "1", bill_items: [{ url: "100001", total_value: "1.00" }] });
    expect(sent(h.client.putJson)[1].bill.bill_items[0].url).toBe(`${api}/bill_items/100001`);

    await h.call("freeagent_create_bank_transaction_explanation", {
      bank_transaction: "77",
      dated_on: "2026-12-01",
      gross_value: "-10.00",
      paid_bill: "9",
    });
    expect(sent(h.client.postJson)[1].bank_transaction_explanation).toMatchObject({
      bank_transaction: `${api}/bank_transactions/77`,
      paid_bill: `${api}/bills/9`,
    });

    await h.call("freeagent_create_timeslip", { user: "1", project: "2", task: "3", dated_on: "2026-12-01", hours: "1.5" });
    expect(sent(h.client.postJson)[1].timeslip).toMatchObject({
      user: `${api}/users/1`,
      project: `${api}/projects/2`,
      task: `${api}/tasks/3`,
    });
  });

  it("turn IDs into URLs in list filters and query strings", async () => {
    await h.call("freeagent_list_bank_transactions", { bank_account: "3", view: "unexplained" });
    expect(sent(h.client.getList)).toEqual(["/bank_transactions", { bank_account: `${api}/bank_accounts/3`, view: "unexplained" }]);

    await h.call("freeagent_create_task", { project: "4", name: "Design" });
    expect(sent(h.client.postJson)[0]).toBe(`/tasks?project=${encodeURIComponent(`${api}/projects/4`)}`);
  });

  it("keep Mileage as an expense category", async () => {
    await h.call("freeagent_create_expense", {
      user: "1",
      category: "Mileage",
      dated_on: "2026-12-01",
      description: "Trip",
      mileage: "10",
      vehicle_type: "Car",
    });
    expect(sent(h.client.postJson)[1].expense).toMatchObject({ user: `${api}/users/1`, category: "Mileage" });
  });

  it("refuse a URL for the wrong kind of resource", () => {
    expect(h.accepts("freeagent_create_invoice", { contact: `${api}/projects/1`, dated_on: "2026-12-01", payment_terms_in_days: 30 })).toBe(false);
    expect(h.accepts("freeagent_list_bank_transactions", { bank_account: "https://example.com/v2/bank_accounts/1" })).toBe(false);
  });
});

describe("dates", () => {
  const h = toolHarness(registerInvoiceTools, registerTimeslipTools);
  const invoice = { contact: "1", payment_terms_in_days: 30 };

  it("must be YYYY-MM-DD and real", () => {
    expect(h.accepts("freeagent_create_invoice", { ...invoice, dated_on: "2026-12-01" })).toBe(true);
    for (const bad of ["01/12/2026", "2026-12-1", "2026-02-30", "1 December 2026"]) {
      expect(h.accepts("freeagent_create_invoice", { ...invoice, dated_on: bad }), bad).toBe(false);
    }
  });

  it("updated_since takes a date or an ISO 8601 date and time", () => {
    for (const ok of ["2026-12-01", "2026-12-01T09:00:00Z", "2026-12-01T09:00:00.000Z", "2026-12-01T09:00:00+01:00"]) {
      expect(h.accepts("freeagent_list_invoices", { updated_since: ok }), ok).toBe(true);
    }
    expect(h.accepts("freeagent_list_timeslips", { updated_since: "yesterday" })).toBe(false);
  });
});

describe("sort orders", () => {
  const h = toolHarness(registerInvoiceTools, registerContactTools, registerProjectTools, registerTaskTools);

  it("take the documented fields, descending with a leading hyphen", () => {
    expect(h.accepts("freeagent_list_invoices", { sort: "-updated_at" })).toBe(true);
    expect(h.accepts("freeagent_list_invoices", { sort: "name" })).toBe(false);
    expect(h.accepts("freeagent_list_contacts", { sort: "name" })).toBe(true);
    expect(h.accepts("freeagent_list_projects", { sort: "-contact_display_name" })).toBe(true);
    expect(h.accepts("freeagent_list_tasks", { sort: "billing_rate" })).toBe(true);
    expect(h.accepts("freeagent_list_tasks", { sort: "-billing_rate" })).toBe(false);
  });
});

describe("amounts and other constrained fields", () => {
  const h = toolHarness(registerExplanationTools, registerTimeslipTools, registerInvoiceTools, registerUserTools);

  it("take amounts as plain decimals", () => {
    const explanation = { bank_transaction: "1", dated_on: "2026-12-01" };
    expect(h.accepts("freeagent_create_bank_transaction_explanation", { ...explanation, gross_value: "-1200.50" })).toBe(true);
    for (const bad of ["£12.00", "1,200.50", "12.00 GBP", "twelve"]) {
      expect(h.accepts("freeagent_create_bank_transaction_explanation", { ...explanation, gross_value: bad }), bad).toBe(false);
    }
    expect(h.accepts("freeagent_update_timeslip", { timeslip_id: "1", hours: "1:30" })).toBe(false);
  });

  it("take an invoice's VAT status from the documented list", () => {
    const invoice = { contact: "1", dated_on: "2026-12-01", payment_terms_in_days: 30 };
    expect(h.accepts("freeagent_create_invoice", { ...invoice, ec_status: "Reverse Charge" })).toBe(true);
    expect(h.accepts("freeagent_create_invoice", { ...invoice, ec_status: "EU" })).toBe(false);
  });

  it("take whole numbers for payment terms and permission levels", () => {
    const invoice = { contact: "1", dated_on: "2026-12-01" };
    expect(h.accepts("freeagent_create_invoice", { ...invoice, payment_terms_in_days: 14.5 })).toBe(false);
    expect(h.accepts("freeagent_create_invoice", { ...invoice, payment_terms_in_days: -1 })).toBe(false);
  });
});
