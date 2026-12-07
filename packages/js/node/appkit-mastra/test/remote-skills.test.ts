import { setSystemTime } from "bun:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it, mock } from "node:test";
import { clearOsPathsCache } from "@dbx-tools/fs";

import {
  AITOOLS_REFRESH_TTL_MS,
  AITOOLS_SOURCE,
  AITOOLS_SKILLS_MOUNT,
  normalizeRemoteSkillsOption,
  provisionRemoteSkills,
  type LocalSkillMount,
  type RemoteSkillsMetadata,
  type RemoteSkillsOption,
} from "../src/_remote-skills.ts";

const originalDoNotTrack = process.env.DO_NOT_TRACK;

before(() => {
  process.env.DO_NOT_TRACK = "1";
});

after(() => {
  if (originalDoNotTrack === undefined) delete process.env.DO_NOT_TRACK;
  else process.env.DO_NOT_TRACK = originalDoNotTrack;
});

async function withWorkspaceApi<T>(
  handler: (request: Request) => Response | Promise<Response>,
  run: (client: { getHost(): Promise<URL>; authenticate(): Promise<void> }) => Promise<T>,
): Promise<T> {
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
  const client = {
    getHost: async () => new URL(`http://127.0.0.1:${port}`),
    authenticate: async () => {},
  };
  try {
    return await run(client);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

function directoryRoot(mount: LocalSkillMount | undefined): string {
  assert.ok(mount && "root" in mount, "expected a directory-backed skill mount");
  return mount.root;
}

describe("normalizeRemoteSkillsOption", () => {
  it("returns undefined for missing input", () => {
    assert.equal(normalizeRemoteSkillsOption(undefined), undefined);
  });

  it("ignores empty lists received from untyped callers", () => {
    assert.equal(Reflect.apply(normalizeRemoteSkillsOption, undefined, [[]]), undefined);
    assert.equal(
      Reflect.apply(normalizeRemoteSkillsOption, undefined, [{ sources: [] }]),
      undefined,
    );
  });

  it("wraps a bare source string into a single-source bag", () => {
    const normalized = normalizeRemoteSkillsOption("owner/repo");
    assert.deepEqual(normalized, { sources: ["owner/repo"] });
  });

  it("wraps an array of sources", () => {
    const normalized = normalizeRemoteSkillsOption(["owner/repo", "https://x/skill.md"]);
    assert.deepEqual(normalized?.sources, ["owner/repo", "https://x/skill.md"]);
  });

  it("wraps a lone RemoteSkillSourceOptions object", () => {
    const normalized = normalizeRemoteSkillsOption({ source: "owner/repo", failOnError: false });
    assert.deepEqual(normalized?.sources, [{ source: "owner/repo", failOnError: false }]);
  });

  it("passes a full options bag through, normalizing sources to an array", () => {
    const normalized = normalizeRemoteSkillsOption({
      sources: "owner/repo",
      failOnError: false,
      userEmail: "user@example.com",
    });
    assert.deepEqual(normalized, {
      sources: ["owner/repo"],
      failOnError: false,
      userEmail: "user@example.com",
    });
  });

  it("accepts URL-like sources alongside the aitools constant", () => {
    const url = new URL("https://example.com/SKILL.md");
    const normalized = normalizeRemoteSkillsOption([AITOOLS_SOURCE, url, { url: "https://x/y" }]);
    assert.deepEqual(normalized?.sources, [AITOOLS_SOURCE, url, { url: "https://x/y" }]);
  });

  it("exposes aitools as a plain constant callers can spell out", () => {
    assert.equal(AITOOLS_SOURCE, "aitools");
    assert.equal(AITOOLS_SKILLS_MOUNT, "/.databricks/skills");
    assert.equal(AITOOLS_REFRESH_TTL_MS, 24 * 60 * 60 * 1000);
    assert.deepEqual(normalizeRemoteSkillsOption("aitools")?.sources, ["aitools"]);
  });

  it("serves AI Tools from the cache package through a shared memory filesystem", async () => {
    const originalFetch = globalThis.fetch;
    const ref = `test-${Date.now()}-${Math.random()}`;
    let requests = 0;
    mock.method(globalThis, "fetch", async (...[input]: Parameters<typeof globalThis.fetch>) => {
      requests += 1;
      const url = String(input);
      if (url.endsWith("/manifest.json")) {
        return new Response(
          JSON.stringify({
            skills: {
              "demo-ai-tool": { files: ["SKILL.md"], repo_dir: "skills" },
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/skills/demo-ai-tool/SKILL.md")) {
        return new Response(
          "---\nname: demo-ai-tool\ndescription: Cached AI Tool\n---\n\n# Demo\n",
          { status: 200 },
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    try {
      const options = {
        sources: [{ source: AITOOLS_SOURCE, ref }],
        client: undefined,
      } satisfies RemoteSkillsOption;
      const first = await provisionRemoteSkills(options);
      const requestCount = requests;
      const mount = first.localSkillMounts[0];
      assert.equal(mount?.mountPath, AITOOLS_SKILLS_MOUNT);
      assert.ok(mount && "filesystem" in mount);
      assert.equal(first.standardSkillMounts[0], mount);
      assert.match(
        await mount.filesystem.readFile("demo-ai-tool/SKILL.md", { encoding: "utf8" }),
        /name: demo-ai-tool/,
      );

      const second = await provisionRemoteSkills(options);
      assert.equal(requests, requestCount, "the cache package suppresses a second download");
      assert.deepEqual(second.skillNames, ["demo-ai-tool"]);
      assert.ok(second.localSkillMounts[0] && "filesystem" in second.localSkillMounts[0]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("provisionRemoteSkills failure policy", () => {
  it("returns an empty result for no configured sources", async () => {
    const result = await provisionRemoteSkills(undefined);
    assert.deepEqual(result, {
      localSkillMounts: [],
      standardSkillMounts: [],
      skillNames: [],
    });
  });

  it("throws when a non-URL source can't resolve and failOnError defaults on", async () => {
    // No `skills` CLI is guaranteed here, and a bare shorthand isn't a URL, so
    // the fetch fallback rejects. With failOnError defaulting to true, startup
    // provisioning should throw and name the offending source.
    await assert.rejects(
      () =>
        provisionRemoteSkills({ sources: ["definitely-not-a-url-shorthand"], client: undefined }),
      /definitely-not-a-url-shorthand/,
    );
  });

  it("skips an unresolvable source when failOnError is false", async () => {
    const result = await provisionRemoteSkills({
      sources: ["definitely-not-a-url-shorthand"],
      failOnError: false,
      client: undefined,
    });
    assert.deepEqual(result.localSkillMounts, []);
    assert.deepEqual(result.standardSkillMounts, []);
    assert.deepEqual(result.skillNames, []);
  });
});

/**
 * Provisioning runs at app BOOT, so the thing worth pinning is that a restart
 * does NOT re-download.
 *
 * The source is a local server, and it answers BOTH ways a source can be
 * staged: the `.well-known` index the optional `skills` CLI discovers through,
 * and a plain body for the fetch fallback used when that peer dep is absent.
 * Which one runs is a property of the environment, not of the cache, so the
 * assertions count only requests for skill CONTENT and compare skill names
 * against the first call rather than hard-coding them.
 */
describe("remote skill caching", () => {
  const now = new Date("2026-12-06T15:00:00Z");
  let server: Server;
  let source: string;
  let temp: string;
  let previousTmpdir: string | undefined;

  /** The `skills` CLI v1 discovery document, pointing at the one skill below. */
  const wellKnownIndex = JSON.stringify({
    skills: [{ name: "demo-skill", description: "A skill served for tests", files: ["SKILL.md"] }],
  });

  /** Frontmatter included because the CLI rejects a `SKILL.md` without it. */
  const skillBody =
    "---\nname: demo-skill\ndescription: A skill served for tests\n---\n\n# Cached skill\n";

  before(async () => {
    setSystemTime(now);
    server = createServer((req, res) => {
      if (req.url?.endsWith("/index.json")) {
        if (!req.url.includes("agent-skills")) {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(200, { "content-type": "application/json" }).end(wellKnownIndex);
        return;
      }
      res.writeHead(200, { "content-type": "text/markdown" }).end(skillBody);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as { port: number };
    source = `http://127.0.0.1:${port}`;

    // The provisioned tree lives under the OS temp root, which persists between
    // runs - exactly what makes the cache useful, and what would otherwise let
    // a previous run's tree decide this one's first assertion.
    temp = mkdtempSync(join(tmpdir(), "remote-skills-cache-"));
    previousTmpdir = process.env.TMPDIR;
    process.env.TMPDIR = temp;
    clearOsPathsCache();
  });

  after(async () => {
    setSystemTime();
    if (previousTmpdir === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previousTmpdir;
    clearOsPathsCache();
    rmSync(temp, { recursive: true, force: true });
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  /** The metadata document written at the root of a provisioned tree. */
  const metadataAt = (root: string): RemoteSkillsMetadata =>
    JSON.parse(readFileSync(join(root, ".metadata.json"), "utf8"));

  /**
   * When the tree at `root` was last downloaded.
   *
   * This is the signal the cases assert on rather than a count of requests to
   * the server: the `skills` CLI keeps a download cache of its own, so a server
   * that sees no request proves nothing about whether OUR cache was consulted.
   * The timestamp only moves when provisioning actually re-ran.
   */
  const downloadedAt = (root: string): string =>
    Object.values(metadataAt(root).sources)[0]!.downloadedAt;

  /** What the first boot produced, for the later cases to compare against. */
  let first: Awaited<ReturnType<typeof provisionRemoteSkills>>;

  it("downloads a source and records when it did", async () => {
    first = await provisionRemoteSkills({ sources: [source], client: undefined });
    assert.equal(first.localSkillMounts.length, 1);
    assert.match(first.localSkillMounts[0]!.mountPath, /^\/\.skills\//);
    assert.ok(first.skillNames.length > 0);

    const [entry] = Object.values(metadataAt(directoryRoot(first.localSkillMounts[0])).sources);
    assert.equal(entry?.source, source);
    assert.deepEqual(entry?.skills, first.skillNames);
    assert.equal(entry!.downloadedAt, now.toISOString());
  });

  it("reuses the provisioned tree on the next boot instead of downloading again", async () => {
    const before = downloadedAt(directoryRoot(first.localSkillMounts[0]));
    const result = await provisionRemoteSkills({ sources: [source], client: undefined });

    assert.equal(
      downloadedAt(directoryRoot(first.localSkillMounts[0])),
      before,
      "nothing re-provisioned",
    );
    // A cache hit still has to report what a download would have, or the agent
    // silently loses the skills it had on the previous boot.
    assert.deepEqual(result.skillNames, first.skillNames);
    assert.deepEqual(result.localSkillMounts, first.localSkillMounts);
  });

  it("reuses a six-day-old provisioned tree under the default policy", async () => {
    const root = directoryRoot(first.localSkillMounts[0]);
    const metadata = metadataAt(root);
    const aged = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
    for (const entry of Object.values(metadata.sources)) entry.downloadedAt = aged;
    writeFileSync(join(root, ".metadata.json"), JSON.stringify(metadata, null, 2));

    await provisionRemoteSkills({ sources: [source], client: undefined });

    assert.equal(downloadedAt(root), aged, "six-day-old record remains fresh");
  });

  it("downloads again once the recorded timestamp falls outside the window", async () => {
    const root = directoryRoot(first.localSkillMounts[0]);
    const metadata = metadataAt(root);
    const aged = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    for (const entry of Object.values(metadata.sources)) entry.downloadedAt = aged;
    writeFileSync(join(root, ".metadata.json"), JSON.stringify(metadata, null, 2));

    const result = await provisionRemoteSkills({ sources: [source], client: undefined });
    assert.notEqual(downloadedAt(root), aged, "eight-day-old record is stale");
    assert.deepEqual(result.skillNames, first.skillNames);
  });

  it("honors refreshTtlMs: 0 as download on every boot", async () => {
    const root = directoryRoot(first.localSkillMounts[0]);
    const before = downloadedAt(root);
    setSystemTime(Date.now() + 1);
    await provisionRemoteSkills({ sources: [source], client: undefined, refreshTtlMs: 0 });
    const between = downloadedAt(root);
    assert.notEqual(between, before);

    setSystemTime(Date.now() + 1);
    await provisionRemoteSkills({ sources: [{ source, refreshTtlMs: 0 }], client: undefined });
    assert.notEqual(downloadedAt(root), between, "the per-source override applies too");
  });

  it("treats a changed skill selection as a different source", async () => {
    // The selection changes what a download CONTAINS, so it belongs in the
    // cache key - otherwise a narrowed or widened `skills` list would read back
    // the previous, differently-scoped tree for a day.
    const result = await provisionRemoteSkills({
      sources: [{ source, skills: ["demo-skill"] }],
      client: undefined,
    });
    assert.notDeepEqual(result.localSkillMounts, first.localSkillMounts, "its own tree");

    const [entry] = Object.values(metadataAt(directoryRoot(result.localSkillMounts[0])).sources);
    assert.deepEqual(entry?.policy, { skills: ["demo-skill"] });
  });

  it("uses an explicit source name as the virtual mount identifier", async () => {
    const result = await provisionRemoteSkills({
      sources: [{ source, name: "shared runbooks" }],
      client: undefined,
    });

    assert.equal(result.localSkillMounts[0]?.mountPath, "/.skills/shared-runbooks");
  });

  it("re-downloads rather than failing when the record is corrupt", async () => {
    const root = directoryRoot(first.localSkillMounts[0]);
    writeFileSync(join(root, ".metadata.json"), "{ not json");

    const result = await provisionRemoteSkills({ sources: [source], client: undefined });
    assert.ok(downloadedAt(root), "an unreadable record is replaced with valid metadata");
    assert.deepEqual(result.skillNames, first.skillNames);
  });
  /**
   * The default destination (`/Workspace/.assistant/skills`) is a workspace-ADMIN
   * tree, and a Databricks App runs as a non-admin service principal. The
   * workspace API reports a path the caller may not touch as
   * `RESOURCE_DOES_NOT_EXIST`, and `mkdirs` on an existing directory succeeds even
   * then - so nothing before the first real write reveals the problem, and that
   * write would otherwise abort `setup:complete` and leave the whole agent surface 503.
   *
   * The client here is the minimum shape the write path touches: `mkdirs` accepts
   * (as the real API does) and `import` refuses the way Databricks does.
   */
  describe("destination fallback", () => {
    it("falls back to the local tree when the workspace destination refuses a write", async () => {
      const calls: string[] = [];
      const result = await withWorkspaceApi(
        async (request) => {
          calls.push(request.url);
          if (new URL(request.url).pathname.endsWith("/workspace/import")) {
            return Response.json(
              {
                error_code: "RESOURCE_DOES_NOT_EXIST",
                message: "The parent folder does not exist.",
              },
              { status: 404 },
            );
          }
          return Response.json({ object_type: "DIRECTORY", path: "/x" });
        },
        (client) =>
          provisionRemoteSkills({
            sources: [source],
            client: client as never,
            databricksBasePath: "/Workspace/.assistant/skills",
            refreshTtlMs: 0,
          }),
      );

      assert.ok(
        calls.some((url) => url.includes("/workspace/import")),
        "the probe attempted a real write",
      );
      // The skills still resolve - only WHERE they are stored changed.
      assert.equal(result.databricksBasePath, undefined);
      assert.equal(result.localSkillMounts.length, 1);
      assert.ok(result.skillNames.length > 0);
    });

    it("keeps the workspace destination when the write succeeds", async () => {
      const written: string[] = [];
      const result = await withWorkspaceApi(
        async (request) => {
          const url = new URL(request.url);
          if (url.pathname.endsWith("/workspace/import")) {
            const body = (await request.json()) as { path?: string };
            if (body.path) written.push(body.path);
          }
          if (url.pathname.endsWith("/workspace/get-status")) {
            return Response.json({ object_type: "DIRECTORY", path: "/x" });
          }
          if (url.pathname.endsWith("/workspace/list")) {
            return Response.json({ objects: [] });
          }
          return Response.json({});
        },
        (client) =>
          provisionRemoteSkills({
            sources: [source],
            client: client as never,
            databricksBasePath: "/Workspace/.assistant/skills",
            refreshTtlMs: 0,
          }),
      );

      assert.equal(result.databricksBasePath, "/Workspace/.assistant/skills");
      // Nothing local to scan: the Assistant tree is already mounted per request.
      assert.deepEqual(result.localSkillMounts, []);
      assert.equal(result.standardSkillMounts.length, 1);
      assert.ok(
        written.some((path) => path.endsWith(".metadata.json")),
        "the tree landed in the workspace",
      );
    });
  });
});
