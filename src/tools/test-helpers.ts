import { vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import type { FreeAgentClient } from "../client.js";

export type ToolHandler = (...args: any[]) => any;

/** A stand-in McpServer that records each tool's handler by name. */
export function createMockServer() {
  const tools = new Map<string, ToolHandler>();
  return {
    server: {
      // server.registerTool(name, config, handler)
      registerTool: vi.fn((name: string, _config: unknown, cb: ToolHandler) => {
        tools.set(name, cb);
      }),
      // server.tool(name, desc, handler) or server.tool(name, desc, schema, handler)
      tool: vi.fn((...args: any[]) => {
        const name = args[0] as string;
        const cb = typeof args[2] === "function" ? args[2] : args[3];
        tools.set(name, cb);
      }),
    } as any,
    tools,
  };
}

export function createMockClient() {
  const client = {
    get: vi.fn().mockResolvedValue({ data: "mock" }),
    getList: vi.fn().mockResolvedValue({ data: { data: "mock" }, pagination: { page: 1, per_page: 25 } }),
    postJson: vi.fn().mockResolvedValue({ data: "mock" }),
    putJson: vi.fn().mockResolvedValue({ data: "mock" }),
    deleteReq: vi.fn().mockResolvedValue({ data: "mock" }),
    resourceUrl: vi.fn((path: string) => `https://api.freeagent.com/v2${path}`),
    withApiVersion: vi.fn(() => client),
  };
  return client as unknown as FreeAgentClient;
}

type Register = (server: any, client: FreeAgentClient) => void;
type Shape = Record<string, z.ZodType>;

/**
 * Registers tool groups on a mock server and calls tools the way the MCP SDK does:
 * arguments are parsed with the tool's input schema first, so validation and
 * transforms run exactly as they would for a real client.
 */
export function toolHarness(...groups: Register[]) {
  const client = createMockClient();
  const tools = new Map<string, { shape: Shape; handler: ToolHandler }>();
  const server = {
    registerTool: (name: string, config: { inputSchema?: Shape }, cb: ToolHandler) => {
      tools.set(name, { shape: config.inputSchema ?? {}, handler: cb });
    },
    tool: (...args: any[]) => {
      const cb = typeof args[2] === "function" ? args[2] : args[3];
      tools.set(args[0], { shape: typeof args[2] === "function" ? {} : args[2], handler: cb });
    },
  };
  for (const register of groups) register(server, client);

  const get = (name: string) => {
    const tool = tools.get(name);
    if (!tool) throw new Error(`No tool named ${name}`);
    return tool;
  };
  const schema = (name: string) => z.object(get(name).shape);
  return {
    client,
    tools,
    schema,
    /** Whether the tool's schema accepts these arguments. */
    accepts: (name: string, args: Record<string, unknown>) => schema(name).safeParse(args).success,
    /** Parses args with the tool's schema (throwing if invalid), then runs the tool. */
    call: async (name: string, args: Record<string, unknown>) =>
      get(name).handler(schema(name).parse(args)),
  };
}

/** The [path, body] or [path, params] of the latest call to a mocked client method. */
export function sent(method: unknown): [string, any] {
  const calls = (method as ReturnType<typeof vi.fn>).mock.calls;
  if (calls.length === 0) throw new Error("The client method was not called");
  return calls[calls.length - 1] as [string, any];
}

/** Silences logToolCall's stderr output for the calling test file. */
export function silenceToolLogs() {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    errorSpy.mockRestore();
  });
}
