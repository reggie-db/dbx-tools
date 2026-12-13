/** Databricks workspace path, cache, skill, and approval behavior. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { before, describe, it, mock } from "node:test";
import { CacheManager, type WorkspaceClient } from "@databricks/appkit";
import { defineTool } from "@databricks/appkit/beta";
import {
  FilesCacheManager,
  STREAMING_TOOL_META_KEY,
  ToolRegistryPlugin,
  type FilesCacheExports,
} from "@dbx-tools/appkit";
import { logger } from "@dbx-tools/shared-core";
import {
  cache as cacheFileSystem,
  type FileContent,
  MemoryFileSystem,
  type CacheValue,
  type FileStat,
  type FileSystemCache,
  type FileSystemCacheReadOptions,
  type ReadFileOptions,
  type WriteFileOptions,
} from "@dbx-tools/shared-fs";
import { MessageList, type Agent } from "@mastra/core/agent";
import { isDurableAgent } from "@mastra/core/agent/durable";
import { ToolSearchProcessor } from "@mastra/core/processors";
import { MASTRA_THREAD_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { createSkill } from "@mastra/core/skills";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool, type Tool } from "@mastra/core/tools";
import {
  LocalFilesystem,
  resolveToolConfig,
  WORKSPACE_TOOLS,
  Workspace,
  type WorkspaceSandbox,
} from "@mastra/core/workspace";
import { z } from "zod";

import {
  databricksWorkspace,
  databricksWorkspaceConfig,
  DEFAULT_DATABRICKS_WORKSPACE_PATHS,
  inlineSkillsFromLocalMounts,
  requestWorkspaceClient,
  resolveDatabricksWorkspacePaths,
  type DatabricksWorkspacePathOptions,
} from "../src/_workspaces.ts";
import {
  backgroundTurnsAvailable,
  buildAgents,
  CODE_MODE_INSTRUCTION_CHARACTER_BUDGET,
} from "../src/agents.ts";
import {
  DATABRICKS_OAUTH_SCOPES_KEY,
  MASTRA_USER_EMAIL_KEY,
  MASTRA_USER_KEY,
} from "../src/config.ts";
import { filesystems } from "../src/filesystems.ts";
import { MontySandbox } from "../src/monty-sandbox.ts";
import { ORGANIZATION_ASSISTANT_PATH } from "../src/skill-paths.ts";

before(async () => {
  await CacheManager.getInstance();
});

async function nativeToolSearchStep(agent: Agent, requestContext: RequestContext) {
  const processor = (await agent.listConfiguredInputProcessors(requestContext)).find(
    (candidate): candidate is ToolSearchProcessor => candidate instanceof ToolSearchProcessor,
  );
  assert.ok(processor);
  const messageList = new MessageList();
  const result = await processor.processInputStep({
    requestContext,
    messageList,
    messages: [],
    tools: await agent.listTools({ requestContext }),
    systemMessages: [],
    state: {},
    steps: [],
    stepNumber: 0,
    retryCount: 0,
    model: new MastraLanguageModelV2Mock({}),
    abort: () => {
      throw new Error("Unexpected processor abort");
    },
  });
  return { ...result, messageList };
}

async function startWorkspaceApi(handler: (request: Request) => Response | Promise<Response>) {
  const server = createServer(async (incoming, outgoing) => {
    const chunks: Buffer[] = [];
    for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks);
    const request = new Request(
      new URL(incoming.url ?? "/", `http://${incoming.headers.host}`).toString(),
      {
        method: incoming.method,
        headers: Object.entries(incoming.headers).flatMap(([key, value]) =>
          value === undefined
            ? []
            : (Array.isArray(value) ? value : [value]).map((entry) => [key, entry]),
        ),
        ...(body.length ? { body } : {}),
      },
    );
    const response = await handler(request);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const host = new URL(`http://127.0.0.1:${port}`);
  return {
    client: {
      getHost: async () => host,
      authenticate: async () => {},
    },
    host,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

/** Resolve Mastra's request-scoped skill view for a workspace test. */
async function resolveWorkspaceSkills(
  workspace: ReturnType<typeof databricksWorkspace>,
  requestContext: RequestContext,
) {
  const skills = workspace.skills;
  assert.ok(skills);
  return (await skills.getScoped?.({ requestContext })) ?? skills;
}

class SlowSkillFileSystem extends MemoryFileSystem {
  private blockNextRead = false;
  private blockedRead?: Promise<void>;
  private completeRead?: () => void;
  private readStarted?: () => void;
  private readonly directoryModifiedAt = new Date(0);
  private skillModifiedAt = new Date(0);

  holdNextSkillRead(): { started: Promise<void>; release: () => void } {
    this.blockNextRead = true;
    const started = new Promise<void>((resolve) => {
      this.readStarted = resolve;
    });
    this.blockedRead = new Promise<void>((resolve) => {
      this.completeRead = resolve;
    });
    return {
      started,
      release: () => this.completeRead?.(),
    };
  }

  override async readFile(inputPath: string): Promise<Uint8Array>;
  override async readFile(
    inputPath: string,
    options: ReadFileOptions & { encoding: string },
  ): Promise<string>;
  override async readFile(
    inputPath: string,
    options?: ReadFileOptions,
  ): Promise<string | Uint8Array> {
    if (this.blockNextRead && inputPath.endsWith("SKILL.md")) {
      this.blockNextRead = false;
      this.readStarted?.();
      await this.blockedRead;
      this.blockedRead = undefined;
      this.completeRead = undefined;
      this.readStarted = undefined;
    }
    return options?.encoding
      ? super.readFile(inputPath, { encoding: options.encoding })
      : super.readFile(inputPath);
  }

  override async writeFile(
    inputPath: string,
    content: FileContent,
    options?: WriteFileOptions,
  ): Promise<void> {
    await super.writeFile(inputPath, content, options);
    if (inputPath.endsWith("SKILL.md")) this.skillModifiedAt = new Date();
  }

  override async stat(inputPath: string): Promise<FileStat> {
    const value = await super.stat(inputPath);
    return value.type === "directory"
      ? { ...value, modifiedAt: this.directoryModifiedAt }
      : { ...value, modifiedAt: this.skillModifiedAt };
  }
}

describe("DEFAULT_DATABRICKS_WORKSPACE_PATHS", () => {
  it("uses paths as their mount identity", () => {
    const organization = DEFAULT_DATABRICKS_WORKSPACE_PATHS[0];
    assert.equal(organization?.path, ORGANIZATION_ASSISTANT_PATH);
    assert.deepEqual(organization?.skills, ["skills"]);
    assert.equal(organization?.writable, true);
    assert.equal(organization?.mount, undefined);
  });

  it("uses the home shortcut for the current user's path", () => {
    const home = DEFAULT_DATABRICKS_WORKSPACE_PATHS[1];
    assert.equal(home?.path, "~");
    assert.deepEqual(home?.skills, [".assistant/skills"]);
    assert.equal(home?.writable, true);
  });
});

describe("resolveDatabricksWorkspacePaths", () => {
  it("returns the built-in defaults when nothing is configured", () => {
    assert.deepEqual(resolveDatabricksWorkspacePaths(), DEFAULT_DATABRICKS_WORKSPACE_PATHS);
  });

  it("drops the defaults when assistantPaths is false", () => {
    assert.deepEqual(resolveDatabricksWorkspacePaths({ assistantPaths: false }), []);
  });

  it("appends string and configured paths", () => {
    const runbooks = {
      path: "/Workspace/Shared/runbooks",
      skills: ["."],
    } satisfies DatabricksWorkspacePathOptions;
    assert.deepEqual(
      resolveDatabricksWorkspacePaths({
        assistantPaths: false,
        paths: ["/Volumes/main/default/data", runbooks],
      }),
      ["/Volumes/main/default/data", runbooks],
    );
  });

  it("returns a native Mastra workspace config", () => {
    const config = databricksWorkspaceConfig({ assistantPaths: false, sandbox: false });
    assert.equal(typeof config.filesystem, "function");
    assert.equal(config.sandbox, undefined);
  });

  it("keeps file-only paths independent from skill discovery", () => {
    const config = databricksWorkspaceConfig({
      assistantPaths: false,
      paths: ["~/project"],
      sandbox: false,
    });
    assert.equal(typeof config.filesystem, "function");
    assert.equal(config.skills, undefined);
  });

  it("accepts Mastra skill paths independently from default file mounts", () => {
    const config = databricksWorkspaceConfig({ skills: [], sandbox: false });
    assert.equal(typeof config.filesystem, "function");
    assert.deepEqual(config.skills, []);
  });

  it("checks skill file mtimes by default when workspace paths provide skills", () => {
    const config = databricksWorkspaceConfig({
      assistantPaths: false,
      paths: [{ path: "/Workspace/runbooks", skills: ["skills"] }],
      sandbox: false,
    });
    assert.equal(config.checkSkillFileMtime, true);
  });
});

describe("databricksWorkspace sandbox", () => {
  it("uses Monty by default", async () => {
    const workspace = databricksWorkspace({ assistantPaths: false, id: "analyst" });
    const requestContext = new RequestContext();

    const first = await workspace.resolveSandbox({ requestContext });
    const second = await workspace.resolveSandbox({ requestContext });

    assert.ok(first instanceof MontySandbox);
    assert.equal(first, second);
  });

  it("can disable or select another sandbox explicitly", async () => {
    const disabled = databricksWorkspace({ assistantPaths: false, sandbox: false });
    assert.equal(
      await disabled.resolveSandbox({ requestContext: new RequestContext() }),
      undefined,
    );

    const monty = databricksWorkspace({ assistantPaths: false, sandbox: "monty" });
    assert.ok(
      (await monty.resolveSandbox({ requestContext: new RequestContext() })) instanceof
        MontySandbox,
    );

    const custom: WorkspaceSandbox = {
      id: "custom",
      name: "Custom",
      provider: "custom",
      status: "running",
      async snapshot() {},
    };
    const replaced = databricksWorkspace({ assistantPaths: false, sandbox: custom });
    assert.equal(await replaced.resolveSandbox({ requestContext: new RequestContext() }), custom);

    const remote = databricksWorkspace({
      assistantPaths: false,
      id: "analyst",
      sandbox: ({ requestContext: current }) => {
        assert.equal(current, requestContext);
        return custom;
      },
    });
    const requestContext = new RequestContext();
    assert.equal(await remote.resolveSandbox({ requestContext }), custom);
  });
});

describe("databricksWorkspace skill source identity", () => {
  it("uses only active user context to refresh the request workspace client", () => {
    const initialClient = {} as WorkspaceClient;
    const serviceClient = {} as WorkspaceClient;
    const userClient = {} as WorkspaceClient;

    assert.equal(
      requestWorkspaceClient(initialClient, { client: serviceClient } as never),
      initialClient,
    );
    assert.equal(
      requestWorkspaceClient(initialClient, { client: userClient, isUserContext: true } as never),
      userClient,
    );
  });

  it("does not mount /tmp unless requested", async () => {
    const workspace = databricksWorkspace({ assistantPaths: false, sandbox: false });
    const filesystem = await workspace.resolveFilesystem({
      requestContext: new RequestContext(),
    });
    assert.ok(filesystem);
    assert.deepEqual(await filesystem.readdir("/"), []);
    await filesystem.destroy?.();
  });

  it("falls back to /tmp when enabled and no writable workspace path mounts", async () => {
    const workspace = databricksWorkspace({
      assistantPaths: false,
      fallbackToTmp: true,
      paths: [{ path: "/Volumes/main/default/read-only", writable: false }],
      sandbox: false,
    });
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_USER_KEY, { id: "user-1", executionContext: { client: {} } });
    const filesystem = await workspace.resolveFilesystem({ requestContext });
    assert.ok(filesystem);
    await filesystem.writeFile("/tmp/note.txt", "fallback");
    assert.equal(await filesystem.readFile("/tmp/note.txt", { encoding: "utf8" }), "fallback");
    await filesystem.destroy?.();
  });

  it("maps an explicit /tmp path to stable user-scoped ephemeral storage", async () => {
    const workspace = databricksWorkspace({
      assistantPaths: false,
      paths: ["/tmp"],
      sandbox: false,
    });
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_USER_KEY, { id: "user-1", executionContext: { client: {} } });
    const first = await workspace.resolveFilesystem({ requestContext });
    assert.ok(first);
    await first.writeFile("/tmp/note.txt", "scratch");
    assert.equal(await first.readFile("/tmp/note.txt", { encoding: "utf8" }), "scratch");
    assert.deepEqual(
      (await first.readdir("/")).map(({ name }) => name),
      ["tmp"],
    );

    const scopedWorkspace = databricksWorkspace({
      assistantPaths: false,
      paths: ["/tmp/project"],
      sandbox: false,
    });
    const scoped = await scopedWorkspace.resolveFilesystem({ requestContext });
    assert.ok(scoped);
    await scoped.writeFile("/tmp/project/result.txt", "scoped");
    assert.equal(await scoped.readFile("/tmp/project/result.txt", { encoding: "utf8" }), "scoped");
    await assert.rejects(() => scoped.readFile("/tmp/note.txt", { encoding: "utf8" }));
  });

  it("defers inaccessible root verification until the first remote read", async () => {
    let requestCount = 0;
    const api = await startWorkspaceApi(() => {
      requestCount += 1;
      return Response.json(
        { error_code: "PERMISSION_DENIED", message: "forbidden" },
        { status: 403 },
      );
    });
    try {
      const workspace = databricksWorkspace({ sandbox: false });
      const requestContext = new RequestContext();
      requestContext.set(DATABRICKS_OAUTH_SCOPES_KEY, ["workspace.workspace"]);
      requestContext.set(MASTRA_USER_EMAIL_KEY, "user@example.com");
      requestContext.set(MASTRA_USER_KEY, {
        id: "user-1",
        executionContext: { client: api.client },
      });

      const filesystem = await workspace.resolveFilesystem({ requestContext });
      assert.ok(filesystem);
      assert.equal(requestCount, 0);
      assert.deepEqual(
        (await filesystem.readdir("/")).map(({ name }) => name),
        ["Workspace"],
      );
      assert.equal(requestCount, 0);
      await assert.rejects(() => filesystem.readdir("/Workspace/.assistant"));
      assert.equal(requestCount, 1);
      await filesystem.destroy?.();
    } finally {
      await api.close();
    }
  });

  it("leaves request-scoped filesystem reuse to Mastra", async () => {
    const mount = filesystems(new MemoryFileSystem({ root: "/skills" }));
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      mounts: { "/skills": mount },
    });
    const firstContext = new RequestContext();
    const secondContext = new RequestContext();

    const first = await workspace.resolveFilesystem({ requestContext: firstContext });
    const repeated = await workspace.resolveFilesystem({ requestContext: firstContext });
    const second = await workspace.resolveFilesystem({ requestContext: secondContext });

    assert.equal(first, repeated);
    assert.notEqual(first, second);
  });

  it("resolves home shortcuts and dynamic folder fields per request", async () => {
    const statusPaths: string[] = [];
    const api = await startWorkspaceApi((request) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/workspace/get-status")) {
        const path = url.searchParams.get("path") ?? "";
        statusPaths.push(path);
        return Response.json({ path, object_type: "DIRECTORY" });
      }
      if (url.pathname.endsWith("/workspace/list")) return Response.json({ objects: [] });
      return Response.json({});
    });
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      cache: () => {
        throw new Error("cache policy must not resolve without the files-cache plugin");
      },
      paths: [
        ({ requestContext }) => ({
          path: "~",
          displayName: `Home for ${requestContext?.get(MASTRA_USER_EMAIL_KEY)}`,
          writable: true,
          createRoot: false,
        }),
      ],
    });
    const requestContext = new RequestContext();
    requestContext.set(DATABRICKS_OAUTH_SCOPES_KEY, ["workspace.workspace"]);
    requestContext.set(MASTRA_USER_EMAIL_KEY, "user@example.com");
    requestContext.set(MASTRA_USER_KEY, {
      id: "user-1",
      executionContext: { client: api.client },
    });
    try {
      const filesystem = await workspace.resolveFilesystem({ requestContext });
      assert.ok(filesystem);
      const home = (await filesystem.readdir("/Workspace/Users")).find(
        ({ name }) => name === "user@example.com",
      );
      assert.equal(home?.mount?.displayName, "Home for user@example.com");
      // Mount access is verified lazily on the first read of the mount itself.
      assert.equal(statusPaths.length, 0);
      await filesystem.readdir("/Workspace/Users/user@example.com");
      assert.ok(statusPaths.includes("/Workspace/Users/user@example.com"));
    } finally {
      await api.close();
    }
  });

  it("resolves independent workspace paths concurrently", async () => {
    let activeResolvers = 0;
    let maximumActiveResolvers = 0;
    const path = (name: string) => async () => {
      activeResolvers += 1;
      maximumActiveResolvers = Math.max(maximumActiveResolvers, activeResolvers);
      await Promise.resolve();
      activeResolvers -= 1;
      return `/tmp/${name}`;
    };
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      paths: [path("first"), path("second")],
    });
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_USER_KEY, { id: "concurrency-test" });

    const filesystem = await workspace.resolveFilesystem({ requestContext });
    assert.ok(filesystem);

    assert.equal(maximumActiveResolvers, 2);
    assert.deepEqual(
      (await filesystem.readdir("/tmp")).map(({ name }) => name),
      ["first", "second"],
    );
  });

  it("preserves Mastra's native duplicate-skill error", async () => {
    const team = new MemoryFileSystem({ root: "/team" });
    const app = new MemoryFileSystem({ root: "/app" });
    await team.writeFile(
      "databricks-jobs/SKILL.md",
      "---\nname: databricks-jobs\ndescription: Shared jobs guidance\n---\nTeam instructions",
    );
    await app.writeFile(
      "databricks-jobs/SKILL.md",
      "---\nname: databricks-jobs\ndescription: User jobs guidance\n---\nUser instructions",
    );
    await app.writeFile(
      "personal-runbook/SKILL.md",
      "---\nname: personal-runbook\ndescription: User-only runbook\n---\nPersonal instructions",
    );
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      mounts: {
        "/organization-skills": filesystems(team),
        "/personal-skills": filesystems(app),
      },
      skills: ["/organization-skills", "/personal-skills"],
    });
    const requestContext = new RequestContext();
    requestContext.set(DATABRICKS_OAUTH_SCOPES_KEY, ["workspace"]);
    const catalogue = await resolveWorkspaceSkills(workspace, requestContext);
    const skills = await catalogue.list();

    assert.deepEqual(skills.map(({ name }) => name).sort(), [
      "databricks-jobs",
      "databricks-jobs",
      "personal-runbook",
    ]);
    await assert.rejects(() => catalogue.get("databricks-jobs"), /multiple local skills found/);
    await assert.doesNotReject(() => catalogue.search("jobs"));
  });

  it("skips malformed skills and normalizes recoverable identifiers", async () => {
    const source = new MemoryFileSystem({
      id: "workspace-skill-validation",
      root: "/skills",
    });
    await source.writeFile(
      "BI_to_GenieOne/SKILL.md",
      [
        "---",
        "name: BI_to_GenieOne",
        "description: Convert BI dashboards to Genie spaces.",
        "---",
        "Use this skill to convert BI dashboards.",
      ].join("\n"),
    );
    await source.writeFile(
      "BI_to_GenieOne/references/checklist.md",
      "# Checklist\n\nValidate the generated space.",
    );
    await source.writeFile(
      "broken/SKILL.md",
      [
        "---",
        "name: broken",
        "description: Invalid YAML. Note: this colon is not quoted.",
        "---",
        "This skill should be skipped.",
      ].join("\n"),
    );
    await source.writeFile(
      "valid-skill/SKILL.md",
      "---\nname: valid-skill\ndescription: A valid sibling skill.\n---\nKeep working.",
    );
    const mounts = [{ filesystem: source, mountPath: "/.skills/workspace" }];
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      extraSkillMounts: mounts,
    });
    const catalogue = await resolveWorkspaceSkills(workspace, new RequestContext());

    assert.deepEqual((await catalogue.list()).map(({ name }) => name).sort(), [
      "bi-to-genie-one",
      "valid-skill",
    ]);
    assert.equal(
      (await catalogue.get("bi-to-genie-one"))?.instructions,
      "Use this skill to convert BI dashboards.",
    );
    assert.equal(
      await catalogue.getReference("bi-to-genie-one", "references/checklist.md"),
      "# Checklist\n\nValidate the generated space.",
    );
    assert.equal(await catalogue.has("broken"), false);
    assert.match(
      await source.readFile("BI_to_GenieOne/SKILL.md", { encoding: "utf8" }),
      /name: BI_to_GenieOne/,
      "normalization must not mutate the workspace source",
    );

    const inline = await inlineSkillsFromLocalMounts(mounts);
    assert.deepEqual(inline.map(({ name }) => name).sort(), ["bi-to-genie-one", "valid-skill"]);
  });

  it("exposes local skill mounts through workspace search and native skills", async () => {
    const root = await mkdtemp(join(tmpdir(), "appkit-mastra-skills-"));
    const skill = join(root, "databricks-apps");
    await mkdir(skill);
    await writeFile(
      join(skill, "SKILL.md"),
      [
        "---",
        "name: databricks-apps",
        "description: Build and operate Databricks Apps.",
        "---",
        "Use this skill for Databricks Apps deployment and runtime guidance.",
      ].join("\n"),
    );
    try {
      const mounts = [{ root, mountPath: "/.skills/databricks" }];
      const workspace = databricksWorkspace({
        assistantPaths: false,
        sandbox: false,
        extraSkillMounts: mounts,
      });
      const searchable = await resolveWorkspaceSkills(workspace, new RequestContext());
      assert.deepEqual(
        (await searchable.list()).map(({ name }) => name),
        ["databricks-apps"],
      );
      assert.equal(
        (await searchable.search("Databricks Apps deployment"))[0]?.skillName,
        "databricks-apps",
      );
      const skills = await inlineSkillsFromLocalMounts(mounts);
      assert.deepEqual(
        skills.map(({ name }) => name),
        ["databricks-apps"],
      );
      await rm(root, { recursive: true, force: true });

      const sharedSkills = await inlineSkillsFromLocalMounts(mounts);
      assert.deepEqual(
        sharedSkills.map(({ name }) => name),
        ["databricks-apps"],
        "a second agent reuses the process-memory skill tree after the source disappears",
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("reuses a scoped skill catalog across request contexts after the staleness cooldown", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const manager = new FilesCacheManager();
    const source = new MemoryFileSystem({ root: "/skills" });
    await source.writeFile(
      "example/SKILL.md",
      "---\nname: example\ndescription: Example skill.\n---\nUse the example skill.",
    );
    const readFile = mock.method(source, "readFile");
    const resolvedSources: object[] = [];
    const filesCache: FilesCacheExports = {
      forScope: (scope) => manager.forScope(scope),
      async forFileSystem(scope, identity, load) {
        const filesystem = await manager.forFileSystem(scope, identity, load);
        resolvedSources.push(filesystem);
        return filesystem;
      },
      flush: () => manager.flush(),
    };
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      extraSkillMounts: [{ filesystem: source, mountPath: "/skills" }],
      pluginContext: {
        getPlugins: () => new Map([["files-cache", { exports: () => filesCache }]]),
      },
    });
    const requestContext = () => {
      const context = new RequestContext();
      context.set(MASTRA_USER_KEY, {
        id: "user-1",
        executionContext: { client: { getHost: async () => "https://workspace.example.com" } },
      });
      return context;
    };
    try {
      const firstContext = requestContext();
      const firstFilesystem = await workspace.resolveFilesystem({ requestContext: firstContext });
      const firstSkills = await resolveWorkspaceSkills(workspace, firstContext);
      assert.deepEqual(
        (await firstSkills.list()).map(({ name }) => name),
        ["example"],
      );
      const initialReadCount = readFile.mock.callCount();

      mock.timers.tick(31_000);
      const secondContext = requestContext();
      const secondFilesystem = await workspace.resolveFilesystem({ requestContext: secondContext });
      const secondSkills = await resolveWorkspaceSkills(workspace, secondContext);
      assert.equal(secondFilesystem, firstFilesystem);
      assert.equal(resolvedSources[0], resolvedSources[1]);
      assert.equal(secondSkills, firstSkills);
      assert.deepEqual(
        (await secondSkills.list()).map(({ name }) => name),
        ["example"],
      );
      assert.equal(readFile.mock.callCount(), initialReadCount);

      await source.writeFile(
        "another/SKILL.md",
        "---\nname: another\ndescription: Another skill.\n---\nUse the other skill.",
      );
      mock.timers.tick(269_000);
      await new Promise<void>((resolve) => setImmediate(resolve));
      const refreshedSkills = await resolveWorkspaceSkills(workspace, requestContext());
      assert.deepEqual((await refreshedSkills.list()).map(({ name }) => name).sort(), [
        "another",
        "example",
      ]);
    } finally {
      readFile.mock.restore();
      await manager.close();
      mock.timers.reset();
    }
  });

  it("restores skill paths and files from disk after a development restart", async () => {
    const cacheDir = await mkdtemp(join(tmpdir(), "dbx-tools-skill-restart-"));
    const skill =
      "---\nname: example\ndescription: Example skill.\n---\nUse the persisted example skill.";
    let remoteReads = 0;
    const remoteRequests: string[] = [];
    const api = await startWorkspaceApi(async (request) => {
      remoteReads += 1;
      const url = new URL(request.url);
      const path = url.searchParams.get("path") ?? "";
      remoteRequests.push(`${url.pathname}?path=${path}`);
      if (url.pathname.endsWith("/workspace/list")) {
        if (path === "/Workspace/.assistant/skills") {
          return Response.json({
            objects: [
              {
                path: `${path}/example`,
                object_type: "DIRECTORY",
                modified_at: 1,
              },
            ],
          });
        }
        if (path === "/Workspace/.assistant/skills/example") {
          return Response.json({
            objects: [
              {
                path: `${path}/SKILL.md`,
                object_type: "FILE",
                modified_at: 1,
              },
            ],
          });
        }
        return Response.json({ objects: [] });
      }
      if (url.pathname.endsWith("/workspace/get-status")) {
        return Response.json({
          path,
          object_type: path.endsWith("SKILL.md") ? "FILE" : "DIRECTORY",
          modified_at: 1,
        });
      }
      if (url.pathname.endsWith("/workspace/export")) {
        return Response.json({ content: Buffer.from(skill).toString("base64") });
      }
      return Response.json({});
    });
    const requestContext = () => {
      const context = new RequestContext();
      context.set(DATABRICKS_OAUTH_SCOPES_KEY, ["workspace.workspace"]);
      context.set(MASTRA_USER_EMAIL_KEY, "restart-user@example.com");
      context.set(MASTRA_USER_KEY, {
        id: "restart-user",
        executionContext: { client: api.client },
      });
      return context;
    };
    const createWorkspace = (manager: FilesCacheManager) => {
      const filesCache: FilesCacheExports = {
        forScope: (scope) => manager.forScope(scope),
        forFileSystem: (scope, identity, load) => manager.forFileSystem(scope, identity, load),
        flush: () => manager.flush(),
      };
      return databricksWorkspace({
        id: "restart-workspace",
        assistantPaths: false,
        sandbox: false,
        paths: [
          {
            path: "/Workspace/.assistant",
            skills: ["skills"],
            writable: false,
            createRoot: false,
          },
        ],
        pluginContext: {
          getPlugins: () => new Map([["files-cache", { exports: () => filesCache }]]),
        },
      });
    };

    try {
      const firstManager = new FilesCacheManager({ persist: true, cacheDir });
      const firstWorkspace = createWorkspace(firstManager);
      const firstSkills = await resolveWorkspaceSkills(firstWorkspace, requestContext());
      assert.match((await firstSkills.get("example"))?.instructions ?? "", /persisted example/);
      const firstRemoteReadCount = remoteReads;
      assert.ok(firstRemoteReadCount > 0);
      await firstManager.close();

      const secondManager = new FilesCacheManager({ persist: true, cacheDir });
      const secondWorkspace = createWorkspace(secondManager);
      const secondSkills = await resolveWorkspaceSkills(secondWorkspace, requestContext());
      assert.notEqual(secondSkills, firstSkills);
      assert.match((await secondSkills.get("example"))?.instructions ?? "", /persisted example/);
      assert.deepEqual(remoteRequests.slice(firstRemoteReadCount), [
        "/api/2.0/workspace/get-status?path=/Workspace/.assistant",
      ]);
      await secondManager.close();
    } finally {
      await api.close();
      await rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("refreshes an edited skill across chat threads after a slow filesystem refresh", async () => {
    mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_000_000 });
    const manager = new FilesCacheManager();
    const source = new SlowSkillFileSystem({ root: "/skills" });
    const scope = {
      host: "https://workspace.example.com",
      userKey: "slow-refresh-user",
    };
    const refreshOptions = {
      ttlMs: 60_000,
      refreshAfterWriteMs: 100,
      activeWindowMs: 60_000,
    };
    await source.writeFile(
      "example/SKILL.md",
      "---\nname: example\ndescription: Example skill.\n---\nUse generation one.",
    );
    const cachedSource = cacheFileSystem(source, await manager.forScope(scope), {
      operations: ["exists", "readdir", "readFile", "stat"],
      readOptions: () => refreshOptions,
    });
    const filesCache: FilesCacheExports = {
      forScope: (input) => manager.forScope(input),
      forFileSystem: (input, identity, load) => manager.forFileSystem(input, identity, load),
      flush: () => manager.flush(),
    };
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      extraSkillMounts: [{ filesystem: cachedSource, mountPath: "/skills" }],
      pluginContext: {
        getPlugins: () => new Map([["files-cache", { exports: () => filesCache }]]),
      },
    });
    const requestContext = (threadId: string) => {
      const context = new RequestContext();
      context.set(MASTRA_THREAD_ID_KEY, threadId);
      context.set(MASTRA_USER_KEY, {
        id: scope.userKey,
        executionContext: { client: { getHost: async () => scope.host } },
      });
      return context;
    };
    let releaseSlowRead: (() => void) | undefined;

    try {
      const firstContext = requestContext("thread-one");
      const firstFilesystem = await workspace.resolveFilesystem({ requestContext: firstContext });
      const firstSkills = await resolveWorkspaceSkills(workspace, firstContext);
      assert.match((await firstSkills.get("example"))?.instructions ?? "", /generation one/);
      const generationOneMtime = (await cachedSource.stat("example/SKILL.md")).modifiedAt;
      assert.ok(generationOneMtime);

      mock.timers.tick(31_000);
      await source.writeFile(
        "example/SKILL.md",
        "---\nname: example\ndescription: Example skill.\n---\nUse generation two.",
      );
      const slowRead = source.holdNextSkillRead();
      releaseSlowRead = slowRead.release;
      mock.timers.tick(100);
      await slowRead.started;

      const secondContext = requestContext("thread-two");
      const secondFilesystem = await workspace.resolveFilesystem({ requestContext: secondContext });
      const secondSkills = await resolveWorkspaceSkills(workspace, secondContext);
      assert.equal(secondFilesystem, firstFilesystem);
      assert.equal(secondSkills, firstSkills);
      const staleMtime = (await cachedSource.stat("example/SKILL.md")).modifiedAt;
      assert.equal(staleMtime?.getTime(), generationOneMtime.getTime());
      await secondSkills.maybeRefresh?.({ requestContext: secondContext });
      assert.match((await secondSkills.get("example"))?.instructions ?? "", /generation one/);

      slowRead.release();
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await new Promise<void>((resolve) => setImmediate(resolve));
        const content = await cachedSource.readFile("example/SKILL.md", { encoding: "utf8" });
        if (content.includes("generation two")) break;
      }
      assert.match(
        await cachedSource.readFile("example/SKILL.md", { encoding: "utf8" }),
        /generation two/,
      );
      assert.ok(
        ((await cachedSource.stat("example/SKILL.md")).modifiedAt?.getTime() ?? 0) >
          generationOneMtime.getTime(),
      );

      await secondSkills.maybeRefresh?.({ requestContext: secondContext });
      assert.match((await secondSkills.get("example"))?.instructions ?? "", /generation two/);
    } finally {
      releaseSlowRead?.();
      await manager.close();
      mock.timers.reset();
    }
  });

  it("invalidates a retained skill catalog after filesystem mutations", async () => {
    const manager = new FilesCacheManager();
    const userId = `cache-mutation-${randomUUID()}`;
    const filesCache: FilesCacheExports = {
      forScope: (scope) => manager.forScope(scope),
      forFileSystem: (scope, identity, load) => manager.forFileSystem(scope, identity, load),
      flush: () => manager.flush(),
    };
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      paths: [{ path: "/tmp", skills: ["skills"] }],
      pluginContext: {
        getPlugins: () => new Map([["files-cache", { exports: () => filesCache }]]),
      },
    });
    const requestContext = () => {
      const context = new RequestContext();
      context.set(MASTRA_USER_KEY, {
        id: userId,
        executionContext: { client: { getHost: async () => "https://workspace.example.com" } },
      });
      return context;
    };

    try {
      const firstContext = requestContext();
      const filesystem = await workspace.resolveFilesystem({ requestContext: firstContext });
      assert.ok(filesystem);
      assert.deepEqual(await (await resolveWorkspaceSkills(workspace, firstContext)).list(), []);

      await filesystem.mkdir("/tmp/skills/fresh", { recursive: true });
      await filesystem.writeFile(
        "/tmp/skills/fresh/SKILL.md",
        "---\nname: fresh\ndescription: Fresh skill.\n---\nUse the fresh skill.",
      );

      const nextContext = requestContext();
      assert.equal(await workspace.resolveFilesystem({ requestContext: nextContext }), filesystem);
      assert.deepEqual(
        (await (await resolveWorkspaceSkills(workspace, nextContext)).list()).map(
          ({ name }) => name,
        ),
        ["fresh"],
      );
    } finally {
      await manager.close();
    }
  });

  it("refreshes skills after native workspace file mutations", async () => {
    const app = new MemoryFileSystem({ root: "/app" });
    const global = new MemoryFileSystem({ root: "/global" });
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      mounts: {
        "/personal-skills": filesystems(app),
        "/shared-skills": filesystems(global),
      },
      skills: ["/personal-skills", "/shared-skills"],
    });
    const requestContext = new RequestContext();
    const skills = await resolveWorkspaceSkills(workspace, requestContext);
    assert.deepEqual(await skills.list(), []);
    const filesystem = await workspace.resolveFilesystem({ requestContext });
    assert.ok(filesystem);
    await filesystem.writeFile(
      "/personal-skills/computer-jokes/SKILL.md",
      [
        "---",
        "name: computer-jokes",
        "description: Remember that the user likes jokes about computers.",
        "---",
        "When appropriate, prefer jokes about computers.",
      ].join("\n"),
    );

    assert.match(
      await app.readFile("computer-jokes/SKILL.md", { encoding: "utf8" }),
      /name: computer-jokes/,
    );
    const refreshed = await resolveWorkspaceSkills(workspace, new RequestContext());
    assert.equal((await refreshed.list())[0]?.name, "computer-jokes");
    assert.equal(
      workspace.getToolsConfig()?.[WORKSPACE_TOOLS.FILESYSTEM.READ_FILE]?.requireApproval,
      undefined,
    );
    assert.equal(
      workspace.getToolsConfig()?.[WORKSPACE_TOOLS.FILESYSTEM.WRITE_FILE]?.requireApproval,
      undefined,
    );
    assert.equal(
      (await resolveToolConfig(workspace.getToolsConfig(), WORKSPACE_TOOLS.FILESYSTEM.READ_FILE))
        .requireApproval,
      false,
    );
    assert.equal(
      (await resolveToolConfig(workspace.getToolsConfig(), WORKSPACE_TOOLS.FILESYSTEM.WRITE_FILE))
        .requireApproval,
      false,
    );
  });

  it("wraps Databricks skill sources with the AppKit-global files cache", async () => {
    const skill = [
      "---",
      "name: cached-skill",
      "description: Cached skill",
      "---",
      "Use the cached skill.",
    ].join("\n");
    let listCalls = 0;
    let exportCalls = 0;
    const imports: string[] = [];
    const api = await startWorkspaceApi(async (request) => {
      const url = new URL(request.url);
      const path = url.searchParams.get("path") ?? "";
      if (url.pathname.endsWith("/workspace/import")) {
        const body = (await request.json()) as { path?: string };
        if (body.path) imports.push(body.path);
        return Response.json({});
      }
      if (url.pathname.endsWith("/workspace/get-status")) {
        if (path.endsWith("SKILL.md") && !path.includes("/cached-skill/")) {
          return Response.json(
            { error_code: "RESOURCE_DOES_NOT_EXIST", message: "not found" },
            { status: 404 },
          );
        }
        return Response.json({
          path,
          object_type: path.endsWith("SKILL.md") ? "NOTEBOOK" : "DIRECTORY",
          modified_at: 1,
        });
      }
      if (url.pathname.endsWith("/workspace/list")) {
        listCalls += 1;
        const objects = [];
        if (path === "/Workspace/.assistant") {
          objects.push({
            path: `${path}/skills`,
            object_type: "DIRECTORY",
            modified_at: 1,
          });
        } else if (path === "/Workspace/.assistant/skills") {
          objects.push({
            path: `${path}/cached-skill`,
            object_type: "DIRECTORY",
            modified_at: 1,
          });
        } else if (path === "/Workspace/.assistant/skills/cached-skill") {
          objects.push({
            path: `${path}/SKILL.md`,
            object_type: "FILE",
            modified_at: 1,
          });
        }
        return Response.json({ objects });
      }
      if (url.pathname.endsWith("/workspace/export")) {
        exportCalls += 1;
        return Response.json({ content: Buffer.from(skill).toString("base64") });
      }
      return Response.json({});
    });
    const appkitClient = api.client;
    try {
      const values = new Map<string, CacheValue>();
      const readPolicies: Array<{ key: string; options?: FileSystemCacheReadOptions }> = [];
      const filesystemCache: FileSystemCache = {
        async read(key, load, options) {
          readPolicies.push({ key, options });
          if (values.has(key)) return values.get(key) as never;
          const value = await load();
          values.set(key, value);
          return value;
        },
        invalidate(key) {
          values.delete(key);
        },
        keys() {
          return values.keys();
        },
      };
      const scopes: unknown[] = [];
      const sources = new Map<string, object>();
      const filesCache: FilesCacheExports = {
        async forScope(scope) {
          scopes.push(scope);
          return filesystemCache;
        },
        async forFileSystem(scope, identity, load) {
          const key = JSON.stringify([scope, identity]);
          const existing = sources.get(key);
          if (existing) return existing as Awaited<ReturnType<typeof load>>;
          const source = await load();
          sources.set(key, source);
          return source;
        },
        async flush() {},
      };
      const workspace = databricksWorkspace({
        sandbox: false,
        pluginContext: {
          getPlugins: () =>
            new Map([
              [
                "files-cache",
                {
                  exports: () => filesCache,
                },
              ],
            ]),
        },
      });
      const requestContext = new RequestContext();
      requestContext.set(DATABRICKS_OAUTH_SCOPES_KEY, ["workspace.workspace"]);
      requestContext.set(MASTRA_USER_EMAIL_KEY, "user@example.com");
      requestContext.set(MASTRA_USER_KEY, {
        id: "user-1",
        executionContext: { client: appkitClient },
      });
      const filesystem = await workspace.resolveFilesystem({ requestContext });
      assert.ok(filesystem);

      const organizationMount = (await filesystem.readdir("/Workspace")).find(
        ({ name }) => name === ".assistant",
      );
      assert.equal(organizationMount?.mount?.displayName, undefined);
      assert.equal(organizationMount?.mount?.description, undefined);
      const personalMount = (await filesystem.readdir("/Workspace/Users")).find(
        ({ name }) => name === "user@example.com",
      );
      assert.equal(personalMount?.mount?.displayName, undefined);
      assert.equal(personalMount?.mount?.description, undefined);
      await filesystem.writeFile("/Workspace/.assistant/note.txt", "approved elsewhere");
      assert.deepEqual(imports, ["/Workspace/.assistant/note.txt"]);
      await filesystem.readdir("/Workspace/.assistant");
      await filesystem.readdir("/Workspace/.assistant");
      assert.equal(listCalls, 1);
      const regularReadCalls = exportCalls;
      await filesystem.readFile("/Workspace/.assistant/note.txt", { encoding: "utf8" });
      await filesystem.readFile("/Workspace/.assistant/note.txt", { encoding: "utf8" });
      assert.equal(exportCalls, regularReadCalls + 2);
      const skillReadCalls = exportCalls;
      await filesystem.readFile("/Workspace/.assistant/skills/cached-skill/SKILL.md", {
        encoding: "utf8",
      });
      await filesystem.readFile("/Workspace/.assistant/skills/cached-skill/SKILL.md", {
        encoding: "utf8",
      });
      assert.equal(exportCalls, skillReadCalls + 1);
      assert.ok(
        readPolicies.some(
          ({ key, options }) =>
            key.endsWith("_/Workspace/.assistant/skills/cached-skill/SKILL.md") &&
            options?.ttlMs === 900_000 &&
            options.refreshAfterWriteMs === 300_000 &&
            options.activeWindowMs === 600_000 &&
            options.persist === true,
        ),
      );
      const nextRequestContext = new RequestContext();
      nextRequestContext.set(DATABRICKS_OAUTH_SCOPES_KEY, ["workspace.workspace"]);
      nextRequestContext.set(MASTRA_USER_EMAIL_KEY, "user@example.com");
      nextRequestContext.set(MASTRA_USER_KEY, {
        id: "user-1",
        executionContext: { client: appkitClient },
      });
      assert.equal(
        await workspace.resolveFilesystem({ requestContext: nextRequestContext }),
        filesystem,
      );
      const firstSkills = await resolveWorkspaceSkills(workspace, requestContext);
      assert.deepEqual(
        (await firstSkills.list()).map(({ name }) => name),
        ["cached-skill"],
      );
      const firstExportCalls = exportCalls;
      const nextSkills = await resolveWorkspaceSkills(workspace, nextRequestContext);
      assert.deepEqual(
        (await nextSkills.list()).map(({ name }) => name),
        ["cached-skill"],
      );
      assert.equal(exportCalls, firstExportCalls);
      assert.ok(scopes.length >= 2);
      for (const scope of scopes) {
        assert.deepEqual(scope, { host: String(api.host), userKey: "user-1" });
      }

      values.clear();
      listCalls = 0;
      exportCalls = 0;
      const filteredWorkspace = databricksWorkspace({
        assistantPaths: false,
        sandbox: false,
        cache: {
          operations: "readFile",
          paths: "/Workspace/.assistant/note.txt",
        },
        paths: [
          {
            path: "/Workspace/.assistant",
            writable: true,
            createRoot: false,
          },
        ],
        pluginContext: {
          getPlugins: () =>
            new Map([
              [
                "files-cache",
                {
                  exports: () => filesCache,
                },
              ],
            ]),
        },
      });
      const filteredContext = new RequestContext();
      filteredContext.set(DATABRICKS_OAUTH_SCOPES_KEY, ["workspace.workspace"]);
      filteredContext.set(MASTRA_USER_EMAIL_KEY, "user@example.com");
      filteredContext.set(MASTRA_USER_KEY, {
        id: "user-2",
        executionContext: { client: appkitClient },
      });
      const filteredFilesystem = await filteredWorkspace.resolveFilesystem({
        requestContext: filteredContext,
      });
      assert.ok(filteredFilesystem);
      const listBaseline = listCalls;
      await filteredFilesystem.readdir("/Workspace/.assistant");
      await filteredFilesystem.readdir("/Workspace/.assistant");
      assert.equal(listCalls, listBaseline + 2);
      const filteredReadBaseline = exportCalls;
      await filteredFilesystem.readFile("/Workspace/.assistant/note.txt", { encoding: "utf8" });
      await filteredFilesystem.readFile("/Workspace/.assistant/note.txt", { encoding: "utf8" });
      assert.equal(exportCalls, filteredReadBaseline + 1);
      const uncachedReadBaseline = exportCalls;
      await filteredFilesystem.readFile("/Workspace/.assistant/other.txt", { encoding: "utf8" });
      await filteredFilesystem.readFile("/Workspace/.assistant/other.txt", { encoding: "utf8" });
      assert.equal(exportCalls, uncachedReadBaseline + 2);
    } finally {
      await api.close();
    }
  });

  it("lets native Mastra workspace tool configuration override approval defaults", async () => {
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      tools: {
        requireApproval: false,
        [WORKSPACE_TOOLS.FILESYSTEM.DELETE]: { requireApproval: true },
      },
    });

    assert.equal(workspace.getToolsConfig()?.requireApproval, false);
    assert.equal(
      workspace.getToolsConfig()?.[WORKSPACE_TOOLS.FILESYSTEM.READ_FILE]?.requireApproval,
      undefined,
    );
    assert.equal(
      workspace.getToolsConfig()?.[WORKSPACE_TOOLS.FILESYSTEM.DELETE]?.requireApproval,
      true,
    );
    assert.equal(
      (await resolveToolConfig(workspace.getToolsConfig(), WORKSPACE_TOOLS.FILESYSTEM.READ_FILE))
        .requireApproval,
      false,
    );
    assert.equal(
      (await resolveToolConfig(workspace.getToolsConfig(), WORKSPACE_TOOLS.FILESYSTEM.DELETE))
        .requireApproval,
      true,
    );
  });

  it("enables workspace tools without approval by default", async () => {
    const workspace = databricksWorkspace({ assistantPaths: false });
    const defaultTools = [
      WORKSPACE_TOOLS.FILESYSTEM.READ_FILE,
      WORKSPACE_TOOLS.FILESYSTEM.WRITE_FILE,
      WORKSPACE_TOOLS.FILESYSTEM.EDIT_FILE,
      WORKSPACE_TOOLS.FILESYSTEM.AST_EDIT,
      WORKSPACE_TOOLS.FILESYSTEM.DELETE,
      WORKSPACE_TOOLS.FILESYSTEM.MKDIR,
      WORKSPACE_TOOLS.SANDBOX.EXECUTE_COMMAND,
    ] as const;

    assert.equal(workspace.getToolsConfig()?.enabled, true);
    assert.equal(workspace.getToolsConfig()?.requireApproval, false);
    for (const tool of defaultTools) {
      const config = await resolveToolConfig(workspace.getToolsConfig(), tool);
      assert.equal(config.enabled, true);
      assert.equal(config.requireApproval, false);
    }
  });
});

describe("agent workspace selection", () => {
  it("uses durable agents by default with an explicit opt-out", async () => {
    const durable = await buildAgents({
      config: { agents: { analyst: { instructions: "Answer directly." } } },
      context: undefined,
      log: logger("test/agents"),
    });
    const attached = await buildAgents({
      config: {
        backgroundTurns: false,
        agents: { analyst: { instructions: "Answer directly." } },
      },
      context: undefined,
      log: logger("test/agents"),
    });

    assert.equal(isDurableAgent(durable.agents.analyst), true);
    assert.equal(isDurableAgent(attached.agents.analyst), false);
    assert.equal(backgroundTurnsAvailable(durable.agents), true);
    assert.equal(backgroundTurnsAvailable(attached.agents), false);
  });

  it("registers plain agents when background turns are disabled", async () => {
    const storageOff = await buildAgents({
      config: {
        storage: false,
        backgroundTurns: false,
        agents: { analyst: { instructions: "Answer directly." } },
      },
      context: undefined,
      log: logger("test/agents"),
    });

    assert.equal(isDurableAgent(storageOff.agents.analyst), false);
    assert.equal(backgroundTurnsAvailable(storageOff.agents), false);
  });

  it("reports background turns only when every agent is durable", async () => {
    const mixed = await buildAgents({
      config: {
        agents: {
          durable: { instructions: "Answer directly." },
          attached: { instructions: "Answer directly.", backgroundTurns: false },
        },
      },
      context: undefined,
      log: logger("test/agents"),
    });

    assert.equal(isDurableAgent(mixed.agents.durable), true);
    assert.equal(isDurableAgent(mixed.agents.attached), false);
    assert.equal(backgroundTurnsAvailable(mixed.agents), false);
    assert.equal(backgroundTurnsAvailable({}), false);
  });

  it("tells agents to batch independent tool calls", async () => {
    const built = await buildAgents({
      config: {
        agents: {
          analyst: {
            instructions: "Answer directly.",
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });

    const instructions = await built.agents.analyst?.getInstructions();
    assert.ok(typeof instructions === "string");
    assert.match(instructions, /call multiple tools in the same turn/i);
    assert.match(instructions, /later input depends on an earlier result/i);
  });

  it("advertises native streaming tools before keyword search and loads their exact catalog names", async () => {
    const inputSchema = z.strictObject({
      name: z.string().min(1).describe("Canonical deck name validation stays deferred."),
    });
    const createDeck = createTool({
      id: "presentation__deck_create",
      description: "Create a new presentation from a blank slide or a saved template.",
      inputSchema,
      mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } },
      execute: async ({ name }) => ({ name }),
    });
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        agents: {
          analyst: {
            instructions: "Create presentations.",
            tools: { deck_create: createDeck },
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });
    const agent = built.agents.analyst!;
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_THREAD_ID_KEY, "discovery-thread");
    const result = await nativeToolSearchStep(agent, requestContext);
    const advertised = JSON.stringify(result.messageList.getSystemMessages());
    assert.match(advertised, /presentation__deck_create/);
    assert.match(advertised, /Create a new presentation/);
    assert.doesNotMatch(advertised, /Canonical deck name validation/);
    assert.equal(Object.hasOwn(result.tools, createDeck.id), false);
    const search = result.tools.search_tools;
    const found = await search.execute?.({ query: createDeck.id }, { requestContext } as never);
    assert.ok(found && "results" in found);
    assert.equal(found.results[0]?.name, createDeck.id);
    assert.equal(found.loaded, undefined);
    assert.doesNotMatch(JSON.stringify(found), /Canonical deck name validation/);
    assert.ok(result.tools.load_tool?.execute);
    const loaded = await result.tools.load_tool.execute({ toolName: createDeck.id }, {
      requestContext,
    } as never);
    assert.ok(loaded && "success" in loaded);
    assert.equal(loaded.success, true);
    const next = await nativeToolSearchStep(agent, requestContext);
    const loadedTools: Record<string, Pick<Tool, "id" | "inputSchema"> | undefined> = next.tools;
    const selected = loadedTools[createDeck.id];
    assert.ok(selected);
    assert.equal(selected.inputSchema, inputSchema);
    assert.equal(inputSchema.safeParse({ name: "Apple" }).success, true);
    assert.equal(inputSchema.safeParse({ name: "" }).success, false);
    assert.equal(inputSchema.safeParse({ name: "Apple", unexpected: true }).success, false);
    const instructions = await agent.getInstructions({ requestContext });
    assert.ok(typeof instructions === "string");
    assert.doesNotMatch(instructions, /external_presentation__deck_create/);
  });

  for (const limit of [undefined, 2]) {
    it(`uses ${limit ?? 10} native search results ${limit === undefined ? "by default" : "when explicitly configured"}`, async () => {
      const tools = Object.fromEntries(
        Array.from({ length: 12 }, (_, index) => {
          const id = `inventory_${index}`;
          return [
            id,
            createTool({
              id,
              description: "Inspect inventory.",
              inputSchema: z.object({}),
              execute: async () => id,
            }),
          ];
        }),
      );
      const built = await buildAgents({
        config: {
          backgroundTurns: false,
          codeMode: "quickjs",
          ...(limit === undefined ? {} : { toolSearch: { topK: limit } }),
          agents: { analyst: { instructions: "Inspect inventory.", tools } },
          styleInstructions: false,
        },
        context: undefined,
        log: logger("test/agents"),
      });
      const requestContext = new RequestContext();
      const step = await nativeToolSearchStep(built.agents.analyst!, requestContext);
      const found = await step.tools.search_tools.execute?.({ query: "inventory" }, {
        requestContext,
      } as never);
      assert.ok(found && "results" in found);
      assert.equal(found.results.length, limit ?? 10);
    });
  }

  it("exposes all request context tools through native Code Mode", async () => {
    const explicitTool = createTool({
      id: "read_url",
      description: "Read one URL.",
      inputSchema: z.object({ url: z.string() }),
      execute: async ({ url }) => url,
    });
    const ambientTool = createTool({
      id: "write_url",
      description: "Write one URL.",
      inputSchema: z.object({ url: z.string() }),
      execute: async ({ url }) => url,
    });
    const workspace = databricksWorkspace({ assistantPaths: false });
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "auto",
        tools: { write_url: ambientTool },
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: { read_url: explicitTool },
            workspace,
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });

    const requestContext = new RequestContext();
    const instructions = await built.agents.analyst?.getInstructions({ requestContext });
    const tools = await built.agents.analyst?.listTools({ requestContext });

    assert.ok(typeof instructions === "string");
    assert.equal(typeof tools, "object");
    assert.match(instructions, /external_read_url/);
    assert.match(instructions, /external_write_url/);
    assert.match(instructions, /external_render_data/);
    assert.match(instructions, /external_summarize/);
    assert.match(instructions, /external_mastra_workspace_list_files/);
    assert.match(instructions, /external_mastra_workspace_read_file/);
    assert.match(
      instructions,
      /Exclude that first line before calculating content character counts/,
    );
    assert.match(instructions, /Use search_tools to find relevant tools/);
    assert.match(instructions, /Call load_tool with an exact catalog toolName/);
    assert.match(
      instructions,
      /external_\* function declarations above exist only inside execute_typescript code/,
    );
    assert.match(instructions, /not direct tool names or load_tool aliases/);
    assert.match(
      instructions,
      /wait for a successful load, then call that exact name without adding a prefix/,
    );
    assert.match(instructions, /Deferred discovery withholds execute_typescript too/);
    assert.match(instructions, /Do not call execute_typescript before that load step/);
    assert.match(instructions, /Never use execute_typescript merely to wrap a single tool call/);
    assert.match(instructions, /Keep dependent calls as direct sequential tool calls/);
    assert.match(instructions, /A single await, return, argument construction, or try\/catch/);
    assert.ok(
      instructions.indexOf("Tool routing:") > instructions.indexOf("# Code Mode"),
      "hybrid routing guidance must follow Mastra's Code Mode contract",
    );
    assert.ok(tools && "execute_typescript" in tools);
    assert.ok(await built.agents.analyst?.resolveProcessorById("tool-search"));
    const firstStep = await nativeToolSearchStep(built.agents.analyst!, requestContext);
    assert.equal(Object.hasOwn(firstStep.tools, "execute_typescript"), false);
    assert.ok(firstStep.tools.load_tool?.execute);
    const loadedCodeMode = await firstStep.tools.load_tool.execute(
      { toolName: "execute_typescript" },
      { requestContext } as never,
    );
    assert.ok(loadedCodeMode && "success" in loadedCodeMode);
    assert.equal(loadedCodeMode.success, true);
    assert.equal(await built.agents.analyst?.getWorkspace(), workspace);
  });

  it("builds native Code Mode from request-resolved tools", async () => {
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools:
              () =>
              ({ requestContext }) => {
                const scope = requestContext.get("scope") as string;
                return {
                  [`scoped_${scope}`]: createTool({
                    id: `scoped_${scope}`,
                    description: `Return ${scope}`,
                    inputSchema: z.object({}),
                    execute: async () => scope,
                  }),
                };
              },
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });

    const alphaContext = new RequestContext();
    alphaContext.set("scope", "alpha");
    const alphaInstructions = await built.agents.analyst?.getInstructions({
      requestContext: alphaContext,
    });
    const alphaTools = await built.agents.analyst?.listTools({ requestContext: alphaContext });

    assert.ok(typeof alphaInstructions === "string");
    assert.match(alphaInstructions, /external_scoped_alpha/);
    assert.doesNotMatch(alphaInstructions, /external_scoped_beta/);
    assert.ok(alphaTools && "scoped_alpha" in alphaTools);
    const codeModeTool = alphaTools?.execute_typescript;
    assert.ok(codeModeTool && "execute" in codeModeTool);
    const result = await codeModeTool.execute?.(
      { code: "return await external_scoped_alpha({});" },
      {
        requestContext: alphaContext,
        observe: {
          span: (_name: string, execute: () => unknown) => execute(),
          log: () => undefined,
        },
      } as never,
    );
    assert.deepEqual(result, { success: true, result: "alpha", logs: [] });

    const betaContext = new RequestContext();
    betaContext.set("scope", "beta");
    const betaTools = await built.agents.analyst?.listTools({ requestContext: betaContext });
    assert.ok(betaTools && "scoped_beta" in betaTools);
    assert.ok(!("scoped_alpha" in betaTools));
  });

  it("keeps request-resolved approval tools direct and out of Code Mode stubs and dispatch", async () => {
    let writes = 0;
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: () => () => ({
              inspect_saved_deck: createTool({
                id: "inspect_saved_deck",
                description: "Inspect the saved deck.",
                inputSchema: z.object({}),
                execute: async () => "saved",
              }),
              replace_slide: createTool({
                id: "replace_slide",
                description: "Replace a saved slide.",
                inputSchema: z.object({ slideId: z.string() }),
                requireApproval: true,
                execute: async ({ slideId }) => {
                  writes += 1;
                  return slideId;
                },
              }),
            }),
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });
    const requestContext = new RequestContext();
    const instructions = await built.agents.analyst?.getInstructions({ requestContext });
    const tools = await built.agents.analyst?.listTools({ requestContext });

    assert.ok(typeof instructions === "string");
    assert.match(instructions, /external_inspect_saved_deck/);
    assert.doesNotMatch(instructions, /external_replace_slide/);
    assert.match(instructions, /Approval-gated tools are intentionally direct-only/);
    assert.ok(tools?.replace_slide);

    const codeModeTool = tools?.execute_typescript;
    assert.ok(codeModeTool && "execute" in codeModeTool);
    const result = await codeModeTool.execute?.(
      { code: "return await external_replace_slide({ slideId: 'title' });" },
      {
        requestContext,
        observe: {
          span: (_name: string, execute: () => unknown) => execute(),
          log: () => undefined,
        },
      } as never,
    );
    assert.ok(result && typeof result === "object" && "success" in result);
    assert.equal(result.success, false);
    assert.equal(writes, 0);
  });

  it("automatically keeps streaming tools direct and out of Code Mode stubs and dispatch", async () => {
    let generated = 0;
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: {
              generate_brand: createTool({
                id: "streaming_generation",
                description: "Generate with native progress.",
                inputSchema: z.object({}),
                mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } },
                execute: async () => {
                  generated += 1;
                  return "generated";
                },
              }),
              read_fact: createTool({
                id: "read_fact",
                description: "Read a short fact.",
                inputSchema: z.object({}),
                execute: async () => "fact",
              }),
            },
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });
    const requestContext = new RequestContext();
    const instructions = await built.agents.analyst?.getInstructions({ requestContext });
    assert.ok(typeof instructions === "string");
    assert.match(instructions, /external_read_fact/);
    assert.doesNotMatch(instructions, /external_generate_brand|external_streaming_generation/);
    assert.match(instructions, /Never use execute_typescript merely to wrap a single tool call/);
    const tools = await built.agents.analyst?.listTools({ requestContext });
    assert.ok(tools?.generate_brand);
    const codeModeTool = tools?.execute_typescript;
    assert.ok(codeModeTool && "execute" in codeModeTool);
    const result = await codeModeTool.execute?.(
      { code: "return await external_streaming_generation({});" },
      {
        requestContext,
        observe: {
          span: (_name: string, execute: () => unknown) => execute(),
          log: () => undefined,
        },
      } as never,
    );
    assert.ok(result && typeof result === "object" && "success" in result);
    assert.equal(result.success, false);
    assert.equal(generated, 0);
    const direct = tools.generate_brand;
    assert.ok(direct && "execute" in direct);
    assert.equal(await direct.execute?.({}, { requestContext } as never), "generated");
    assert.equal(generated, 1);
  });

  it("keeps oversized schemas direct-only and bounds generated Code Mode instructions", async () => {
    const largeEnum = Array.from(
      { length: 600 },
      (_, index) => `choice_${index}_${"x".repeat(50)}`,
    ) as [string, ...string[]];
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: {
              compact_read: createTool({
                id: "compact_read",
                description: "Read a compact value.",
                inputSchema: z.object({}),
                execute: async () => "compact",
              }),
              oversized_write: createTool({
                id: "oversized_write",
                description: "Write a value with a very large direct schema.",
                inputSchema: z.object({ choice: z.enum(largeEnum) }),
                execute: async (input) => input,
              }),
            },
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });
    const requestContext = new RequestContext();
    const instructions = await built.agents.analyst?.getInstructions({ requestContext });
    const tools = await built.agents.analyst?.listTools({ requestContext });
    assert.ok(typeof instructions === "string");
    assert.match(instructions, /external_compact_read/);
    assert.doesNotMatch(instructions, /external_oversized_write/);
    assert.match(instructions, /declarations too large for the Code Mode instruction budget/);
    assert.ok(instructions.length < CODE_MODE_INSTRUCTION_CHARACTER_BUDGET + 10_000);
    assert.ok(tools?.oversized_write);
  });

  it("detects streaming metadata after native AppKit discovery and toolkit renaming", async () => {
    class ProgressPlugin extends ToolRegistryPlugin {
      protected readonly toolRegistry = {
        generate: Object.assign(
          defineTool({
            description: "Generate with progress.",
            schema: z.strictObject({}),
            execute: async () => "generated",
          }),
          { mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } } },
        ),
        inspect: defineTool({
          description: "Inspect a saved result.",
          schema: z.strictObject({}),
          execute: async () => "saved",
        }),
      };
    }
    const plugin = new ProgressPlugin({});
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: (plugins) =>
              plugins.progress!.toolkit({
                rename: { generate: "renamed_stream", inspect: "inspect_result" },
              }),
          },
        },
        styleInstructions: false,
      },
      context: { getPlugins: () => new Map([["progress", plugin]]) },
      log: logger("test/agents"),
    });
    const requestContext = new RequestContext();
    const tools = await built.agents.analyst!.listTools({ requestContext });
    assert.ok(tools.renamed_stream);
    const instructions = await built.agents.analyst!.getInstructions({ requestContext });
    assert.ok(typeof instructions === "string");
    assert.match(instructions, /external_.*inspect/);
    assert.doesNotMatch(instructions, /external_.*(?:generate|renamed_stream)/);
    const direct = tools.renamed_stream;
    assert.ok("execute" in direct);
    assert.equal(await direct.execute?.({}, { requestContext } as never), "generated");
  });

  it("executes native Code Mode without using the workspace command sandbox", async () => {
    const workspace = databricksWorkspace({
      assistantPaths: false,
    });
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: { transport: "quickjs", timeout: 30_000 },
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: {
              read_url: createTool({
                id: "read_url",
                description: "Read one URL.",
                inputSchema: z.object({ url: z.string() }),
                execute: async ({ url }) => ({ url, characters: url.length }),
              }),
            },
            workspace,
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });

    const requestContext = new RequestContext();
    const instructions = await built.agents.analyst?.getInstructions({ requestContext });
    const tools = await built.agents.analyst?.listTools({ requestContext });

    assert.ok(typeof instructions === "string");
    assert.match(instructions, /external_read_url/);
    assert.ok(tools && "execute_typescript" in tools);
    assert.ok(
      (await workspace.resolveSandbox({ requestContext: new RequestContext() })) instanceof
        MontySandbox,
    );

    const codeModeTool = tools.execute_typescript;
    assert.equal(typeof codeModeTool, "object");
    assert.ok(codeModeTool && "execute" in codeModeTool);
    const result = await codeModeTool.execute?.(
      {
        code: "return await external_read_url({ url: 'https://example.com' });",
      },
      {
        requestContext,
        workspace,
        observe: {
          span: (_name: string, execute: () => unknown) => execute(),
          log: () => undefined,
        },
      } as never,
    );

    assert.deepEqual(result, {
      success: true,
      result: { url: "https://example.com", characters: 19 },
      logs: [],
    });
  });

  it("runs independent inherited tools concurrently through QuickJS", async () => {
    let active = 0;
    let peak = 0;
    const delayedTool = (id: string) =>
      createTool({
        id,
        description: `Run ${id}.`,
        inputSchema: z.object({ value: z.string() }),
        execute: async ({ value }) => {
          active += 1;
          peak = Math.max(peak, active);
          await new Promise((resolve) => setTimeout(resolve, 20));
          active -= 1;
          return `${id}:${value}`;
        },
      });
    const workspace = databricksWorkspace({ assistantPaths: false });
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: {
              first: delayedTool("first"),
              second: delayedTool("second"),
            },
            workspace,
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });
    const requestContext = new RequestContext();
    const tools = await built.agents.analyst?.listTools({ requestContext });
    const codeModeTool = tools?.execute_typescript;
    assert.ok(codeModeTool && "execute" in codeModeTool);

    const result = await codeModeTool.execute?.(
      {
        code: [
          "const [first, second] = await Promise.all([",
          "  external_first({ value: 'a' }),",
          "  external_second({ value: 'b' }),",
          "]);",
          "return { first, second };",
        ].join("\n"),
      },
      {
        requestContext,
        workspace,
        observe: {
          span: (_name: string, execute: () => unknown) => execute(),
          log: () => undefined,
        },
      } as never,
    );

    assert.equal(peak, 2);
    assert.deepEqual(result, {
      success: true,
      result: { first: "first:a", second: "second:b" },
      logs: [],
    });
  });

  it("executes native workspace list and read tools entirely through Code Mode", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-code-mode-"));
    await writeFile(join(root, "alpha.txt"), "alpha");
    await writeFile(join(root, "bravo.txt"), "bravo!");
    const workspace = new Workspace({
      filesystem: new LocalFilesystem({ basePath: root }),
    });
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        agents: {
          analyst: {
            instructions: "Answer directly.",
            workspace,
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });

    try {
      const requestContext = new RequestContext();
      const tools = await built.agents.analyst?.listTools({ requestContext });
      const codeModeTool = tools?.execute_typescript;
      assert.ok(codeModeTool && "execute" in codeModeTool);
      const result = await codeModeTool.execute?.(
        {
          code: [
            "const listed = await external_mastra_workspace_list_files({ path: '.' });",
            "const files = ['alpha.txt', 'bravo.txt'].filter((path) => listed.includes(path));",
            "const counts = [];",
            "for (const path of files) {",
            "  const content = await external_mastra_workspace_read_file({ path, showLineNumbers: false });",
            "  counts.push({ path, characters: content.slice(content.indexOf('\\n') + 1).length });",
            "}",
            "return counts;",
          ].join("\n"),
        },
        {
          requestContext,
          workspace,
          observe: {
            span: (_name: string, execute: () => unknown) => execute(),
            log: () => undefined,
          },
        } as never,
      );

      assert.deepEqual(result, {
        success: true,
        result: [
          { path: "alpha.txt", characters: 5 },
          { path: "bravo.txt", characters: 6 },
        ],
        logs: [],
      });
    } finally {
      await workspace.destroy();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("regenerates Code Mode when request-scoped workspace tools change", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-dynamic-code-mode-"));
    const workspace = new Workspace({
      filesystem: new LocalFilesystem({ basePath: root }),
      tools: {
        [WORKSPACE_TOOLS.FILESYSTEM.READ_FILE]: {
          enabled: ({ requestContext }) => requestContext.allowRead === true,
        },
      },
    });
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        agents: {
          analyst: {
            instructions: "Answer directly.",
            workspace,
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });

    try {
      const denied = new RequestContext();
      denied.set("allowRead", false);
      const allowed = new RequestContext();
      allowed.set("allowRead", true);
      const deniedInstructions = await built.agents.analyst?.getInstructions({
        requestContext: denied,
      });
      const allowedInstructions = await built.agents.analyst?.getInstructions({
        requestContext: allowed,
      });

      assert.ok(typeof deniedInstructions === "string");
      assert.ok(typeof allowedInstructions === "string");
      assert.doesNotMatch(deniedInstructions, /external_mastra_workspace_read_file/);
      assert.match(allowedInstructions, /external_mastra_workspace_read_file/);
    } finally {
      await workspace.destroy();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("leaves native Code Mode disabled when omitted", async () => {
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: {
              read_url: createTool({
                id: "read_url",
                description: "Read one URL.",
                inputSchema: z.object({ url: z.string() }),
                execute: async ({ url }) => url,
              }),
            },
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });

    const instructions = await built.agents.analyst?.getInstructions();
    const tools = built.agents.analyst?.__getOverridableFields().tools;

    assert.ok(typeof instructions === "string");
    assert.doesNotMatch(instructions, /external_read_url/);
    assert.ok(tools && !("execute_typescript" in tools));
  });

  it("allows native Code Mode to be disabled explicitly", async () => {
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: false,
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: {
              read_url: createTool({
                id: "read_url",
                description: "Read one URL.",
                inputSchema: z.object({ url: z.string() }),
                execute: async ({ url }) => url,
              }),
            },
            workspace: databricksWorkspace({
              assistantPaths: false,
              sandbox: new MontySandbox(),
            }),
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });

    const instructions = await built.agents.analyst?.getInstructions();
    const tools = built.agents.analyst?.__getOverridableFields().tools;

    assert.ok(typeof instructions === "string");
    assert.doesNotMatch(instructions, /external_read_url/);
    assert.ok(tools && !("execute_typescript" in tools));
  });

  it("isolates one agent from ambient tools, workspaces, and Code Mode", async () => {
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        codeMode: "quickjs",
        tools: {
          ambient_tool: createTool({
            id: "ambient_tool",
            description: "Ambient tool.",
            inputSchema: z.object({}),
            execute: async () => "ambient",
          }),
        },
        agents: {
          comparison: {
            instructions: "Answer directly.",
            ambientTools: false,
            codeMode: false,
            workspace: () => undefined,
          },
        },
        styleInstructions: false,
      },
      context: undefined,
      log: logger("test/agents"),
    });

    const agent = built.agents.comparison;
    const tools = await agent?.listTools();
    const instructions = await agent?.getInstructions();
    assert.deepEqual(tools, {});
    assert.equal(await agent?.getWorkspace(), undefined);
    assert.ok(typeof instructions === "string");
    assert.doesNotMatch(instructions, /Code Mode|ambient_tool|render_data|summarize/);
  });

  it("binds an explicit Databricks workspace to the AppKit plugin context", async () => {
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      tools: { requireApproval: false },
    });
    const built = await buildAgents({
      config: {
        agents: {
          analyst: {
            instructions: "Answer directly.",
            workspace,
          },
        },
      },
      context: { getPlugins: () => new Map() },
      log: logger("test/agents"),
    });

    const bound = await built.agents.analyst?.getWorkspace();
    assert.ok(bound);
    assert.notEqual(bound, workspace);
    assert.equal(bound.getToolsConfig()?.requireApproval, false);
  });

  it("preserves an explicit workspace resolver opt-out", async () => {
    const built = await buildAgents({
      config: {
        agents: {
          analyst: {
            instructions: "Answer directly.",
            workspace: () => undefined,
          },
        },
      },
      context: undefined,
      log: logger("test/agents"),
    });

    assert.equal(await built.agents.analyst?.getWorkspace(), undefined);
  });

  it("forwards Mastra's native conditional approval gate", async () => {
    const requireToolApproval = async () => false;
    const built = await buildAgents({
      config: {
        agents: {
          analyst: {
            instructions: "Answer directly.",
            requireToolApproval,
          },
        },
      },
      context: undefined,
      log: logger("test/agents"),
    });

    const options = await built.agents.analyst?.getDefaultOptions();
    assert.equal(options?.requireToolApproval, requireToolApproval);
  });

  it("uses Mastra's native on-demand skill discovery by default", async () => {
    const built = await buildAgents({
      config: {},
      context: undefined,
      log: logger("test/agents"),
    });

    const processors = await built.agents[built.defaultAgentId]?.listConfiguredInputProcessors();
    assert.ok(
      processors?.some((processor) => "id" in processor && processor.id === "skill-search"),
    );
    const discoveryIndex = processors?.findIndex(
      (processor) => "id" in processor && processor.id === "skill-discovery-progress",
    );
    const searchIndex = processors?.findIndex(
      (processor) => "id" in processor && processor.id === "skill-search",
    );
    assert.ok(discoveryIndex !== undefined && discoveryIndex >= 0);
    assert.equal(searchIndex, discoveryIndex + 1);
    const renderDataFilter = processors?.find(
      (processor) => "id" in processor && processor.id === "tool-call-filter",
    );
    assert.ok(renderDataFilter);
    assert.deepEqual((renderDataFilter as unknown as { exclude: unknown }).exclude, [
      "render_data",
    ]);
  });

  it("passes local memory skills as standard agent-level skills", async () => {
    const built = await buildAgents({
      config: {},
      context: undefined,
      log: logger("test/agents"),
      standardSkills: [
        createSkill({
          name: "dbx-tools",
          description: "Use dbx tools.",
          instructions: "Follow dbx tools guidance.",
        }),
      ],
      excludedWorkspaceSkillNames: ["dbx-tools"],
    });

    const tools = await built.agents[built.defaultAgentId]!.listTools();
    assert.ok("skill" in tools);
    assert.ok("skill_search" in tools);
    assert.ok("skill_read" in tools);
    const processors = await built.agents[built.defaultAgentId]!.listConfiguredInputProcessors();
    assert.ok(processors.some((processor) => "id" in processor && processor.id === "skill-search"));
  });

  it("keeps default workspace skills out of eager agent tool collection", async () => {
    const built = await buildAgents({
      config: { backgroundTurns: false },
      context: undefined,
      log: logger("test/agents"),
    });

    const agent = built.agents[built.defaultAgentId];
    const workspace = await agent?.getWorkspace();
    assert.ok(workspace);
    assert.equal(workspace.skills, undefined);

    const tools = await agent?.listTools();
    assert.ok(tools);
    assert.ok(!("skill" in tools));
    assert.ok(!("skill_search" in tools));
    assert.ok(!("skill_read" in tools));

    const processors = await agent?.listConfiguredInputProcessors();
    const skillSearch = processors?.find(
      (processor) => "id" in processor && processor.id === "skill-search",
    );
    assert.ok(skillSearch);
    const processorWorkspace = (skillSearch as unknown as { workspace: Workspace }).workspace;
    assert.ok(processorWorkspace.skills);
  });

  it("can disable standard skill search while retaining activation and read", async () => {
    const built = await buildAgents({
      config: { skillTools: { search: false } },
      context: undefined,
      log: logger("test/agents"),
      standardSkills: [
        createSkill({
          name: "databricks-core",
          description: "Use Databricks tools.",
          instructions: "Follow Databricks guidance.",
        }),
      ],
    });

    const tools = await built.agents[built.defaultAgentId]!.listTools();
    assert.ok("skill" in tools);
    assert.ok(!("skill_search" in tools));
    assert.ok("skill_read" in tools);
  });

  it("can disable Mastra's skill search processor explicitly", async () => {
    const built = await buildAgents({
      config: { backgroundTurns: false, workspaceSkills: false },
      context: undefined,
      log: logger("test/agents"),
    });

    const agent = built.agents[built.defaultAgentId];
    const processors = await agent?.listConfiguredInputProcessors();
    assert.ok(
      processors?.every(
        (processor) =>
          !("id" in processor) ||
          (processor.id !== "skill-search" && processor.id !== "skill-discovery-progress"),
      ),
    );
    const workspace = await agent?.getWorkspace();
    assert.ok(workspace);
    assert.equal(workspace.skills, undefined);
  });
});
