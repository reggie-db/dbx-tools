/** Lazy model-facing access to Mastra's native MCP Skills extension client. */
import type { RequestContext } from "@mastra/core/request-context";
import { createTool } from "@mastra/core/tools";
import type { MCPClient } from "@mastra/mcp";
import { SkillFrontmatterSchema, SkillSchema } from "@modelcontextprotocol/core/ext/skills";
import { z } from "zod";

/** A native connection selected using trusted application request context. */
export interface McpSkillsConnection {
  /** Application/user-scoped native client, also used for tool discovery. */
  client: MCPClient;
  /** Providers enabled by trusted application configuration for this user. */
  servers: ReadonlySet<string>;
}

const skillMetadataSchema = SkillSchema.pick({ uri: true, frontmatter: true })
  .extend({ frontmatter: SkillFrontmatterSchema.strip() })
  .strip();

/** Build read-only adapters; native Mastra owns protocol, parsing and verification. */
export function createMcpSkillTools(
  connection: (context: RequestContext) => Promise<McpSkillsConnection | undefined>,
) {
  const resolve = async (context: RequestContext | undefined) => {
    const resolved = context && (await connection(context));
    if (!resolved) throw new Error("MCP skills require trusted application context.");
    return resolved;
  };
  return {
    mcp_list_skills: createTool({
      id: "mcp_list_skills",
      description:
        "Discover remote MCP skills by provider, name, description and entrypoint URI. " +
        "Read a relevant entrypoint with mcp_read_skill, then its supporting files as needed.",
      inputSchema: z.strictObject({}).describe("List skills from enabled MCP providers."),
      outputSchema: z
        .object({
          servers: z
            .record(z.string(), z.array(skillMetadataSchema))
            .describe("Skill metadata grouped by provider; no skill bodies are loaded."),
          errors: z.record(z.string(), z.string()).describe("Providers whose discovery failed."),
          complete: z.boolean().describe("Whether every enabled provider answered discovery."),
        })
        .describe("Remote skill discovery with explicit partial coverage."),
      mcp: { annotations: { readOnlyHint: true, destructiveHint: false } },
      execute: async (_input, context) => {
        const { client, servers } = await resolve(context.requestContext);
        const listed = await client.skills.list();
        const errors = Object.fromEntries(
          [...servers]
            .filter((name) => !Object.hasOwn(listed, name))
            .map((name) => [name, "MCP skill discovery failed."]),
        );
        return {
          servers: Object.fromEntries(
            Object.entries(listed)
              .filter(([name]) => servers.has(name))
              .map(([name, skills]) => [
                name,
                skills.map((skill) => skillMetadataSchema.parse(skill)),
              ]),
          ),
          errors,
          complete: Object.keys(errors).length === 0,
        };
      },
    }),
    mcp_read_skill: createTool({
      id: "mcp_read_skill",
      description:
        "Read one remote MCP skill entrypoint or supporting file using the standard Skills extension. " +
        "Use the provider and skill URI from discovery; ref is optional and relative to that skill. " +
        "Reads do not execute scripts, authorize writes or install skills.",
      inputSchema: z
        .strictObject({
          serverName: z.string().min(1).describe("Enabled MCP provider from skill discovery."),
          uri: SkillSchema.shape.uri.describe("The selected skill's SKILL.md entrypoint URI."),
          ref: z.string().optional().describe("Supporting file reference; omit for SKILL.md."),
        })
        .describe("Read one file of a remote skill."),
      outputSchema: z
        .object({
          skill: SkillSchema.describe("Current native skill metadata and file manifest."),
          file: z
            .object({
              uri: SkillSchema.shape.uri.describe("Native resource URI that was read."),
              mimeType: z.string().optional().describe("Native resource media type."),
              verified: z
                .boolean()
                .describe("Native size and digest verification; false for dynamic skills."),
              frontmatter: SkillFrontmatterSchema.optional().describe(
                "Verified entrypoint frontmatter, when this is SKILL.md.",
              ),
            })
            .and(
              z.union([
                z.object({ text: z.string().describe("Native text file content.") }),
                z.object({ blob: z.string().describe("Native binary file content as base64.") }),
              ]),
            )
            .describe("One native resource, retaining its verification status."),
        })
        .describe("Progressively loaded skill content; no script is executed."),
      mcp: { annotations: { readOnlyHint: true, destructiveHint: false } },
      execute: async ({ serverName, uri, ref }, context) => {
        const { client, servers } = await resolve(context.requestContext);
        if (!servers.has(serverName)) throw new Error("MCP skill provider is not enabled.");
        const skill = await client.skills.get(serverName, uri);
        const file = await client.skills.read(serverName, skill, ref);
        return {
          skill,
          file: {
            uri: file.uri,
            mimeType: file.mimeType,
            verified: file.verified,
            frontmatter: file.frontmatter
              ? SkillFrontmatterSchema.parse(file.frontmatter)
              : undefined,
            ...(file.text !== undefined
              ? { text: file.text }
              : { blob: Buffer.from(file.bytes).toString("base64") }),
          },
        };
      },
    }),
  };
}
