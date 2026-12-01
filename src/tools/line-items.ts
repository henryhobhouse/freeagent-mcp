import { z } from "zod";
import { decimal } from "../utils.js";

// Line items for invoices, credit notes, estimates and bills. Each resource has its
// own item shape and its own list of item types in the FreeAgent docs, so they are
// spelt out separately rather than shared.

const ITEM_TYPES_HELP = "Unit of quantity; omit for 'No Unit'";

const invoiceItemFields = {
  description: z.string().describe("What the line is for"),
  quantity: decimal.optional().describe("Quantity of item_type, e.g. \"7.5\" (defaults to 0)"),
  price: decimal
    .optional()
    .describe("Unit price, e.g. \"450.00\"; required unless item_type is time based"),
  sales_tax_rate: decimal.optional().describe("VAT rate, e.g. \"20.0\""),
  sales_tax_status: z.enum(["TAXABLE", "EXEMPT"]).optional(),
  category: z.string().optional().describe("Category URL, to override the item type's default"),
  project: z.string().optional().describe("Project URL being invoiced for"),
  position: z.number().int().min(1).optional().describe("Position on the document, from 1"),
};

export const invoiceItem = z.object({
  item_type: z
    .enum([
      "Hours", "Days", "Weeks", "Months", "Years", "Products", "Services", "Training",
      "Expenses", "Comment", "Bills", "Discount", "Credit", "VAT", "Stock",
    ])
    .optional()
    .describe(ITEM_TYPES_HELP),
  ...invoiceItemFields,
  stock_item: z.string().optional().describe("Stock item URL, when item_type is Stock"),
});

export const creditNoteItem = z.object({
  item_type: z
    .enum([
      "Hours", "Days", "Weeks", "Months", "Years", "Products", "Services", "Training",
      "Expenses", "Comment", "Bills", "Discount", "Credit", "VAT",
    ])
    .optional()
    .describe(ITEM_TYPES_HELP),
  ...invoiceItemFields,
});

export const estimateItem = z.object({
  item_type: z.enum([
    "Hours", "Days", "Weeks", "Months", "Years", "-no unit-", "Products", "Services",
    "Training", "Expenses", "Comments", "Bills", "Discount", "Credit",
  ]),
  description: z.string().describe("What the line is for"),
  price: decimal.describe("Unit price, e.g. \"450.00\""),
  quantity: decimal.optional().describe("Quantity of item_type, e.g. \"3\""),
  sales_tax_rate: decimal.optional().describe("VAT rate, e.g. \"20.0\""),
  sales_tax_status: z.enum(["TAXABLE", "EXEMPT"]).optional(),
  category: z.string().optional().describe("Category URL, to override the item type's default"),
  position: z.number().int().min(1).optional().describe("Position on the estimate, from 1"),
});

const billItemFields = {
  category: z.string().describe("Category URL the cost is booked to"),
  description: z.string().optional().describe("What the line is for; required for capital assets"),
  total_value: decimal.optional().describe("Value including tax, e.g. \"120.00\""),
  total_value_ex_tax: decimal.optional().describe("Value excluding tax, instead of total_value"),
  sales_tax_rate: decimal.optional().describe("VAT rate, e.g. \"20.0\""),
  sales_tax_status: z.enum(["TAXABLE", "EXEMPT", "OUT_OF_SCOPE"]).optional(),
  manual_sales_tax_amount: decimal.optional().describe("VAT amount, if not derived from the rate"),
  unit: z
    .enum(["-no unit-", "Hours", "Days", "Weeks", "Months", "Years", "Products", "Services", "Training", "Stock"])
    .optional(),
  quantity: decimal.optional(),
  project: z.string().optional().describe("Project URL the cost is for"),
  stock_item: z.string().optional().describe("Stock item URL, when buying stock"),
  stock_altering_quantity: decimal.optional().describe("Units of stock_item bought"),
};

export const billItem = z
  .object(billItemFields)
  .refine((item) => item.total_value !== undefined || item.total_value_ex_tax !== undefined, {
    message: "Give total_value or total_value_ex_tax",
  });

// ── Changing items in an update ────────────────────────────────────

const DESTROY = z.literal(1).optional().describe("Set to 1 to delete the item");

/**
 * An invoice or credit note item in an update: give its id to change it, its id and
 * _destroy: 1 to delete it, or no id to add a new item.
 */
function itemChangeById(item: typeof invoiceItem | typeof creditNoteItem) {
  return item
    .partial()
    .extend({
      id: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("ID of an existing item to change or delete: the number at the end of its url"),
      _destroy: DESTROY,
    })
    .refine((i) => i._destroy === undefined || i.id !== undefined, {
      message: "_destroy needs the id of the item to delete",
    })
    .refine((i) => i.id !== undefined || i.description !== undefined, {
      message: "A new item (no id) needs a description",
    });
}

export const invoiceItemChange = itemChangeById(invoiceItem);
export const creditNoteItemChange = itemChangeById(creditNoteItem);

/**
 * A bill item in an update: give its url to change it, its url and _destroy: 1 to
 * delete it, or no url to add a new item.
 */
export const billItemChange = z
  .object(billItemFields)
  .partial()
  .extend({
    url: z
      .string()
      .min(1)
      .optional()
      .describe("URL of an existing bill item to change or delete (from freeagent_get_bill)"),
    _destroy: DESTROY,
  })
  .refine((i) => i._destroy === undefined || i.url !== undefined, {
    message: "_destroy needs the url of the item to delete",
  })
  .refine(
    (i) =>
      i.url !== undefined ||
      (i.category !== undefined && (i.total_value !== undefined || i.total_value_ex_tax !== undefined)),
    { message: "A new item (no url) needs a category and total_value or total_value_ex_tax" }
  );

/** FreeAgent wants every bill item in an update to carry a url, empty for a new one. */
export function billItemsForUpdate(items: z.infer<typeof billItemChange>[]) {
  return items.map((item) => ({ url: "", ...item }));
}
