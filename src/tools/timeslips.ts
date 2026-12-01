import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { resourceRefs } from "./refs.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly } from "../utils.js";

export function registerTimeslipTools(
  server: McpServer,
  client: FreeAgentClient
): void {
  const refs = resourceRefs(client);
  // List timeslips
  server.registerTool(
    "freeagent_list_timeslips",
    {
      title: "List Timeslips",
      description:
        "List timeslips from FreeAgent. Can be filtered by date range, user, task, project, and billing status.",
      inputSchema: {
        from_date: z
          .string()
          .optional()
          .describe("Start date filter (YYYY-MM-DD)"),
        to_date: z
          .string()
          .optional()
          .describe("End date filter (YYYY-MM-DD)"),
        updated_since: z
          .string()
          .optional()
          .describe("Only return timeslips updated since this timestamp"),
        view: z
          .enum(["all", "unbilled", "running"])
          .optional()
          .describe("Filter by billing/running status"),
        user: refs.user.optional().describe("Filter by user ID or URL"),
        task: refs.task.optional().describe("Filter by task ID or URL"),
        project: refs.project.optional().describe("Filter by project ID or URL"),
        ...paginationParams,
      },
    },
    async (args) => {
      logToolCall("freeagent_list_timeslips", args);
      try {
        const params = buildParams(args);
        const response = await client.getList("/timeslips", params);
        return listResponse(response);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Get timeslip
  server.registerTool(
    "freeagent_get_timeslip",
    {
      title: "Get Timeslip",
      description: "Get a single timeslip by its ID.",
      inputSchema: {
        timeslip_id: safeId.describe("The timeslip ID"),
      },
    },
    async (args) => {
      logToolCall("freeagent_get_timeslip", args);
      try {
        const response = await client.get(`/timeslips/${args.timeslip_id}`);
        return jsonResponse(response);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Create timeslip
  server.registerTool(
    "freeagent_create_timeslip",
    {
      title: "Create Timeslip",
      description:
        "Create a new timeslip in FreeAgent for tracking time against a project task.",
      inputSchema: {
        user: refs.user,
        project: refs.project,
        task: refs.task,
        dated_on: z.string().describe("Date for the timeslip (YYYY-MM-DD)"),
        hours: z.string().describe("Number of hours as a decimal string"),
        comment: z.string().optional().describe("Optional comment for the timeslip"),
      },
    },
    async (args) => {
      logToolCall("freeagent_create_timeslip", args);
      try {
        const timeslip = definedOnly(args);
        const response = await client.postJson("/timeslips", { timeslip });
        return jsonResponse(response);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Update timeslip
  server.registerTool(
    "freeagent_update_timeslip",
    {
      title: "Update Timeslip",
      description: "Update an existing timeslip in FreeAgent.",
      inputSchema: {
        timeslip_id: safeId.describe("The timeslip ID"),
        dated_on: z
          .string()
          .optional()
          .describe("Date for the timeslip (YYYY-MM-DD)"),
        hours: z
          .string()
          .optional()
          .describe("Number of hours as a decimal string"),
        comment: z.string().optional().describe("Comment for the timeslip"),
        task: refs.task.optional(),
      },
    },
    async (args) => {
      logToolCall("freeagent_update_timeslip", args);
      try {
        const timeslip = definedOnly({
          dated_on: args.dated_on,
          hours: args.hours,
          comment: args.comment,
          task: args.task,
        });
        const response = await client.putJson(
          `/timeslips/${args.timeslip_id}`,
          { timeslip }
        );
        return jsonResponse(response);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Delete timeslip
  server.registerTool(
    "freeagent_delete_timeslip",
    {
      title: "Delete Timeslip",
      description: "Delete a timeslip from FreeAgent.",
      inputSchema: {
        timeslip_id: safeId.describe("The timeslip ID"),
      },
    },
    async (args) => {
      logToolCall("freeagent_delete_timeslip", args);
      try {
        const response = await client.deleteReq(
          `/timeslips/${args.timeslip_id}`
        );
        return jsonResponse(response);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Start timer
  server.registerTool(
    "freeagent_start_timer",
    {
      title: "Start Timer",
      description:
        "Start a running timer on a timeslip. The timeslip will accumulate time until the timer is stopped.",
      inputSchema: {
        timeslip_id: safeId.describe("The timeslip ID"),
      },
    },
    async (args) => {
      logToolCall("freeagent_start_timer", args);
      try {
        const response = await client.postJson(
          `/timeslips/${args.timeslip_id}/timer`,
          {}
        );
        return jsonResponse(response);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Stop timer
  server.registerTool(
    "freeagent_stop_timer",
    {
      title: "Stop Timer",
      description: "Stop a running timer on a timeslip.",
      inputSchema: {
        timeslip_id: safeId.describe("The timeslip ID"),
      },
    },
    async (args) => {
      logToolCall("freeagent_stop_timer", args);
      try {
        const response = await client.deleteReq(
          `/timeslips/${args.timeslip_id}/timer`
        );
        return jsonResponse(response);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
