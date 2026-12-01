import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FreeAgentClient } from "../client.js";
import { resourceRefs } from "./refs.js";
import { jsonResponse, errorResponse, logToolCall, buildParams, safeId, listResponse, paginationParams, definedOnly, isoDate, sortBy, decimal } from "../utils.js";

// Shared by create and update: update takes every field as optional.
const projectFields = {
  name: z.string().describe("Project name"),
  status: z.enum(["Active", "Completed", "Cancelled", "Hidden"]).describe("Project status"),
  budget: z
    .number()
    .optional()
    .describe("Project budget in budget_units; omit or 0 for no budget"),
  budget_units: z.enum(["Hours", "Days", "Monetary"]).describe("Budget units"),
  currency: z.string().describe("Currency code"),
  normal_billing_rate: decimal.optional().describe("Normal billing rate"),
  hours_per_day: decimal.optional().describe("Hours per day"),
  billing_period: z.enum(["hour", "day"]).optional().describe("Unit for normal_billing_rate"),
  is_ir35: z.boolean().optional().describe("Whether the project is IR35"),
  starts_on: isoDate.optional().describe("Project start date (YYYY-MM-DD)"),
  ends_on: isoDate.optional().describe("Project end date (YYYY-MM-DD)"),
  uses_project_invoice_sequence: z.boolean().optional().describe("Whether to use project invoice sequence"),
};

export function registerProjectTools(server: McpServer, client: FreeAgentClient): void {
  const refs = resourceRefs(client);
  // List projects
  server.registerTool(
    "freeagent_list_projects",
    {
      title: "List Projects",
      description: "List projects from FreeAgent, optionally filtered by view, sort order, or contact",
      inputSchema: {
        view: z.enum(["active", "completed", "cancelled", "hidden"]).optional().describe("Filter projects by status view"),
        sort: sortBy(["name", "contact_name", "contact_display_name", "created_at", "updated_at"])
          .optional()
          .describe('Sort order; prefix with "-" for descending, e.g. "-updated_at"'),
        contact: refs.contact.optional().describe("Filter by contact ID or URL"),
        ...paginationParams,
      },
    },
    async (args) => {
      logToolCall("freeagent_list_projects", args);
      try {
        const params = buildParams(args);
        const data = await client.getList("/projects", params);
        return listResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Get project
  server.registerTool(
    "freeagent_get_project",
    {
      title: "Get Project",
      description: "Get a single project from FreeAgent by ID",
      inputSchema: {
        project_id: safeId.describe("The project ID"),
      },
    },
    async ({ project_id }) => {
      logToolCall("freeagent_get_project", { project_id });
      try {
        const data = await client.get(`/projects/${project_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Create project
  server.registerTool(
    "freeagent_create_project",
    {
      title: "Create Project",
      description: "Create a new project in FreeAgent",
      inputSchema: {
        contact: refs.contact,
        ...projectFields,
      },
    },
    async (params) => {
      logToolCall("freeagent_create_project", params);
      try {
        const project = definedOnly(params);
        const data = await client.postJson("/projects", { project });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Update project
  server.registerTool(
    "freeagent_update_project",
    {
      title: "Update Project",
      description: "Update an existing project in FreeAgent",
      inputSchema: {
        project_id: safeId.describe("The project ID"),
        ...z.object(projectFields).partial().shape,
      },
    },
    async ({ project_id, ...rest }) => {
      logToolCall("freeagent_update_project", { project_id, ...rest });
      try {
        const project = definedOnly(rest);
        const data = await client.putJson(`/projects/${project_id}`, { project });
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );

  // Delete project
  server.registerTool(
    "freeagent_delete_project",
    {
      title: "Delete Project",
      description: "Delete a project from FreeAgent",
      inputSchema: {
        project_id: safeId.describe("The project ID"),
      },
    },
    async ({ project_id }) => {
      logToolCall("freeagent_delete_project", { project_id });
      try {
        const data = await client.deleteReq(`/projects/${project_id}`);
        return jsonResponse(data);
      } catch (error) {
        return errorResponse(error);
      }
    }
  );
}
