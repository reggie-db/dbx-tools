/**
 * Repository, package, bundle, and project discovery for Node and Bun tools.
 *
 * This module is the shared owner for working-directory normalization, project
 * roots, repository URLs, package names, and Databricks bundle context. Reuse it
 * instead of adding package-local root-marker walks or Git remote parsing.
 *
 * @module
 */

import { spawnSync } from "node:child_process";
import { Stats, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
  parse,
  parseRecord,
  type UrlBuilder,
  urlBuilder,
  isRecord,
  trimToNull,
} from "@dbx-tools/shared-core";
import { parse as parseYaml } from "yaml";
import { cachedRecord, statSync as fileStatSync } from "./file.ts";

const ROOT_MARKERS = [
  ".projenrc.ts",
  ".projenrc.js",
  ".projenrc.mjs",
  ".projenrc.cjs",
  "package.json",
] as const;

/** Resolve a blank, null, omitted, relative, or absolute cwd to an absolute path. */
export function resolveWorkingDirectory(cwd?: string | null): string {
  return resolve(trimToNull(cwd) ?? process.cwd());
}

/** A command's stdout, classified as a filesystem path and/or a URL. */
export interface ProjectContext {
  readonly output?: string;
  /** Whether the command exited successfully. */
  readonly success: boolean;
  /** `output` when it names something on disk. */
  readonly path?: string;
  /** `file.statSync` of {@link path}, when it exists. */
  readonly pathStats?: Stats;
  /**
   * `output` parsed into a chainable {@link net.UrlBuilder}, when it is a real
   * network URL - a non-blank scheme (not `file:`) AND a non-blank hostname.
   * Bare paths, scp-like `git@host:...` remotes, and `file:` URLs stay unset.
   */
  readonly url?: UrlBuilder;
}

/**
 * because this is crucial do not use exec.spawnSync
 *
 * Run `command args` in `cwd` and classify its stdout: `path` + `pathStats` when
 * the output names something on disk, `url` (a {@link net.UrlBuilder}) when it
 * parses as a real network URL. Empty {@link ProjectContext} on a non-zero exit
 * or empty output.
 */
interface ProjectCommandOptions {
  readonly cache?: boolean;
  readonly env?: NodeJS.ProcessEnv;
}

function projectContextCommandOutput(
  command: string,
  args: string[],
  cwd: string,
  env?: NodeJS.ProcessEnv,
): ProjectContext {
  const result = spawnSync(command, args, {
    cwd,
    env: env ?? process.env,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const output = result?.stdout?.toString()?.trim();
  if (result.status === 0 && output) {
    const pathStats = fileStatSync(output);
    // Only an EXPLICIT `scheme://...` counts as a URL. `urlBuilder` otherwise
    // synthesizes one (a bare `example.com` -> `https://…`, an absolute path ->
    // `http://localhost/…`), which would mislabel directory outputs and bare
    // tokens - so gate on the raw output already carrying a scheme + authority.
    const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(output) ? urlBuilder(output) : undefined;
    return { output, path: pathStats ? output : undefined, pathStats, success: true, url };
  }
  return { output, success: result.status === 0 };
}

const projectCommandCache = new Map<string, ProjectContext>();

function projectContextCommand(
  command: string,
  args: string[],
  cwd?: string,
  options: ProjectCommandOptions = {},
): ProjectContext {
  const resolved = resolveWorkingDirectory(cwd);
  const cache = options.cache ?? (!options.env && resolved === resolveWorkingDirectory());
  const key = cache ? JSON.stringify([resolved, command, ...args]) : undefined;
  if (key !== undefined) {
    const cached = projectCommandCache.get(key);
    if (cached !== undefined) return cached;
  }
  const value = projectContextCommandOutput(command, args, resolved, options.env);
  if (key !== undefined) projectCommandCache.set(key, value);
  return value;
}

function projectCommand(command: string) {
  const context = (args: string[], cwd?: string, options?: ProjectCommandOptions): ProjectContext =>
    projectContextCommand(command, args, cwd, options);
  return {
    context,
    output(args: string[], cwd?: string, options?: ProjectCommandOptions): string | undefined {
      return trimToNull(context(args, cwd, options).output) ?? undefined;
    },
    root(args: string[], cwd: string): string | undefined {
      const parsed = context(args, cwd);
      return parsed.pathStats?.isDirectory() ? parsed.path : undefined;
    },
    succeeds(args: string[], cwd?: string, options?: ProjectCommandOptions): boolean {
      return context(args, cwd, options).success;
    },
  };
}

const gitCommand = projectCommand("git");
const ghCommand = projectCommand("gh");
const npmCommand = projectCommand("npm");
const sshCommand = projectCommand("ssh");

function gitRemoteUrl(cwd?: string, remote = "origin", refresh = false): string | undefined {
  return gitCommand.output(["remote", "get-url", remote], cwd, { cache: !refresh });
}

/**
 * Closest directory with a `package.json` or `node_modules`, matching `npm prefix`.
 *
 * Lifecycle scripts from npm and Bun set `npm_config_local_prefix` to that
 * directory. Read it first when resolving this process's cwd so a missing npm
 * CLI is not required. `npm_config_prefix` / `PREFIX` are the global install
 * prefix and must not be used here.
 *
 * Bun has no prefix command (`bun pm bin` is the `.bin` directory). pnpm's
 * `prefix` command is unimplemented; `pnpm root` prints `node_modules`.
 */
function npmRoot(cwd?: string): string | undefined {
  const resolved = resolveWorkingDirectory(cwd);
  if (resolved === resolveWorkingDirectory()) {
    const fromEnv = envDirectory(process.env.npm_config_local_prefix);
    if (fromEnv) return fromEnv;
  }
  return npmCommand.root(["prefix"], resolved);
}

function envDirectory(value: string | undefined): string | undefined {
  const path = trimToNull(value);
  if (!path) return undefined;
  const resolved = resolve(path);
  return fileStatSync(resolved)?.isDirectory() ? resolved : undefined;
}

function gitRoot(cwd?: string): string | undefined {
  const resolved = resolveWorkingDirectory(cwd);
  return gitCommand.root(["rev-parse", "--show-toplevel"], resolved);
}

/** Resolve the nearest project root without walking above its npm or Git boundary. */
export function root(cwd?: string): string | undefined {
  const resolved = resolveWorkingDirectory(cwd);
  let current = resolved;

  if (!fileStatSync(current)?.isDirectory()) {
    current = dirname(current);
  }
  const boundaries = new Set(
    [npmBoundary(resolved), gitRoot(resolved)]
      .filter((path): path is string => path !== undefined)
      .map((path) => resolve(path)),
  );
  const hasBoundary = boundaries.size > 0;
  let best: { dir: string; priority: number } | undefined;
  while (true) {
    for (const [priority, marker] of ROOT_MARKERS.entries()) {
      if (fileStatSync(join(current, marker))?.isFile()) {
        if (
          best === undefined ||
          priority < best.priority ||
          (priority === best.priority && current.length < best.dir.length)
        ) {
          best = { dir: current, priority };
        }
        break;
      }
    }
    if (!hasBoundary && best) {
      return best.dir;
    }
    if (boundaries.has(current)) {
      return best?.dir;
    }
    const parent = dirname(current);
    if (parent === current) {
      return best?.dir;
    }
    current = parent;
  }
}

function npmBoundary(cwd: string): string | undefined {
  const candidate = npmRoot(cwd);
  if (!candidate) return undefined;
  const resolved = resolve(candidate);
  if (fileStatSync(join(resolved, "package.json"))?.isFile()) return resolved;
  if (fileStatSync(join(resolved, "node_modules"))?.isDirectory()) return resolved;
  return undefined;
}

/**
 * Parse a git remote URL (`https://...`, `git@host:owner/repo.git`, etc.) and
 * return the repo segment, stripping any `.git` suffix. Returns `undefined` for
 * empty or unparsable input.
 */
export function parseGitRemote(url: string): string | undefined {
  const trimmed = url.trim();
  if (!trimmed) return undefined;

  const scp = /^[^@]+@[^:]+:(.+)$/i.exec(trimmed);
  if (scp) return lastPathSegment(scp[1] ?? "");

  try {
    const normalized = trimmed.replace(/\.git$/i, "");
    const pathname = new URL(normalized).pathname;
    const segment = pathname.split("/").filter(Boolean).at(-1);
    return segment ? lastPathSegment(segment) : undefined;
  } catch {
    return undefined;
  }
}

function lastPathSegment(path: string): string {
  const segment = path.split("/").filter(Boolean).at(-1) ?? path;
  return segment.replace(/\.git$/i, "");
}

/**
 * Yield candidate project-root directories for `cwd`, in priority order: the
 * `npm prefix`, the git top-level, then `cwd` itself. Duplicates are skipped;
 * only existing directories are yielded (except the final `cwd` fallback).
 */
export function* resolveProjectRoots(cwd?: string): Generator<string> {
  const base = resolveWorkingDirectory(cwd);
  const seen = new Set<string>();
  for (const candidate of [npmRoot(base), gitRoot(base)]) {
    if (!candidate) continue;
    const dir = resolve(candidate);
    if (seen.has(dir)) continue;
    seen.add(dir);
    if (fileStatSync(dir)?.isDirectory()) yield dir;
  }
  if (!seen.has(base)) yield base;
}

/** The nearest ancestor of `cwd` (from {@link resolveProjectRoots}) with a `package.json`. */
function workspaceRoot(cwd?: string): string {
  let last: string | undefined;
  for (const dir of resolveProjectRoots(cwd)) {
    if (fileStatSync(resolve(dir, "package.json"))?.isFile()) return dir;
    last = dir;
  }
  return last ?? resolveWorkingDirectory(cwd);
}

/**
 * Resolve a human-friendly project name for the repo rooted at `cwd`:
 * `package.json` `name`, then the git remote's repo name, then the root
 * directory's basename.
 */
export function name(cwd?: string): string {
  const resolved = resolveWorkingDirectory(cwd);
  const rootDir = workspaceRoot(resolved);

  const fromPackage = readPackageName(resolve(rootDir, "package.json"));
  if (fromPackage) return fromPackage;

  const remote = gitRemoteUrl(rootDir);
  const fromGit = remote ? parseGitRemote(remote) : undefined;
  if (fromGit) return fromGit;

  return basename(rootDir);
}

/**
 * The GitHub CLI's canonical repo URL - the easy path. `gh` already resolves the
 * true host (no ssh-alias parsing) and prints a clean `https://host/owner/repo`.
 * `undefined` when `gh` is absent, unauthenticated, or the dir isn't a GH repo.
 */
function repositoryUrlFromGh(cwd?: string): string | undefined {
  const account = resolveProjectGhAccount(cwd);
  if (!account) return undefined;
  const out = ghCommand.output(
    ["repo", "view", account.remote.repository, "--json", "url"],
    account.root,
    { cache: true, env: account.env },
  );
  return trimToNull(parseRecord(out)?.url) ?? undefined;
}

/** Resolve an ssh host alias (`~/.ssh/config`) to its effective `hostname` via `ssh -G`. */
function resolveSshHostName(host: string, cwd?: string, refresh = false): string | undefined {
  const line = sshCommand
    .context(["-G", host], cwd, { cache: !refresh })
    .output?.split("\n")
    .find((l) => /^hostname\s/i.test(l.trim()));
  const name = line?.trim().split(/\s+/)[1];
  return name && name !== host ? name : undefined;
}

/** Parsed GitHub-style remote coordinates. */
export interface ProjectGhRemote {
  /** Account hinted by an SSH alias such as `git@github-work:`. */
  readonly accountHint?: string;
  /** Host written in the remote before SSH alias resolution. */
  readonly host: string;
  /** `owner/repository` path. */
  readonly repository: string;
}

/** Authenticated GitHub CLI account selected for one project remote. */
export interface ProjectGhAccount {
  /** Environment to pass to every `gh` command for this project. */
  readonly env: NodeJS.ProcessEnv;
  /** Actual GitHub host selected from `gh auth status`. */
  readonly host: string;
  /** Authenticated GitHub login. */
  readonly login: string;
  /** Parsed project remote. */
  readonly remote: ProjectGhRemote;
  /** Resolved project directory used for command execution. */
  readonly root: string;
}

/** Options for cached project GitHub-account resolution. */
export interface ResolveProjectGhAccountOptions {
  /** Git remote name. Defaults to `origin`. */
  readonly remote?: string;
  /** Re-read git, SSH, and GitHub CLI state instead of using the process cache. */
  readonly refresh?: boolean;
}

/** Parse HTTPS, SSH URL, or scp-like GitHub remote coordinates. */
export function parseProjectGhRemote(remoteUrl: string): ProjectGhRemote | undefined {
  const value = remoteUrl.trim().replace(/\.git$/i, "");
  const https = /^https?:\/\/([^/]+)\/([^/]+)\/([^/]+)$/i.exec(value);
  if (https) return { host: https[1]!, repository: `${https[2]}/${https[3]}` };
  const ssh = /^(?:ssh:\/\/)?git@([^/:]+)[:/]([^/]+)\/([^/]+)$/i.exec(value);
  if (!ssh) return undefined;
  const accountHint = /^github-(.+)$/i.exec(ssh[1]!)?.[1];
  return {
    ...(accountHint ? { accountHint } : {}),
    host: ssh[1]!,
    repository: `${ssh[2]}/${ssh[3]}`,
  };
}

const projectGhAccountCache = new Map<string, ProjectGhAccount | null>();

/**
 * Resolve and cache the authenticated `gh` account that can access a project's
 * remote. SSH alias account hints win, followed by the active account on the
 * effective SSH/HTTPS host, then other authenticated accounts. Every candidate
 * is verified against the repository before it is returned.
 */
export function resolveProjectGhAccount(
  cwd?: string,
  options: ResolveProjectGhAccountOptions = {},
): ProjectGhAccount | undefined {
  const root = resolveWorkingDirectory(cwd);
  const remoteName = trimToNull(options.remote) ?? "origin";
  const key = JSON.stringify([root, remoteName, homedir(), process.env.GH_CONFIG_DIR ?? ""]);
  if (!options.refresh && projectGhAccountCache.has(key)) {
    return projectGhAccountCache.get(key) ?? undefined;
  }
  const remoteUrl = gitRemoteUrl(root, remoteName, options.refresh);
  if (!remoteUrl) return undefined;
  const remote = parseProjectGhRemote(remoteUrl);
  if (!remote) return undefined;
  const effectiveHost = resolveSshHostName(remote.host, root, options.refresh) ?? remote.host;

  const status = ghCommand.output(["auth", "status", "--json", "hosts"], root, {
    cache: false,
  });
  if (!status) {
    projectGhAccountCache.set(key, null);
    return undefined;
  }
  const parsed = parse<{
    hosts?: Record<
      string,
      Array<{ active?: boolean; host?: string; login?: string; state?: string }>
    >;
  }>(status);
  if (!parsed) {
    projectGhAccountCache.set(key, null);
    return undefined;
  }
  const accounts = Object.entries(parsed.hosts ?? {}).flatMap(([host, entries]) =>
    entries
      .filter((entry) => entry.state === "success" && entry.login)
      .map((entry) => ({
        active: entry.active === true,
        host: entry.host ?? host,
        login: entry.login!,
      })),
  );
  accounts.sort((left, right) => {
    const rank = (account: (typeof accounts)[number]): number => {
      if (remote.accountHint && account.login === remote.accountHint) return 0;
      if (account.host === effectiveHost && account.active) return 1;
      if (account.host === effectiveHost) return 2;
      if (account.active) return 3;
      return 4;
    };
    return rank(left) - rank(right);
  });

  for (const account of accounts) {
    const token = ghCommand.output(
      ["auth", "token", "--hostname", account.host, "--user", account.login],
      root,
      { cache: false },
    );
    if (!token) continue;
    const env = { ...process.env, GH_HOST: account.host, GH_TOKEN: token };
    if (
      !ghCommand.succeeds(
        ["api", "--hostname", account.host, `repos/${remote.repository}`, "--silent"],
        root,
        { cache: false, env },
      )
    ) {
      continue;
    }
    const selected = { env, host: account.host, login: account.login, remote, root };
    projectGhAccountCache.set(key, selected);
    return selected;
  }
  projectGhAccountCache.set(key, null);
  return undefined;
}

/**
 * Fallback: normalize `git remote get-url origin` to a plain
 * `https://host/owner/repo` URL. scp-like / `ssh://` / `git://` /
 * embedded-credential forms are rewritten to https, and an ssh host alias is
 * followed to its real hostname.
 */
function repositoryUrlFromGit(cwd?: string): string | undefined {
  const raw = gitRemoteUrl(cwd);
  if (!raw) return undefined;

  // Normalize the scheme to https at the string level first: the WHATWG `URL`
  // parser can't convert a non-special scheme (`ssh`/`git`) to `https` (the
  // `protocol` setter no-ops), and scp-like `git@host:owner/repo` isn't a URL at
  // all. Rewrite both into an `https://` string, then let {@link net.urlBuilder}
  // own the structured edits (strip credentials, swap the host).
  let https = raw.replace(/^git\+/, "");
  const scp = /^[^@]+@([^:]+):(.+)$/.exec(https);
  if (scp) https = `https://${scp[1]}/${scp[2]}`;
  https = https.replace(/^(ssh|git):\/\//, "https://");

  let builder = urlBuilder(https);
  if (!builder) return undefined;
  // Drop any embedded `user[:pass]@` credentials.
  if (builder.username || builder.password) {
    builder = builder.with("username", "").with("password", "");
  }
  // Follow an ssh host alias to the true host.
  const realHost = resolveSshHostName(builder.hostname, cwd);
  if (realHost) builder = builder.with("hostname", realHost);

  return `${builder.origin}${builder.pathname.replace(/\.git$/, "")}`;
}

/**
 * The repo's canonical remote URL, or `undefined` when there is no git remote.
 * Normalizes `git remote get-url origin` locally first, including SSH aliases,
 * and only asks `gh repo view` when the remote cannot be parsed. This keeps
 * authenticated GitHub account discovery lazy for callers that actually need
 * it. A blank, omitted, or explicitly current `cwd` reuses cached command
 * probes; another resolved directory executes directly.
 *
 * @param cwd - directory to resolve from (defaults to `process.cwd()`).
 * @param format - `"https"` (default) yields `https://host/owner/repo`;
 *   `"npm"` yields npm's `git+https://host/owner/repo.git` form (for a
 *   `package.json` `repository.url` that passes npm provenance).
 */
export function repositoryUrl(cwd?: string, format: "https" | "npm" = "https"): string | undefined {
  const resolved = resolveWorkingDirectory(cwd);
  const https = repositoryUrlFromGit(resolved) ?? repositoryUrlFromGh(resolved);
  if (!https) return undefined;
  return format === "npm" ? `git+${https.replace(/\.git$/, "")}.git` : https;
}

/** Public npm, used only after env, npmrc, bunfig, and pnpm yaml miss. */
const DEFAULT_NPM_REGISTRY = "https://registry.npmjs.org/";

/** Inputs that control active npm registry discovery. */
export type NpmRegistryOptions = {
  /** Skip public npmjs.org so callers can detect a configured override. */
  overrideOnly?: boolean;
  /**
   * Read `npm_config_registry`, `NPM_CONFIG_REGISTRY`, and `BUN_CONFIG_REGISTRY`
   * first. Defaults to true so the same cascade a package manager uses is the
   * default.
   */
  envVars?: boolean;
};

const npmRegistryCache = new Map<string, UrlBuilder | undefined>();

/**
 * The active npm registry as a chainable {@link net.UrlBuilder}.
 *
 * Resolution is manager-agnostic and memoized per cwd plus options: environment
 * variables, then `.npmrc` (project ancestors, user, global), then Bun
 * `bunfig.toml` `install.registry`, then pnpm workspace/global YAML, then
 * `https://registry.npmjs.org/`. `overrideOnly` skips that public default.
 */
export function npmRegistry(
  cwd?: string | null,
  options?: NpmRegistryOptions,
): UrlBuilder | undefined {
  const resolved = resolveWorkingDirectory(cwd);
  const envVars = options?.envVars !== false;
  const overrideOnly = Boolean(options?.overrideOnly);
  const key = JSON.stringify([
    resolved,
    overrideOnly,
    envVars,
    homedir(),
    process.env.NPM_CONFIG_USERCONFIG ?? "",
    process.env.NPM_CONFIG_GLOBALCONFIG ?? "",
    process.env.PREFIX ?? "",
    envVars ? (process.env.npm_config_registry ?? "") : "",
    envVars ? (process.env.NPM_CONFIG_REGISTRY ?? "") : "",
    envVars ? (process.env.BUN_CONFIG_REGISTRY ?? "") : "",
  ]);
  if (npmRegistryCache.has(key)) return npmRegistryCache.get(key);
  const value = resolveNpmRegistry(resolved, { overrideOnly, envVars });
  npmRegistryCache.set(key, value);
  return value;
}

function resolveNpmRegistry(
  cwd: string,
  options: { overrideOnly: boolean; envVars: boolean },
): UrlBuilder | undefined {
  for (const candidate of npmRegistryCandidates(cwd, options.envVars)) {
    const url = toRegistryUrl(candidate, options.overrideOnly);
    if (url) return url;
  }
  return toRegistryUrl(DEFAULT_NPM_REGISTRY, options.overrideOnly);
}

function* npmRegistryCandidates(cwd: string, envVars: boolean): Generator<string | undefined> {
  if (envVars) {
    yield process.env.npm_config_registry;
    yield process.env.NPM_CONFIG_REGISTRY;
    yield process.env.BUN_CONFIG_REGISTRY;
  }
  for (const dir of ancestorDirs(cwd)) {
    yield readNpmrcRegistry(join(dir, ".npmrc"));
  }
  yield readNpmrcRegistry(process.env.NPM_CONFIG_USERCONFIG ?? join(homedir(), ".npmrc"));
  yield readNpmrcRegistry(process.env.NPM_CONFIG_GLOBALCONFIG ?? defaultGlobalNpmrc());
  for (const dir of ancestorDirs(cwd)) {
    yield readBunfigRegistry(join(dir, "bunfig.toml"));
  }
  yield readBunfigRegistry(join(homedir(), "bunfig.toml"));
  for (const dir of ancestorDirs(cwd)) {
    yield readYamlRegistry(join(dir, "pnpm-workspace.yaml"));
  }
  for (const path of pnpmGlobalConfigPaths()) {
    yield readYamlRegistry(path);
  }
}

function toRegistryUrl(
  candidate: string | undefined,
  overrideOnly: boolean,
): UrlBuilder | undefined {
  const trimmed = trimToNull(candidate);
  if (!trimmed) return undefined;
  const url = urlBuilder(trimmed);
  if (!url) return undefined;
  if (overrideOnly && isPublicNpmRegistry(url)) return undefined;
  return url;
}

function isPublicNpmRegistry(url: UrlBuilder | URL): boolean {
  return url.hostname.replace(/\.$/, "") === "registry.npmjs.org";
}

/**
 * Validate that `value` names a configured, non-public HTTP(S) npm registry and
 * return its normalized URL. Throws when the registry is missing, public npm,
 * or not an HTTP(S) URL.
 */
export function requireCorporateNpmRegistry(value: string | undefined): string {
  const message = "A configured corporate npm registry is required.";
  if (!trimToNull(value)) throw new Error(message);
  let registry: URL;
  try {
    registry = new URL(value!.trim());
  } catch (error) {
    throw new Error(message, { cause: error });
  }
  if (!["http:", "https:"].includes(registry.protocol) || isPublicNpmRegistry(registry)) {
    throw new Error(message);
  }
  return registry.toString();
}

function* ancestorDirs(cwd: string): Generator<string> {
  let current = cwd;
  while (true) {
    yield current;
    const parent = dirname(current);
    if (parent === current) return;
    current = parent;
  }
}

function defaultGlobalNpmrc(): string {
  if (process.platform === "win32") {
    return join(process.env.PROGRAMDATA ?? "C:\\ProgramData", "npm", "etc", "npmrc");
  }
  return join(process.env.PREFIX ?? "/usr/local", "etc", "npmrc");
}

function pnpmGlobalConfigPaths(): string[] {
  const home = homedir();
  if (process.platform === "darwin") {
    return [join(home, "Library/Preferences/pnpm/config.yaml")];
  }
  if (process.platform === "win32") {
    return [join(process.env.LOCALAPPDATA ?? join(home, "AppData/Local"), "pnpm/config.yaml")];
  }
  return [join(home, ".config/pnpm/config.yaml")];
}

function readNpmrcRegistry(path: string): string | undefined {
  return cachedRecord(`npmrc-registry:${path}`, () => {
    const text = readTextFile(path);
    const registry = text ? parseIniRegistry(text) : undefined;
    return registry ? { registry } : undefined;
  })?.registry;
}

function readBunfigRegistry(path: string): string | undefined {
  return cachedRecord(`bunfig-registry:${path}`, () => {
    const text = readTextFile(path);
    const registry = text ? parseBunfigRegistry(text) : undefined;
    return registry ? { registry } : undefined;
  })?.registry;
}

function readYamlRegistry(path: string): string | undefined {
  return cachedRecord(`yaml-registry:${path}`, () => {
    const text = readTextFile(path);
    if (!text) return undefined;
    const parsed = parseYaml(text);
    if (!isRecord(parsed)) return undefined;
    const registry = yamlRegistry(parsed);
    return registry ? { registry } : undefined;
  })?.registry;
}

function readTextFile(path: string): string | undefined {
  if (!fileStatSync(path)?.isFile()) return undefined;
  return readFileSync(path, "utf8");
}

/** Parse a `registry=` assignment from npmrc / ini text. */
function parseIniRegistry(text: string): string | undefined {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    if (line.slice(0, eq).trim() !== "registry") continue;
    return unquoteIniValue(line.slice(eq + 1));
  }
  return undefined;
}

/**
 * Read Bun `install.registry` from a bunfig.toml. Table form
 * `[install.registry]` with `url = "..."` is accepted; scoped maps are ignored.
 */
function parseBunfigRegistry(text: string): string | undefined {
  let section = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = stripTomlComment(raw).trim();
    if (!line) continue;
    const header = /^\[([^\]]+)\]$/.exec(line);
    if (header) {
      section = header[1]!.trim();
      continue;
    }
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = unquoteIniValue(line.slice(eq + 1));
    if (section === "install" && key === "registry" && !value.startsWith("{")) return value;
    if (section === "install.registry" && key === "url") return value;
    if (!section && key === "install.registry") return value;
  }
  return undefined;
}

function yamlRegistry(data: Record<string, unknown>): string | undefined {
  if (typeof data.registry === "string") return data.registry;
  const registries = data.registries;
  if (isRecord(registries) && typeof registries.default === "string") {
    return registries.default;
  }
  return undefined;
}

function unquoteIniValue(value: string): string {
  const trimmed = value.trim();
  const comment = trimmed.search(/\s+#/);
  const raw = comment === -1 ? trimmed : trimmed.slice(0, comment).trim();
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1);
  }
  return raw;
}

function stripTomlComment(line: string): string {
  const hash = line.indexOf("#");
  return hash === -1 ? line : line.slice(0, hash);
}

function readPackageName(pkgPath: string): string | undefined {
  if (!fileStatSync(pkgPath)?.isFile()) return undefined;
  return trimToNull(parseRecord(readFileSync(pkgPath, "utf8"))?.name) ?? undefined;
}
