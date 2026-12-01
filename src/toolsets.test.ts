import { describe, it, expect } from "vitest";
import { TOOLSETS, parseToolsets, registerToolsets } from "./toolsets.js";
import { createMockServer, createMockClient } from "./tools/test-helpers.js";

const registered = (names: string[]) => {
  const { server, tools } = createMockServer();
  registerToolsets(server, createMockClient(), names);
  return [...tools.keys()];
};

describe("parseToolsets", () => {
  it("selects every toolset when unset, empty or all", () => {
    const all = Object.keys(TOOLSETS);
    expect(parseToolsets(undefined)).toEqual(all);
    expect(parseToolsets(" ")).toEqual(all);
    expect(parseToolsets("invoices,all")).toEqual(all);
  });

  it("reads a comma-separated list, forgiving case, spaces and hyphens", () => {
    expect(parseToolsets(" Invoices , credit-notes,contacts ")).toEqual(["contacts", "invoices", "credit_notes"]);
  });

  it("refuses an unknown name rather than skipping it", () => {
    expect(() => parseToolsets("invoices,invoice")).toThrow('Unknown FREEAGENT_TOOLSETS "invoice". Choose from:');
  });
});

describe("registerToolsets", () => {
  it("registers each tool once across all toolsets", () => {
    const names = registered(Object.keys(TOOLSETS));
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThan(80);
  });

  it("registers only the chosen toolsets", () => {
    const names = registered(["banking"]);
    expect(names).toContain("freeagent_list_bank_transactions");
    expect(names).toContain("freeagent_create_bank_transaction_explanation");
    expect(names.some((n) => n.includes("invoice"))).toBe(false);
  });
});
