/**
 * Mastra workspace factory for Databricks Apps.
 *
 * Builds native Mastra workspace configuration from Databricks paths. Paths
 * mount at the same path by default, `~` resolves to the current user's
 * Databricks workspace home, and `/tmp[/subpath]` resolves to stable
 * user-scoped storage under the host's ephemeral temp directory.
 *
 * Databricks mounts use `@dbx-tools/databricks` {@link DatabricksFileSystem}
 * wrapped by {@link filesystems}; inaccessible roots are skipped independently.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WorkspaceClient } from "@databricks/appkit";
import {
  stampedCaller,
  type PluginContextLike,
  instance,
  type FilesCacheExports,
  type FilesCacheScope,
  filesCache as filesCachePlugin,
} from "@dbx-tools/appkit";
import {
  createWorkspaceClientFromAuthentication,
  DatabricksFileSystem,
  type WorkspaceClient as DatabricksSdkClient,
} from "@dbx-tools/databricks";
import { LocalFileSystem } from "@dbx-tools/fs";
import { type PathMatchInput, findFiles, toPathMatcher } from "@dbx-tools/path";
import {
  log,
  toError,
  toStableKey,
  isRecord,
  trimToNull,
  toSlug,
  tokenize,
  includesAccessTokenScope,
} from "@dbx-tools/shared-core";
import {
  fs as sharedFS,
  posixPath,
  type CacheableFileSystemOperation,
  type FileSystem,
  type FileSystemCache,
  type FileSystemCacheOptions,
  MemoryFileSystem,
  isAbsolute,
  normalize,
  normalizeRoot,
  isWithinRoot,
  basename,
} from "@dbx-tools/shared-fs";
import type { RequestContext } from "@mastra/core/request-context";
import { createSkill, validateSkillContent, type InlineSkill } from "@mastra/core/skills";
import {
  Workspace,
  type SkillsResolver,
  type WorkspaceConfig,
  type WorkspaceFilesystem,
  type WorkspaceSandbox,
  type WorkspaceSandboxResolver,
  type WorkspaceToolsConfig,
} from "@mastra/core/workspace";
import { stringify as stringifyYaml } from "yaml";

import { withMastraSpan } from "./_telemetry.ts";
import { DATABRICKS_OAUTH_SCOPES_KEY, MASTRA_USER_EMAIL_KEY, resolveUserKey } from "./config.ts";
import {
  filesystems,
  MountedCompositeFilesystem,
  type MastraFileSystemAdapterOptions,
  type SkillAliasRegistry,
} from "./filesystems.ts";
import { MontySandbox } from "./monty-sandbox.ts";
import type { LocalSkillMount } from "./remote-skills.ts";
import { ORGANIZATION_ASSISTANT_PATH, personalWorkspacePath } from "./skill-paths.ts";

/* ------------------------------ constants ------------------------------ */

/** OAuth scopes that gate Databricks workspace file mounts. */
const WORKSPACE_FILE_SCOPES = ["workspace", "workspace.workspace", "all-apis"] as const;
const SCRATCH_MOUNT = "/tmp";
const CACHEABLE_FILESYSTEM_OPERATIONS = [
  "exists",
  "readFile",
  "readdir",
  "stat",
] as const satisfies readonly CacheableFileSystemOperation[];
const SKILL_FILESYSTEM_TTL_MS = 15 * 60_000;
const SKILL_FILESYSTEM_REFRESH_AFTER_MS = 5 * 60_000;
const SKILL_FILESYSTEM_ACTIVE_WINDOW_MS = 10 * 60_000;

const logger = log.logger("mastra/workspaces");
let workspaceSourceSequence = 0;
const databricksWorkspaceOptions = new WeakMap<Workspace, DatabricksWorkspaceOptions>();
const sharedSkillDirectoryFilesystems = new Map<string, Promise<FileSystem>>();
const sharedSkillObjectFilesystems = new WeakMap<FileSystem, Promise<FileSystem>>();

/* -------------------------------- types -------------------------------- */

/** Per-request context for workspace path resolvers. */
export interface DatabricksWorkspaceContext {
  requestContext?: RequestContext;
}

/**
 * One Databricks path mounted into a Mastra workspace.
 */
export interface DatabricksWorkspacePathOptions {
  /** Absolute Databricks path or `~` shortcut for the current user's workspace home. */
  path: string;
  /** Human-friendly mount name shown in filesystem listings. */
  displayName?: string;
  /** Mount description shown in filesystem listings and workspace instructions. */
  description?: string;
  /**
   * Skill paths relative to this included filesystem path. Omit for a
   * file-only mount. Each entry is joined to the actual mount path before
   * Mastra receives it.
   */
  skills?: readonly string[];
  /**
   * Allow write attempts to a {@link path} mount. Defaults to `true` for
   * `/Workspace` roots and `false` elsewhere. Databricks permissions still
   * determine whether each mutation succeeds.
   */
  writable?: boolean;
  /**
   * Create a writable {@link path} root when missing. Defaults to
   * {@link writable}; set `false` for pre-existing roots with conditional access.
   */
  createRoot?: boolean;
  /** Mount point in the composite namespace. Databricks paths default to their actual root. */
  mount?: string;
}

/** String shorthand or full options for one Databricks workspace path. */
export type DatabricksWorkspacePath = string | DatabricksWorkspacePathOptions;

/** Fixed or request-dependent Databricks path entry. */
export type DatabricksWorkspacePathValue =
  | DatabricksWorkspacePath
  | false
  | ((
      context: DatabricksWorkspaceContext,
    ) =>
      | DatabricksWorkspacePath
      | false
      | undefined
      | Promise<DatabricksWorkspacePath | false | undefined>);

/** Operations and path globs cached by the Databricks filesystem shortcut. */
export interface DatabricksWorkspaceCacheFilter {
  /** Cached filesystem operations. Omit for `exists`, `readFile`, `readdir`, and `stat`. */
  operations?: CacheableFileSystemOperation | readonly CacheableFileSystemOperation[];
  /** Absolute or root-relative globs and predicates. `~` expands per request. */
  paths?: PathMatchInput | readonly PathMatchInput[];
  /** Hard expiration for matching reads, in milliseconds. */
  ttlMs?: number;
  /** Start a nonblocking refresh when a matching cached value reaches this age. */
  refreshAfterWriteMs?: number;
  /** Continue scheduled refreshes only while the user scope stays active within this window. */
  activeWindowMs?: number;
}

/** Fixed or request-dependent filesystem cache selection. */
export type DatabricksWorkspaceCache =
  | boolean
  | DatabricksWorkspaceCacheFilter
  | readonly DatabricksWorkspaceCacheFilter[]
  | ((
      context: DatabricksWorkspaceContext,
    ) =>
      | boolean
      | DatabricksWorkspaceCacheFilter
      | readonly DatabricksWorkspaceCacheFilter[]
      | undefined
      | Promise<
          | boolean
          | DatabricksWorkspaceCacheFilter
          | readonly DatabricksWorkspaceCacheFilter[]
          | undefined
        >);

/** Mount map plus optional Mastra skill scan roots resolved for one request. */
interface WorkspaceMountContribution {
  mounts: Record<string, WorkspaceFilesystem>;
  /** Paths within the composite namespace where `SKILL.md` files are scanned. */
  skillPaths?: string[];
  /** Shared aliases visible to every composite resolved for this request. */
  skillAliases?: SkillAliasRegistry;
}

interface ResolvedWorkspacePathMount {
  mount: string;
  filesystem: WorkspaceFilesystem;
  writable: boolean;
  skillPaths: string[];
}

/** Internal filesystem contribution resolver. */
type WorkspaceMountResolver = (
  context: DatabricksWorkspaceContext,
) => WorkspaceMountContribution | Promise<WorkspaceMountContribution>;

/**
 * Sandbox selection for {@link databricksWorkspace}. Monty is the default;
 * command execution can be disabled or replaced with any Mastra provider/resolver.
 */
export type WorkspaceSandboxSelection =
  false | true | "monty" | WorkspaceSandbox | WorkspaceSandboxResolver;

/** Native Mastra workspace options plus Databricks path shortcuts. */
export interface DatabricksWorkspaceOptions extends Omit<
  WorkspaceConfig,
  "filesystem" | "mounts" | "sandbox" | "skills"
> {
  /**
   * Start from {@link DEFAULT_DATABRICKS_WORKSPACE_PATHS}. Defaults to `true`.
   */
  assistantPaths?: boolean;
  /**
   * Databricks paths appended after the defaults. A string is shorthand for
   * `{ path }`; a resolver may return either form per request.
   */
  paths?: readonly DatabricksWorkspacePathValue[];
  /** Native Mastra filesystems composed beside the Databricks paths. */
  mounts?: Record<string, WorkspaceFilesystem>;
  /** Native Mastra skill paths or resolver composed with path-declared skills. */
  skills?: SkillsResolver;
  /** Filesystem cache filters. Ignored when the AppKit files-cache plugin is absent. */
  cache?: DatabricksWorkspaceCache;
  /** AppKit plugin context used to discover optional sibling capabilities. */
  pluginContext?: PluginContextLike;
  /**
   * Command sandbox. Defaults to Monty. Pass `false` to disable it, or an
   * explicit Mastra sandbox/provider resolver for a remote transport.
   */
  sandbox?: WorkspaceSandboxSelection;
  /** Add user-scoped `/tmp` only when no configured Databricks path mounts writable. */
  fallbackToTmp?: boolean;
  /**
   * Extra local skill trees mounted read-only for file access and workspace
   * skill search. The plugin also converts them to native agent-level skills.
   */
  extraSkillMounts?: LocalSkillMount[];
  /** Skill names provided directly to agents and excluded from workspace search. */
  excludeSkillNames?: readonly string[];
}

/* ------------------------------- defaults ------------------------------- */

/**
 * Default Databricks paths for shared and current-user Agent Skills.
 */
export const DEFAULT_DATABRICKS_WORKSPACE_PATHS: readonly DatabricksWorkspacePathOptions[] = [
  {
    path: ORGANIZATION_ASSISTANT_PATH,
    skills: ["skills"],
    writable: true,
    createRoot: false,
  },
  {
    path: "~",
    skills: [".assistant/skills"],
    writable: true,
    createRoot: false,
  },
];

/**
 * Create a Mastra {@link Workspace} with per-request Databricks mounts.
 *
 * @example Default Databricks paths
 * ```ts
 * databricksWorkspace()
 * ```
 *
 * @example Use only explicit paths
 * ```ts
 * databricksWorkspace({
 *   assistantPaths: false,
 *   paths: ["~/project", "/tmp/project", "/Volumes/main/default/data"],
 * })
 * ```
 *
 * @example Build a standard Mastra workspace yourself
 * ```ts
 * new Workspace({
 *   ...databricksWorkspaceConfig({ paths: ["~/project"] }),
 *   sandbox: mySandbox,
 * })
 * ```
 */
export function databricksWorkspaceConfig(
  options: DatabricksWorkspaceOptions = {},
): WorkspaceConfig {
  const { id, name } = resolveWorkspaceIdentity(options);
  const filesystemSourceKey = `${id}:${++workspaceSourceSequence}`;
  const paths = resolveDatabricksWorkspacePaths(options);
  const configuredPaths = paths.length;
  const extraSkillMounts = options.extraSkillMounts ?? [];
  const skillCacheSourceKey = stableSkillCacheSourceKey(
    id,
    paths,
    extraSkillMounts,
    options.excludeSkillNames,
  );
  const filesCache = instance(options.pluginContext, filesCachePlugin)?.exports();
  const configuredCache = options.cache;
  const mountFilesCache = configuredCache === false ? undefined : filesCache;
  const retainFilesystemSource =
    mountFilesCache !== undefined &&
    typeof configuredCache !== "function" &&
    paths.every((path) => typeof path !== "function");
  const resolvers = buildMountResolvers(
    paths,
    options.mounts,
    localSkillMountResolvers(extraSkillMounts),
    mountFilesCache,
    configuredCache,
    options.fallbackToTmp === true,
  );
  const resolveContribution = contributionResolver(resolvers);
  const resolveFilesystem = (context: DatabricksWorkspaceContext) =>
    resolveWorkspaceFilesystem(
      resolveContribution,
      context,
      retainFilesystemSource ? mountFilesCache : undefined,
      filesystemSourceKey,
      skillCacheSourceKey,
    );
  const hasSkillPaths = extraSkillMounts.length > 0 || paths.some(pathMayProvideSkills);
  let warnedMissingSkillCache = false;
  const excludedSkillNames = new Set(options.excludeSkillNames ?? []);
  const skills: SkillsResolver =
    options.skills ??
    (async ({ requestContext }) => {
      if (hasSkillPaths && !retainFilesystemSource && !warnedMissingSkillCache) {
        warnedMissingSkillCache = true;
        logger.warn("workspace skill cache unavailable; catalogs may rebuild on every request", {
          recommendation:
            "Use @dbx-tools/appkit createApp (enables files-cache by default), register filesCache() explicitly, and keep workspace paths static.",
          workspaceId: id,
        });
      }
      const context = { requestContext };
      const contribution = await resolveContribution(context);
      const filesystem = await resolveFilesystem(context);
      const skillPaths = contribution.skillPaths ?? [];
      if (!retainFilesystemSource || !mountFilesCache) {
        return resolveDistinctSkillPaths(filesystem, skillPaths, excludedSkillNames);
      }
      const scoped = await resolveFilesCacheScope(context);
      if (!scoped) return resolveDistinctSkillPaths(filesystem, skillPaths, excludedSkillNames);
      const cache = await mountFilesCache.forScope(scoped.scope);
      // Paths cannot contain NUL, so the validated list remains one cacheable string value.
      const paths = await cache.read(
        `skill-paths:${skillCacheSourceKey}`,
        async () =>
          (await resolveDistinctSkillPaths(filesystem, skillPaths, excludedSkillNames)).join("\0"),
        {
          ttlMs: SKILL_FILESYSTEM_TTL_MS,
          refreshAfterWriteMs: SKILL_FILESYSTEM_REFRESH_AFTER_MS,
          activeWindowMs: SKILL_FILESYSTEM_ACTIVE_WINDOW_MS,
          persist: true,
        },
      );
      return paths ? paths.split("\0") : [];
    });
  const checkSkillFileMtime = options.checkSkillFileMtime ?? hasSkillPaths;
  const bm25 = options.bm25 ?? true;
  const sandbox = resolveWorkspaceSandbox(options.sandbox, id, name);
  const tools = workspaceTools(options.tools);
  logger.debug("workspace:create", {
    id,
    name,
    resolverCount: resolvers.length,
    configuredPaths,
    customMounts: Object.keys(options.mounts ?? {}).length,
    skillsConfigured: options.skills !== undefined || hasSkillPaths,
    customSkillsResolver: options.skills !== undefined,
    checkSkillFileMtime,
    bm25,
    extraSkillMounts: extraSkillMounts.length,
    excludedSkillNames: excludedSkillNames.size,
    sandbox: sandbox ? sandboxName(options.sandbox) : "disabled",
  });

  const {
    assistantPaths: _assistantPaths,
    paths: _paths,
    mounts: _mounts,
    skills: _skills,
    cache: _cache,
    pluginContext: _pluginContext,
    sandbox: _sandbox,
    fallbackToTmp: _fallbackToTmp,
    extraSkillMounts: _extraSkillMounts,
    excludeSkillNames: _excludeSkillNames,
    ...workspaceOptions
  } = options;
  return {
    ...workspaceOptions,
    id,
    name,
    filesystem: resolveFilesystem,
    ...(options.skills !== undefined || hasSkillPaths
      ? {
          skills,
          checkSkillFileMtime,
        }
      : {}),
    ...(sandbox
      ? {
          sandbox,
          instructions: { dynamicSandbox: "resolve" as const },
        }
      : {}),
    bm25,
    tools,
  };
}

/** Create a native Mastra {@link Workspace} from {@link databricksWorkspaceConfig}. */
export function databricksWorkspace(options: DatabricksWorkspaceOptions = {}): Workspace {
  const workspace = new Workspace(databricksWorkspaceConfig(options));
  databricksWorkspaceOptions.set(workspace, options);
  return workspace;
}

/** @internal Bind a caller-created Databricks workspace to its AppKit plugin context. */
export function bindDatabricksWorkspaceContext(
  workspace: Workspace,
  pluginContext: PluginContextLike | undefined,
  excludeSkillNames: readonly string[] = [],
): Workspace {
  const options = databricksWorkspaceOptions.get(workspace);
  if (!options) return workspace;
  const excluded = [...new Set([...(options.excludeSkillNames ?? []), ...excludeSkillNames])];
  if (
    (options.pluginContext !== undefined || pluginContext === undefined) &&
    excluded.length === (options.excludeSkillNames?.length ?? 0)
  ) {
    return workspace;
  }
  return databricksWorkspace({
    ...options,
    ...(pluginContext !== undefined ? { pluginContext } : {}),
    ...(excluded.length > 0 ? { excludeSkillNames: excluded } : {}),
  });
}

/**
 * Resolve default and caller-provided Databricks paths in priority order.
 */
export function resolveDatabricksWorkspacePaths(
  options: Pick<DatabricksWorkspaceOptions, "assistantPaths" | "paths"> = {},
): DatabricksWorkspacePathValue[] {
  return [
    ...(options.assistantPaths === false ? [] : DEFAULT_DATABRICKS_WORKSPACE_PATHS),
    ...(options.paths ?? []),
  ];
}

/** Whether one included path can contribute Mastra skill paths. */
function pathMayProvideSkills(path: DatabricksWorkspacePathValue): boolean {
  if (typeof path === "function") return true;
  if (path === false || typeof path === "string") return false;
  return (path.skills?.length ?? 0) > 0;
}

/* ---------------------------- private helpers ---------------------------- */

function workspaceTools(configured: WorkspaceToolsConfig | undefined): WorkspaceToolsConfig {
  return {
    enabled: true,
    requireApproval: false,
    ...configured,
  };
}

function resolveWorkspaceSandbox(
  selection: WorkspaceSandboxSelection | undefined,
  workspaceId: string,
  workspaceName: string,
): WorkspaceSandbox | WorkspaceSandboxResolver | undefined {
  const configured = selection ?? "monty";
  if (configured === false) return undefined;
  if (configured === true || configured === "monty") return new MontySandbox();
  if (typeof configured === "function" || isSandbox(configured)) return configured;
  throw new TypeError(`Unsupported workspace sandbox for ${workspaceId} (${workspaceName})`);
}

function isSandbox(value: unknown): value is WorkspaceSandbox {
  return Boolean(
    value && typeof value === "object" && "id" in value && "provider" in value && "status" in value,
  );
}

function sandboxName(selection: WorkspaceSandboxSelection | undefined): string {
  if (selection === undefined || selection === false) return "disabled";
  if (selection === true || selection === "monty") return "monty";
  if (typeof selection === "function") return "resolver";
  return selection.provider;
}

/**
 * Return whether the request token carries a scope that allows workspace
 * file API access (`workspace` or `all-apis` on {@link DATABRICKS_OAUTH_SCOPES_KEY}).
 */
function hasWorkspaceFileScope(requestContext: RequestContext | undefined): boolean {
  return includesAccessTokenScope(
    requestContext?.get(DATABRICKS_OAUTH_SCOPES_KEY),
    WORKSPACE_FILE_SCOPES,
  );
}

/** Reads the client of a user's most recent request. */
type CurrentWorkspaceClient = () => WorkspaceClient;

const currentWorkspaceClients = new Map<string, WeakRef<{ client: WorkspaceClient }>>();

/**
 * Record a request's client and return a reader for the newest one. The files
 * cache retains a user's filesystem across requests, so the filesystem must not
 * hold the credential of the request that created it. Entries are weak: the
 * retained filesystem keeps its own alive, and eviction releases the credential.
 */
function currentWorkspaceClient(key: string, client: WorkspaceClient): CurrentWorkspaceClient {
  let entry = currentWorkspaceClients.get(key)?.deref();
  if (!entry) {
    for (const [existing, ref] of currentWorkspaceClients) {
      if (!ref.deref()) currentWorkspaceClients.delete(existing);
    }
    entry = { client };
    currentWorkspaceClients.set(key, new WeakRef(entry));
  }
  entry.client = client;
  const current = entry;
  return () => current.client;
}

/** Resolve the request client and authorization-safe files-cache scope. */
async function resolveFilesCacheScope(context: DatabricksWorkspaceContext): Promise<
  | {
      client: CurrentWorkspaceClient;
      scope: FilesCacheScope;
    }
  | undefined
> {
  const requestContext = context.requestContext;
  const caller = stampedCaller(requestContext);
  if (!requestContext || !caller) return undefined;
  const host = String(await caller.client.getHost());
  // Data read with the user's credential and data read as the app never share a
  // retained filesystem or cache scope.
  const userKey =
    caller.auth === "obo"
      ? resolveUserKey(requestContext)
      : `service-principal:${resolveUserKey(requestContext)}`;
  return {
    client: currentWorkspaceClient(JSON.stringify([host, userKey]), caller.client),
    scope: {
      host,
      userKey,
      ...(process.env.DATABRICKS_WORKSPACE_ID?.trim()
        ? { workspaceId: process.env.DATABRICKS_WORKSPACE_ID.trim() }
        : {}),
    },
  };
}

/** Join one relative skill path to its actual composite mount path. */
function mountedSkillPath(mount: string, skillPath: string): string {
  if (isAbsolute(skillPath)) {
    throw new TypeError(`Skill path must be relative to its mount: ${skillPath}`);
  }
  const normalized = normalize(skillPath);
  if (!normalized.ok) {
    throw new TypeError(`Skill path escapes its mount: ${skillPath}`);
  }
  return posixPath.join(normalizeRoot(mount), normalized.path.slice(1));
}

/** Return whether a Databricks path belongs to the writable Workspace namespace. */
function isWorkspaceRoot(root: string): boolean {
  const normalized = normalizeRoot(root);
  return normalized === "/Workspace" || normalized.startsWith("/Workspace/");
}

/**
 * Mount resolver for configured Databricks and temporary paths.
 *
 * Gates on workspace file scope (or development mode), then mounts every
 * folder whose location resolves for this request.
 */
async function resolveWorkspacePathMounts(
  paths: readonly DatabricksWorkspacePathValue[],
  context: DatabricksWorkspaceContext,
  filesCache: FilesCacheExports | undefined,
  cacheConfig: DatabricksWorkspaceCache | undefined,
  fallbackToTmp: boolean,
): Promise<WorkspaceMountContribution> {
  return withMastraSpan(
    "mastra.workspace.resolve_paths",
    { "appkit.mastra.workspace.path_count": paths.length },
    async () => {
      const mounts: Record<string, WorkspaceFilesystem> = {};
      const skillPaths: string[] = [];
      let hasWritableMount = false;
      const requestContext = context.requestContext;

      const canMountDatabricks = Boolean(requestContext && shouldMountSkillFolders(requestContext));
      const scoped = canMountDatabricks ? await resolveFilesCacheScope(context) : undefined;
      const client = scoped?.client;
      const fileSystemCache =
        filesCache && scoped ? await filesCache.forScope(scoped.scope) : undefined;

      const resolvedPaths = await Promise.all(
        paths.map((path, index) =>
          withMastraSpan(
            "mastra.workspace.resolve_path",
            { "appkit.mastra.workspace.path_index": index },
            async (): Promise<ResolvedWorkspacePathMount | undefined> => {
              const configured = await resolveDatabricksWorkspacePath(path, context);
              if (!configured) return undefined;
              if (isWithinRoot(SCRATCH_MOUNT, configured.path)) {
                const mount = configured.mount ?? configured.path;
                return {
                  mount,
                  filesystem: userTempFilesystem(context, configured.path),
                  writable: true,
                  skillPaths: (configured.skills ?? []).map((path) =>
                    mountedSkillPath(mount, path),
                  ),
                };
              }
              if (!canMountDatabricks) {
                logger.debug("workspace-path:skipped", {
                  path: configured.path,
                  reason: !requestContext ? "no-request-context" : "missing-workspace-scope",
                });
                return undefined;
              }
              const resolved = await resolveSkillFolderFilesystem(
                configured,
                context,
                cacheConfig,
                { client, fileSystemCache },
              );
              if (!resolved) return undefined;
              const mount = configured.mount ?? resolved.root;
              if (!mount) {
                logger.debug("workspace-path:skipped", { index, reason: "missing-mount" });
                return undefined;
              }
              return {
                mount,
                filesystem: resolved.filesystem,
                writable: resolved.writable,
                skillPaths: (configured.skills ?? []).map((path) => mountedSkillPath(mount, path)),
              };
            },
          ),
        ),
      );

      for (const resolved of resolvedPaths) {
        if (!resolved) continue;
        mounts[resolved.mount] = resolved.filesystem;
        hasWritableMount ||= resolved.writable;
        skillPaths.push(...resolved.skillPaths);
      }

      if (fallbackToTmp && !hasWritableMount) {
        mounts[SCRATCH_MOUNT] = userTempFilesystem(context, SCRATCH_MOUNT);
      }

      logger.debug("workspace-paths:mounted", {
        mountKeys: Object.keys(mounts),
        skillPaths,
      });

      return {
        mounts,
        skillPaths,
      };
    },
  );
}

interface ResolvedDatabricksWorkspacePath {
  path: string;
  displayName?: string;
  description?: string;
  skills?: readonly string[];
  writable?: boolean;
  createRoot?: boolean;
  mount?: string;
}

async function resolveDatabricksWorkspacePath(
  value: DatabricksWorkspacePathValue,
  context: DatabricksWorkspaceContext,
): Promise<ResolvedDatabricksWorkspacePath | undefined> {
  const selected = typeof value === "function" ? await value(context) : value;
  if (selected === false || selected === undefined) return undefined;
  const configured = typeof selected === "string" ? { path: selected } : selected;
  const requestContext = requestContextValues(context.requestContext);
  const resolvedPath = resolveHomePath(configured.path, requestContext);
  if (!resolvedPath) return undefined;
  const resolvedMount = resolveHomePath(configured.mount, requestContext);
  return {
    ...configured,
    path: resolvedPath,
    ...(resolvedMount ? { mount: resolvedMount } : {}),
  };
}

/**
 * Resolve one skill folder to a Mastra filesystem, or `undefined` to skip it
 * for this request.
 */
async function resolveSkillFolderFilesystem(
  folder: ResolvedDatabricksWorkspacePath,
  context: DatabricksWorkspaceContext,
  cacheConfig: DatabricksWorkspaceCache | undefined,
  cache: {
    client: CurrentWorkspaceClient | undefined;
    fileSystemCache: FileSystemCache | undefined;
  },
): Promise<
  | {
      filesystem: WorkspaceFilesystem;
      root?: string;
      writable: boolean;
    }
  | undefined
> {
  // A path mount needs the request's OBO client to reach the workspace.
  if (!cache.client) {
    logger.debug("workspace-path:skipped", {
      path: folder.path,
      reason: "missing-obo-client",
    });
    return undefined;
  }
  const root = trimToNull(folder.path);
  if (!root) return undefined;
  const writable = folder.writable ?? isWorkspaceRoot(root);
  const cacheOptions = cache.fileSystemCache
    ? await resolveFileCacheOptions(cacheConfig, context, root, folder.skills ?? [])
    : undefined;
  const resolved = await databricksFilesystem(
    cache.client,
    root,
    !writable,
    folder.createRoot ?? folder.writable === true,
    cache.fileSystemCache,
    cacheOptions,
    {
      ...(folder.description ? { description: folder.description } : {}),
      ...(folder.displayName ? { displayName: folder.displayName } : {}),
    },
  );
  return resolved ? { ...resolved, root, writable } : undefined;
}

async function resolveCacheConfig(
  value: DatabricksWorkspaceCache | undefined,
  context: DatabricksWorkspaceContext,
): Promise<
  boolean | DatabricksWorkspaceCacheFilter | readonly DatabricksWorkspaceCacheFilter[] | undefined
> {
  return typeof value === "function" ? value(context) : value;
}

function requestContextValues(requestContext: RequestContext | undefined): Record<string, unknown> {
  return requestContext?.toJSON() ?? {};
}

function resolveHomePath(
  input: string | undefined,
  requestContext: Record<string, unknown>,
): string | undefined {
  const value = trimToNull(input);
  if (!value || (value !== "~" && !value.startsWith("~/"))) return value ?? undefined;
  const emailValue = requestContext[MASTRA_USER_EMAIL_KEY];
  const email = typeof emailValue === "string" ? trimToNull(emailValue) : undefined;
  if (!email) return undefined;
  const home = personalWorkspacePath(email);
  return value === "~" ? home : `${home}/${value.slice(2)}`;
}

function toPolicyArray<T>(value: T | readonly T[] | undefined): readonly T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? (value as readonly T[]) : [value as T];
}

function cacheFilterMatches(
  policy: DatabricksWorkspaceCacheFilter,
  operation: CacheableFileSystemOperation,
  path: string,
  requestContext: Record<string, unknown>,
  root?: string,
): boolean {
  const operations = toPolicyArray(policy.operations ?? CACHEABLE_FILESYSTEM_OPERATIONS);
  if (!operations.includes(operation)) return false;
  if (policy.paths === undefined) return true;
  const inputs: PathMatchInput[] = [];
  for (const input of toPolicyArray<PathMatchInput>(policy.paths)) {
    if (typeof input !== "string") {
      inputs.push(input);
      continue;
    }
    const expanded = resolveHomePath(input, requestContext);
    if (!expanded) continue;
    inputs.push(
      !root || isAbsolute(expanded) || expanded.startsWith("**")
        ? expanded
        : `${normalizeRoot(root)}/${expanded.replace(/^\.\//, "")}`,
    );
  }
  return inputs.length > 0 && toPathMatcher(...inputs)(path);
}

async function resolveFileCacheOptions(
  configured: DatabricksWorkspaceCache | undefined,
  context: DatabricksWorkspaceContext,
  root: string,
  skillPaths: readonly string[],
): Promise<FileSystemCacheOptions | undefined> {
  const requestContext = requestContextValues(context.requestContext);
  const resolved = await resolveCacheConfig(configured, context);
  if (resolved === false) return undefined;
  const roots = skillPaths.map((path) => mountedSkillPath(root, path));
  if (resolved === undefined || resolved === true) {
    return {
      operations: CACHEABLE_FILESYSTEM_OPERATIONS,
      filter: (operation, path) =>
        operation !== "readFile" || roots.some((skillRoot) => isWithinRoot(skillRoot, path)),
      readOptions: (_operation, path) =>
        roots.some((skillRoot) => isWithinRoot(skillRoot, path))
          ? {
              ttlMs: SKILL_FILESYSTEM_TTL_MS,
              refreshAfterWriteMs: SKILL_FILESYSTEM_REFRESH_AFTER_MS,
              activeWindowMs: SKILL_FILESYSTEM_ACTIVE_WINDOW_MS,
              persist: true,
            }
          : undefined,
    };
  }
  const policies = toPolicyArray(resolved);
  if (policies.length === 0) return undefined;
  const operations = [
    ...new Set(
      policies.flatMap((policy) =>
        toPolicyArray(policy.operations ?? CACHEABLE_FILESYSTEM_OPERATIONS),
      ),
    ),
  ];
  return {
    operations,
    filter: (operation, path) =>
      policies.some((policy) => cacheFilterMatches(policy, operation, path, requestContext, root)),
    readOptions: (operation, path) => {
      const policy = policies.find((candidate) =>
        cacheFilterMatches(candidate, operation, path, requestContext, root),
      );
      if (!policy) return undefined;
      return {
        ...(policy.ttlMs !== undefined ? { ttlMs: policy.ttlMs } : {}),
        ...(policy.refreshAfterWriteMs !== undefined
          ? { refreshAfterWriteMs: policy.refreshAfterWriteMs }
          : {}),
        ...(policy.activeWindowMs !== undefined ? { activeWindowMs: policy.activeWindowMs } : {}),
        ...(roots.some((skillRoot) => isWithinRoot(skillRoot, path)) ? { persist: true } : {}),
      };
    },
  };
}

/**
 * Fill in `id` and `name` when either is omitted on {@link DatabricksWorkspaceOptions}.
 * Slugifies `name` into `id`; tokenizes `id` into a display `name`.
 */
function resolveWorkspaceIdentity(options: DatabricksWorkspaceOptions): {
  id: string;
  name: string;
} {
  let id = options.id;
  let name = options.name;
  if (!id) {
    id = name ? toSlug(name) : "workspace";
  }
  if (!name) {
    name = Array.from(tokenize(id)).join(" ");
  }
  return { id, name };
}

function stableSkillCacheSourceKey(
  id: string,
  paths: readonly DatabricksWorkspacePathValue[],
  extraSkillMounts: readonly LocalSkillMount[],
  excludeSkillNames: readonly string[] | undefined,
): string {
  return toStableKey({
    id,
    paths: paths.map((path) => (typeof path === "function" ? "dynamic" : path)),
    extraSkillMounts: extraSkillMounts.map((entry) =>
      "root" in entry
        ? { mountPath: entry.mountPath, root: entry.root }
        : {
            mountPath: entry.mountPath,
            filesystem: {
              backend: entry.filesystem.backend,
              id: entry.filesystem.id,
              root: entry.filesystem.root,
            },
          },
    ),
    excludeSkillNames: [...(excludeSkillNames ?? [])].sort(),
  });
}

/** Collect the Databricks path resolver and any caller-supplied mounts. */
function buildMountResolvers(
  paths: readonly DatabricksWorkspacePathValue[],
  mounts: Record<string, WorkspaceFilesystem> | undefined,
  localMounts: WorkspaceMountResolver[],
  filesCache: FilesCacheExports | undefined,
  cacheConfig: DatabricksWorkspaceCache | undefined,
  fallbackToTmp: boolean,
): WorkspaceMountResolver[] {
  const resolvers: WorkspaceMountResolver[] = [];
  const pathCount = paths.length;
  if (pathCount > 0 || fallbackToTmp) {
    resolvers.push((context) =>
      resolveWorkspacePathMounts(paths, context, filesCache, cacheConfig, fallbackToTmp),
    );
  }
  if (mounts && Object.keys(mounts).length > 0) resolvers.push(() => ({ mounts }));
  resolvers.push(...localMounts);
  logger.debug("mounts:resolvers", {
    pathCount,
    customMountCount: Object.keys(mounts ?? {}).length,
    localMountCount: localMounts.length,
    totalResolverCount: resolvers.length,
  });
  return resolvers;
}

/** Stable user-scoped local storage under the host operating system's temp directory. */
function userTempFilesystem(
  context: DatabricksWorkspaceContext,
  workspacePath: string,
): WorkspaceFilesystem {
  const userKey = resolveUserKey(context.requestContext);
  const digest = createHash("sha256")
    .update(toStableKey({ package: "@dbx-tools/appkit-mastra", userKey }))
    .digest("hex")
    .slice(0, 16);
  const normalized = normalizeRoot(workspacePath);
  const relative = normalized === SCRATCH_MOUNT ? "" : normalized.slice(`${SCRATCH_MOUNT}/`.length);
  const source = new LocalFileSystem({
    root: join(tmpdir(), "dbx-tools", "mastra", digest, relative),
    readOnly: false,
    createRoot: true,
  });
  return filesystems(source, {
    displayName: "Temporary Files",
    description:
      "User-scoped temporary files retained while the host keeps its ephemeral temp storage.",
  });
}

/** Mount startup-provisioned local skill trees into Mastra's workspace filesystem. */
function localSkillMountResolvers(mounts: readonly LocalSkillMount[]): WorkspaceMountResolver[] {
  const unique: LocalSkillMount[] = [];
  const roots = new Set<string>();
  const mountedFilesystems = new Map<string, Set<FileSystem>>();
  for (const entry of mounts) {
    const mount = normalizeRoot(entry.mountPath);
    if ("root" in entry) {
      const root = entry.root.trim();
      if (!root) continue;
      const key = `${mount}\0${root}`;
      if (roots.has(key)) continue;
      roots.add(key);
    } else {
      const mounted = mountedFilesystems.get(mount) ?? new Set<FileSystem>();
      if (mounted.has(entry.filesystem)) continue;
      mounted.add(entry.filesystem);
      mountedFilesystems.set(mount, mounted);
    }
    unique.push(entry);
  }
  return unique.map((entry) => {
    const mount = normalizeRoot(entry.mountPath);
    const filesystem = inMemorySkillFilesystem(entry);
    return async () => {
      const source = await filesystem;
      return {
        mounts: { [mount]: filesystems(source, { readOnly: true }) },
        skillPaths: [mount],
      };
    };
  });
}

/** Convert fast local or in-memory skill trees into native agent-level skills. */
export async function inlineSkillsFromLocalMounts(
  mounts: readonly LocalSkillMount[],
): Promise<InlineSkill[]> {
  const selected = new Map<string, InlineSkill>();
  for (const mount of mounts) {
    const filesystem = await inMemorySkillFilesystem(mount);
    const entries = await filesystem.readdir("/");
    for (const entry of entries) {
      if (entry.type !== "directory") continue;
      const skillPath = entry.name;
      const skillFile = `${skillPath}/SKILL.md`;
      if (!(await filesystem.exists(skillFile))) continue;
      const content = await filesystem.readFile(skillFile, { encoding: "utf8" });
      const resolved = resolveSkillContent(String(content), entry.name);
      if (!resolved.ok) {
        logger.warn("local-skill:skipped", {
          path: skillFile,
          errors: resolved.errors,
        });
        continue;
      }
      if (selected.has(resolved.name)) continue;
      if (resolved.normalized) {
        logger.warn("local-skill:normalized", {
          path: skillFile,
          name: resolved.originalName,
          normalizedName: resolved.name,
        });
      }
      const references: Record<string, string> = {};
      for (const file of await filesystem.readdir(skillPath, { recursive: true })) {
        if (file.type !== "file" || file.name === "SKILL.md") continue;
        if (!/\.(md|txt|json|ya?ml|toml|sh|[cm]?[jt]sx?|py)$/i.test(file.name)) continue;
        references[file.name] = String(
          await filesystem.readFile(`${skillPath}/${file.name}`, { encoding: "utf8" }),
        );
      }
      const metadata = resolved.metadata;
      selected.set(
        resolved.name,
        createSkill({
          name: resolved.name,
          description: String(metadata.description),
          instructions: resolved.instructions,
          ...(typeof metadata.license === "string" ? { license: metadata.license } : {}),
          ...(metadata.compatibility !== undefined
            ? { compatibility: metadata.compatibility }
            : {}),
          ...(typeof metadata["user-invocable"] === "boolean"
            ? { "user-invocable": metadata["user-invocable"] }
            : {}),
          ...(isRecord(metadata.metadata) ? { metadata: metadata.metadata } : {}),
          ...(Object.keys(references).length > 0 ? { references } : {}),
        }),
      );
    }
  }
  return [...selected.values()];
}

type ResolvedSkillContent =
  | {
      ok: true;
      name: string;
      originalName: unknown;
      metadata: Record<string, unknown>;
      instructions: string;
      content: string;
      normalized: boolean;
    }
  | { ok: false; errors: string[] };

/** Validate one skill and normalize failures limited to its identifier. */
function resolveSkillContent(content: string, directoryName: string): ResolvedSkillContent {
  const parsed = validateSkillContent({ content, directoryName });
  if (parsed.valid && parsed.metadata && parsed.instructions !== undefined) {
    return {
      ok: true,
      name: String(parsed.metadata.name),
      originalName: parsed.metadata.name,
      metadata: parsed.metadata as Record<string, unknown>,
      instructions: parsed.instructions,
      content,
      normalized: false,
    };
  }
  if (
    !parsed.metadata ||
    parsed.instructions === undefined ||
    parsed.errors.some((error) => !isRecoverableSkillNameError(error))
  ) {
    return { ok: false, errors: parsed.errors };
  }
  const originalName = parsed.metadata.name;
  const normalizedName = normalizeSkillName(
    typeof originalName === "string" ? originalName : directoryName,
  );
  if (!normalizedName) return { ok: false, errors: parsed.errors };
  const metadata = parsed.metadata as Record<string, unknown>;
  const normalizedContent = renderSkillContent(metadata, parsed.instructions, normalizedName);
  const normalized = validateSkillContent({
    content: normalizedContent,
    directoryName: normalizedName,
  });
  if (!normalized.valid || !normalized.metadata || normalized.instructions === undefined) {
    return { ok: false, errors: [...parsed.errors, ...normalized.errors] };
  }
  return {
    ok: true,
    name: normalizedName,
    originalName,
    metadata: normalized.metadata as Record<string, unknown>,
    instructions: normalized.instructions,
    content: normalizedContent,
    normalized: true,
  };
}

function isRecoverableSkillNameError(error: string): boolean {
  return error.startsWith("name:") || error.startsWith("Skill name ");
}

function normalizeSkillName(value: string): string {
  return toSlug(value).slice(0, 64).replace(/-+$/, "");
}

function renderSkillContent(
  metadata: Record<string, unknown>,
  instructions: string,
  name: string,
): string {
  const frontmatter = {
    name,
    description: metadata.description,
    ...(typeof metadata.license === "string" ? { license: metadata.license } : {}),
    ...(metadata.compatibility !== undefined ? { compatibility: metadata.compatibility } : {}),
    ...(typeof metadata["user-invocable"] === "boolean"
      ? { "user-invocable": metadata["user-invocable"] }
      : {}),
    ...(isRecord(metadata.metadata) ? { metadata: metadata.metadata } : {}),
  };
  return `---\n${stringifyYaml(frontmatter).trimEnd()}\n---\n\n${instructions.trim()}\n`;
}

function inMemorySkillFilesystem(mount: LocalSkillMount): Promise<FileSystem> {
  if ("filesystem" in mount) {
    const existing = sharedSkillObjectFilesystems.get(mount.filesystem);
    if (existing) return existing;
    const loaded = loadInMemorySkillFilesystem(mount).catch((error) => {
      if (sharedSkillObjectFilesystems.get(mount.filesystem) === loaded) {
        sharedSkillObjectFilesystems.delete(mount.filesystem);
      }
      throw error;
    });
    sharedSkillObjectFilesystems.set(mount.filesystem, loaded);
    return loaded;
  }
  const key = mount.root;
  const existing = sharedSkillDirectoryFilesystems.get(key);
  if (existing) return existing;
  const loaded = loadInMemorySkillFilesystem(mount).catch((error) => {
    if (sharedSkillDirectoryFilesystems.get(key) === loaded) {
      sharedSkillDirectoryFilesystems.delete(key);
    }
    throw error;
  });
  sharedSkillDirectoryFilesystems.set(key, loaded);
  return loaded;
}

async function loadInMemorySkillFilesystem(mount: LocalSkillMount): Promise<FileSystem> {
  if ("filesystem" in mount) {
    await mount.filesystem.init();
    return mount.filesystem;
  }
  const source = new LocalFileSystem({
    root: mount.root,
    readOnly: true,
    createRoot: false,
  });
  await source.init();
  const memory = new MemoryFileSystem({
    id: `skills-${createHash("sha256").update(mount.root).digest("hex").slice(0, 16)}`,
    root: "/",
  });
  await memory.init();
  for await (const relative of findFiles("**/*", { cwd: mount.root, nodir: true })) {
    await memory.writeFile(relative, await source.readFile(relative), { overwrite: true });
  }
  await source.close();
  return memory;
}

/**
 * Gate skill-folder mounts on the request's token.
 *
 * Always allows mounts in development; in other environments requires
 * {@link hasWorkspaceFileScope}.
 */
function shouldMountSkillFolders(requestContext: RequestContext): boolean {
  if (process.env.NODE_ENV === "development") return true;
  return hasWorkspaceFileScope(requestContext);
}

/**
 * Wrap a {@link DatabricksFileSystem} as a Mastra filesystem. Remote root
 * access is verified lazily on the first read so retained workspace sources do
 * not perform an authorization round trip when Mastra can use a warm index.
 */
const filesystemClients = new WeakMap<object, Promise<DatabricksSdkClient>>();

function filesystemClient(client: WorkspaceClient): Promise<DatabricksSdkClient> {
  const owner = client as object;
  let pending = filesystemClients.get(owner);
  if (!pending) {
    const created = createWorkspaceClientFromAuthentication(client);
    pending = created;
    filesystemClients.set(owner, pending);
    void created.catch(() => {
      if (filesystemClients.get(owner) === pending) filesystemClients.delete(owner);
    });
  }
  return pending;
}

async function databricksFilesystem(
  client: CurrentWorkspaceClient,
  root: string,
  readOnly: boolean = true,
  createRoot: boolean = !readOnly,
  fileSystemCache?: FileSystemCache,
  cacheOptions?: FileSystemCacheOptions,
  adapterOptions: Pick<MastraFileSystemAdapterOptions, "description" | "displayName"> = {},
): Promise<
  | {
      filesystem: WorkspaceFilesystem;
    }
  | undefined
> {
  const fs = new DatabricksFileSystem({
    client: () => filesystemClient(client()),
    root,
    readOnly,
    createRoot,
  });
  const cached =
    fileSystemCache && cacheOptions ? sharedFS.cache(fs, fileSystemCache, cacheOptions) : fs;
  const source = verifyFirstFileSystemAccess(cached, () => fs.stat("."), root);
  const filesystem = filesystems(source, { ...adapterOptions, readOnly });
  try {
    await filesystem.init();
    return { filesystem };
  } catch (err) {
    logger.debug("databricks-mount:skipped", {
      root,
      readOnly,
      error: toError(err),
    });
  }
  return undefined;
}

function verifyFirstFileSystemAccess<TFileSystem extends FileSystem>(
  filesystem: TFileSystem,
  readProbe: () => Promise<unknown>,
  root: string,
): TFileSystem {
  let readCheck: Promise<void> | undefined;
  let writeVerified = false;
  const boundMethods = new Map<PropertyKey, unknown>();
  const readOperations = new Set<PropertyKey>(["exists", "readFile", "readdir", "stat"]);
  const writeOperations = new Set<PropertyKey>([
    "appendFile",
    "copyFile",
    "deleteFile",
    "mkdir",
    "moveFile",
    "rmdir",
    "writeFile",
  ]);
  const verifyRead = async (): Promise<void> => {
    readCheck ??= Promise.resolve(readProbe()).then(() => undefined);
    try {
      await readCheck;
    } catch (error) {
      readCheck = undefined;
      logger.debug("databricks-mount:read-check-failed", {
        root,
        error: toError(error),
      });
      throw error;
    }
  };

  return new Proxy(filesystem, {
    get(target, property) {
      const value = Reflect.get(target, property, target);
      if (typeof value !== "function") return value;
      if (boundMethods.has(property)) return boundMethods.get(property);
      const delegated = value.bind(target) as (...args: unknown[]) => unknown;
      let method = delegated;
      if (readOperations.has(property)) {
        method = async (...args: unknown[]) => {
          await verifyRead();
          return delegated(...args);
        };
      } else if (writeOperations.has(property)) {
        method = async (...args: unknown[]) => {
          try {
            const result = await delegated(...args);
            if (!writeVerified) {
              writeVerified = true;
              logger.debug("databricks-mount:write-check-passed", { root });
            }
            return result;
          } catch (error) {
            if (!writeVerified) {
              logger.debug("databricks-mount:write-check-failed", {
                root,
                error: toError(error),
              });
            }
            throw error;
          }
        };
      }
      boundMethods.set(property, method);
      return method;
    },
  });
}

/**
 * Run every mount resolver for one request and merge mounts plus skill paths.
 * Later resolvers overwrite mount keys from earlier ones.
 */
async function resolveWorkspaceContribution(
  resolvers: WorkspaceMountResolver[],
  context: DatabricksWorkspaceContext,
): Promise<WorkspaceMountContribution> {
  const mounts: Record<string, WorkspaceFilesystem> = {};
  const skillPaths: string[] = [];

  for (const [index, resolver] of resolvers.entries()) {
    const contribution = await resolver(context);
    logger.debug("mounts:resolver", {
      index,
      mountKeys: Object.keys(contribution.mounts),
      skillPaths: contribution.skillPaths ?? [],
    });
    Object.assign(mounts, contribution.mounts);
    if (contribution.skillPaths?.length) {
      skillPaths.push(...contribution.skillPaths);
    }
  }

  logger.debug("mounts:merged", {
    mountKeys: Object.keys(mounts),
    skillPaths,
  });

  return {
    mounts,
    skillPaths,
    skillAliases: new Map(),
  };
}

/**
 * Dynamic filesystem resolver passed to Mastra {@link Workspace}.
 *
 * Returns a {@link CompositeFilesystem} over every path that resolved for the
 * request. An empty composite exposes no implicit local storage.
 */
async function resolveWorkspaceFilesystem(
  resolveContribution: (context: DatabricksWorkspaceContext) => Promise<WorkspaceMountContribution>,
  context: DatabricksWorkspaceContext,
  filesCache?: FilesCacheExports,
  sourceKey?: string,
  skillCacheSourceKey?: string,
): Promise<WorkspaceFilesystem> {
  const { mounts, skillAliases, skillPaths = [] } = await resolveContribution(context);
  const mountKeys = Object.keys(mounts);
  if (mountKeys.length === 0) {
    logger.debug("filesystem:empty", {
      hasRequestContext: Boolean(context.requestContext),
    });
    return filesystems(new MemoryFileSystem({ root: "/", readOnly: true }), {
      readOnly: true,
    });
  }
  logger.debug("filesystem:composite", { mountKeys });
  const load = (onMutation?: (paths: readonly string[]) => void | Promise<void>) =>
    new MountedCompositeFilesystem({ mounts }, skillAliases, onMutation);
  if (!filesCache) return load();
  const scoped = await resolveFilesCacheScope(context);
  if (!scoped) return load();
  const skillPathsKey =
    skillCacheSourceKey && skillPaths.length > 0 ? `skill-paths:${skillCacheSourceKey}` : undefined;
  const cache = skillPathsKey ? await filesCache.forScope(scoped.scope) : undefined;
  return filesCache.forFileSystem(scoped.scope, { paths: mountKeys, key: sourceKey }, () =>
    load(
      skillPathsKey && cache
        ? (changedPaths) => {
            if (
              changedPaths.some((changedPath) =>
                skillPaths.some(
                  (skillPath) =>
                    isWithinRoot(skillPath, changedPath) || isWithinRoot(changedPath, skillPath),
                ),
              )
            ) {
              return cache.invalidate(skillPathsKey);
            }
          }
        : undefined,
    ),
  );
}

/**
 * Expand configured skill paths into validated skill directories. Malformed
 * skills are skipped, identifier-only failures receive virtual normalized paths,
 * and earlier configured roots retain precedence over later roots.
 */
async function resolveDistinctSkillPaths(
  filesystem: WorkspaceFilesystem,
  paths: readonly string[],
  excludedSkillNames: ReadonlySet<string>,
): Promise<string[]> {
  const selected = new Map<string, string>();
  for (const path of paths) {
    try {
      const entries = await filesystem.readdir(path);
      const candidates = entries.some((entry) => entry.type === "file" && entry.name === "SKILL.md")
        ? [path]
        : entries
            .filter((entry) => entry.type === "directory")
            .map((entry) => posixPath.join(path, entry.name));
      for (const candidate of candidates) {
        const skillFile = posixPath.join(candidate, "SKILL.md");
        if (!(await filesystem.exists(skillFile))) continue;
        const content = await filesystem.readFile(skillFile, { encoding: "utf8" });
        const resolved = resolveSkillContent(String(content), basename(candidate));
        if (!resolved.ok) {
          logger.warn("workspace-skill:skipped", {
            path: skillFile,
            errors: resolved.errors,
          });
          continue;
        }
        if (excludedSkillNames.has(resolved.name) || selected.has(resolved.name)) continue;
        let selectedPath = candidate;
        if (resolved.normalized) {
          if (!(filesystem instanceof MountedCompositeFilesystem)) {
            logger.warn("workspace-skill:skipped", {
              path: skillFile,
              errors: ["Skill identifier requires normalization on an unsupported filesystem"],
            });
            continue;
          }
          const aliasPath = posixPath.join(posixPath.dirname(candidate), resolved.name);
          if (aliasPath !== candidate && (await filesystem.exists(aliasPath))) {
            logger.warn("workspace-skill:skipped", {
              path: skillFile,
              errors: [`Normalized skill path already exists: ${aliasPath}`],
            });
            continue;
          }
          filesystem.registerSkillAlias(aliasPath, candidate, resolved.content);
          selectedPath = aliasPath;
          logger.warn("workspace-skill:normalized", {
            path: skillFile,
            name: resolved.originalName,
            normalizedName: resolved.name,
          });
        }
        selected.set(resolved.name, selectedPath);
      }
    } catch (error) {
      logger.debug("skill-path:skipped", {
        path,
        error: toError(error),
      });
    }
  }
  return [...selected.values()];
}

/** Memoize one complete mount contribution for each request context. */
function contributionResolver(
  resolvers: WorkspaceMountResolver[],
): (context: DatabricksWorkspaceContext) => Promise<WorkspaceMountContribution> {
  const scoped = new WeakMap<RequestContext, Promise<WorkspaceMountContribution>>();
  let unscoped: Promise<WorkspaceMountContribution> | undefined;
  return (context) => {
    if (!context.requestContext) {
      unscoped ??= resolveWorkspaceContribution(resolvers, context);
      return unscoped;
    }
    const existing = scoped.get(context.requestContext);
    if (existing) return existing;
    const pending = resolveWorkspaceContribution(resolvers, context);
    scoped.set(context.requestContext, pending);
    return pending;
  };
}
