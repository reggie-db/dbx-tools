/**
 * Unified Responses request-boundary validation.
 *
 * @module
 */

/** Parsed native request after destination and model validation. */
export interface ValidatedResponsesRequest {
  readonly request: Request;
  readonly body: Readonly<Record<string, unknown>>;
}

/**
 * Validate the native OpenCode request without replacing or re-encoding its
 * body. The caller may update headers on the returned original request.
 */
export async function validateResponsesRequest(
  request: Request,
  baseUrl: string,
  modelService: string,
): Promise<ValidatedResponsesRequest> {
  const expected = new URL("responses", `${baseUrl.replace(/\/$/, "")}/`);
  const actual = new URL(request.url);
  if (request.method !== "POST" || actual.href !== expected.href) {
    throw new Error("Databricks inference must POST to the configured Unified Responses endpoint.");
  }
  const body: unknown = await request.clone().json();
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    (body as Record<string, unknown>).model !== modelService
  ) {
    throw new Error("Databricks outbound model does not match its resolved model-service alias.");
  }
  return { request, body: body as Readonly<Record<string, unknown>> };
}
