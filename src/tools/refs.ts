import { z } from "zod";
import type { FreeAgentClient } from "../client.js";

const SAFE_ID = /^[a-zA-Z0-9_-]+$/;

/**
 * Schemas for fields that refer to another FreeAgent resource, such as an invoice's
 * contact. FreeAgent wants the resource's API URL, but a model often has only its ID
 * (or a category's nominal code). Each schema takes either and hands the tool the URL
 * on this server's API base. A URL for another host or another kind of resource is
 * refused rather than passed on, so a reference can't point FreeAgent elsewhere.
 */
export function resourceRefs(client: FreeAgentClient) {
  const ref = (collection: string, what: string, literals: string[] = []) => {
    const prefix = client.resourceUrl(`/${collection}/`);
    const also = literals.map((l) => `, or "${l}"`).join("");
    return z
      .string()
      .min(1)
      .transform((value, ctx) => {
        if (literals.includes(value)) return value;
        const id = /^https?:\/\//i.test(value)
          ? value.startsWith(prefix)
            ? value.slice(prefix.length)
            : undefined
          : value;
        if (id === undefined || !SAFE_ID.test(id)) {
          ctx.issues.push({
            code: "custom",
            message: `Expected a ${what.toLowerCase()} ID or a URL starting ${prefix}${also}`,
            input: value,
          });
          return z.NEVER;
        }
        return client.resourceUrl(`/${collection}/${id}`);
      })
      .describe(`${what} ID or URL (e.g. ${prefix}123)${also}`);
  };

  return {
    bankAccount: ref("bank_accounts", "Bank account"),
    bankTransaction: ref("bank_transactions", "Bank transaction"),
    bill: ref("bills", "Bill"),
    billItem: ref("bill_items", "Bill item"),
    category: ref("categories", "Category (nominal code)"),
    /** A category, or "Mileage" for a mileage expense claim. */
    expenseCategory: ref("categories", "Category (nominal code)", ["Mileage"]),
    contact: ref("contacts", "Contact"),
    invoice: ref("invoices", "Invoice"),
    project: ref("projects", "Project"),
    stockItem: ref("stock_items", "Stock item"),
    task: ref("tasks", "Task"),
    user: ref("users", "User"),
  };
}

export type ResourceRefs = ReturnType<typeof resourceRefs>;
