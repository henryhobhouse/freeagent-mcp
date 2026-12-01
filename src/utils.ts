import { z } from "zod";

export const TOKEN_BUFFER_MS = 60_000;
export const MAX_PAGE_SIZE = 100;

/**
 * The FreeAgent API version for bank transactions and their explanations. It returns
 * an `attachments` array, managed through its own endpoint, instead of one inline
 * `attachment`; FreeAgent made that the default on 1 December 2026. Pinning it keeps
 * the shape fixed whatever the default does next.
 */
export const BANK_API_VERSION = "2026-09-01";

export const safeId = z.string().regex(/^[a-zA-Z0-9_-]+$/, "ID must contain only alphanumeric characters, hyphens, and underscores");

/** A calendar date as FreeAgent writes it, YYYY-MM-DD; impossible dates are refused. */
export const isoDate = z.iso.date();

/** An ISO 8601 date, or date and time, e.g. 2026-12-01 or 2026-12-01T09:00:00Z. */
export const isoTimestamp = z.union([z.iso.date(), z.iso.datetime({ offset: true, local: true })]);

/**
 * A decimal amount, as a string so it reaches FreeAgent exactly as given
 * (e.g. "-120.00"). No thousands separators or currency symbols.
 */
export const decimal = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/, 'Must be a plain decimal such as "120.00" or "-12.5"');

/**
 * A list `view` filter: one of `views`, or FreeAgent's last_N_months form
 * (e.g. "last_3_months"), which no enum can spell out.
 */
export function viewWithLastMonths(views: [string, ...string[]]) {
  return z.union([z.enum(views), z.string().regex(/^last_[1-9]\d*_months$/)]);
}

/**
 * A list `sort` filter: one of `fields`, ascending, or with a leading "-" for
 * descending where FreeAgent documents it.
 */
export function sortBy(fields: [string, ...string[]], { descending = true } = {}) {
  const values = descending ? fields.flatMap((f) => [f, `-${f}`]) : fields;
  return z.enum(values as [string, ...string[]]);
}

export const paginationParams = {
  page: z.number().int().min(1).optional().describe("Page number to fetch (default 1)"),
  per_page: z
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .optional()
    .describe(`Results per page (default 25, max ${MAX_PAGE_SIZE}). Check pagination.next_page in the response for more results.`),
};

// FreeAgent returns attachments with content_src* links: pre-signed S3 URLs that
// download the file with no token. A model steered by injected text could pass
// one on (to a web fetch, a rendered image, a message) and leak the receipt, so
// tool output never carries them. The attachment's file_name and type remain.
const PRESIGNED_LINK = /^content_src/;
const REMOVED_LINK = "[removed: pre-signed download link]";

export function jsonResponse(data: unknown) {
  return {
    // Compact: indentation adds 20-40% to large payloads, all of it model tokens.
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, (key, value) =>
          PRESIGNED_LINK.test(key) && typeof value === "string" ? REMOVED_LINK : value
        ),
      },
    ],
  };
}

export function listResponse(result: { data: unknown; pagination: unknown }) {
  const { data, pagination } = result;
  if (data && typeof data === "object" && !Array.isArray(data)) {
    return jsonResponse({ ...data, pagination });
  }
  return jsonResponse({ data, pagination });
}

export function errorResponse(error: unknown) {
  const msg = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: "text" as const, text: `Error: ${msg}` }],
    isError: true,
  };
}

/** Copies obj without its undefined values, for request bodies built from optional args. */
export function definedOnly(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

export function buildParams(
  obj: Record<string, unknown>
): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) params[k] = String(v);
  }
  return params;
}

export function logToolCall(tool: string, params?: Record<string, unknown>) {
  const sanitized: Record<string, unknown> = {
    ts: new Date().toISOString(),
    tool,
  };
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      // attachment_path is the audit record of which local file was read, so a long
      // path truncated to 20 chars ("C:\Users\ChrisCoomb...") would defeat the point.
      // It is a filename, not a secret. Exempt only this key, not a whole naming class,
      // and still cap it so an oversized argument cannot flood the log.
      const [max, keep] = k === "attachment_path" ? [500, 500] : [100, 20];
      sanitized[k] =
        typeof v === "string" && v.length > max ? v.slice(0, keep) + "..." : v;
    }
  }
  console.error(JSON.stringify(sanitized));
}
