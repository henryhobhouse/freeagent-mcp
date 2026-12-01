import { describe, it, expect } from "vitest";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { resourceRefs } from "./refs.js";

const refs = resourceRefs(new FreeAgentClient("token"));
const sandbox = resourceRefs(new FreeAgentClient("token", "https://api.sandbox.freeagent.com/v2"));

describe("resource references", () => {
  it("turn an ID into the resource's URL", () => {
    expect(refs.contact.parse("123")).toBe("https://api.freeagent.com/v2/contacts/123");
    expect(refs.category.parse("285")).toBe("https://api.freeagent.com/v2/categories/285");
    expect(sandbox.project.parse("7")).toBe("https://api.sandbox.freeagent.com/v2/projects/7");
  });

  it("pass a URL for the right kind of resource through unchanged", () => {
    const url = "https://api.freeagent.com/v2/contacts/123";
    expect(refs.contact.parse(url)).toBe(url);
  });

  it("refuse a URL for another kind of resource, host or environment", () => {
    for (const bad of [
      "https://api.freeagent.com/v2/projects/123",
      "https://evil.example/v2/contacts/123",
      "http://api.freeagent.com/v2/contacts/123",
      "https://api.sandbox.freeagent.com/v2/contacts/123",
      "https://api.freeagent.com/v2/contacts/123/../../users/me",
      "https://api.freeagent.com/v2/contacts/",
    ]) {
      expect(refs.contact.safeParse(bad).success, bad).toBe(false);
    }
  });

  it("refuse IDs that could change the path or query", () => {
    for (const bad of ["../users/me", "1?x=1", "1#x", "%2e%2e", "1/2", ""]) {
      expect(refs.contact.safeParse(bad).success, bad).toBe(false);
    }
  });

  it("explain what they expected", () => {
    const result = refs.contact.safeParse("https://api.freeagent.com/v2/projects/1");
    expect(result.error?.issues[0].message).toBe(
      "Expected a contact ID or a URL starting https://api.freeagent.com/v2/contacts/"
    );
  });

  it("let an expense category be Mileage", () => {
    expect(refs.expenseCategory.parse("Mileage")).toBe("Mileage");
    expect(refs.expenseCategory.parse("249")).toBe("https://api.freeagent.com/v2/categories/249");
  });

  it("advertise a described string to MCP clients", () => {
    // The MCP SDK converts input schemas this way: the input side of a transform.
    const schema = z.toJSONSchema(z.object({ contact: refs.contact.optional() }), { io: "input" });
    expect(schema.properties?.contact).toMatchObject({
      type: "string",
      minLength: 1,
      description: "Contact ID or URL (e.g. https://api.freeagent.com/v2/contacts/123)",
    });
  });
});
