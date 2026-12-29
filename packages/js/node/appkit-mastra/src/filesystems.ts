/**
 * Mastra workspace filesystem adapters.
 *
 * {@link filesystems} wraps any portable `@dbx-tools/shared-fs` {@link FileSystem}
 * (local disk, Databricks, memory, …) as a Mastra {@link MastraFilesystem}.
 * {@link scratchFilesystem} always returns a fresh {@link localFS.tmpFS} mount
 * (random id root) when Mastra needs a filesystem and no other mount resolved.
 *
 * @module
 */

import { scratchFS } from "@dbx-tools/fs";
import { FileSystemError, basename, dirname, normalize } from "@dbx-tools/shared-fs";
import type {
  FileEntry as SharedFileEntry,
  FileStat as SharedFileStat,
  FileSystem,
} from "@dbx-tools/shared-fs";
import {
  DirectoryNotEmptyError,
  DirectoryNotFoundError,
  FileExistsError,
  FileNotFoundError,
  IsDirectoryError,
  CompositeFilesystem,
  MastraFilesystem,
  NotDirectoryError,
  PermissionError,
  WorkspaceReadOnlyError,
} from "@mastra/core/workspace";
import type {
  CompositeFilesystemConfig,
  CopyOptions,
  FileContent,
  FileEntry,
  FileStat,
  FilesystemInfo,
  ListOptions,
  MastraFilesystemOptions,
  ProviderStatus,
  ReadOptions,
  RemoveOptions,
  WriteOptions,
} from "@mastra/core/workspace";

import { withMastraSpan } from "./_telemetry.ts";

type FileSystemMutationListener = (paths: readonly string[]) => void | Promise<void>;

/** Options for {@link filesystems} / {@link MastraFileSystemAdapter}. */
export interface MastraFileSystemAdapterOptions extends MastraFilesystemOptions {
  /** Override the Mastra filesystem id. Defaults to the source {@link FileSystem.id}. */
  id?: string;

  /** Override the Mastra display name. Defaults to `MastraFileSystemAdapter`. */
  name?: string;

  /** Human-friendly mount name surfaced by composite filesystem listings. */
  displayName?: string;

  /** Mount description surfaced by composite filesystem listings and help. */
  description?: string;

  /** Replace the generated filesystem usage instructions. */
  instructions?: string;

  /**
   * Override the Mastra provider id. Defaults to the source
   * {@link FileSystem.backend}.
   */
  provider?: string;

  /**
   * Force read-only mounts even when the source filesystem allows writes.
   * The source {@link FileSystem.readOnly} flag still applies either way.
   */
  readOnly?: boolean;
}

/** Shared virtual skill aliases used by composite filesystems for one request. */
export type SkillAliasRegistry = Map<string, { sourcePath: string; skillContent: string }>;

/**
 * Wrap a portable {@link FileSystem} as a Mastra {@link MastraFilesystem}.
 *
 * @example
 * ```ts
 * import { filesystems } from "@dbx-tools/appkit-mastra";
 * import { DatabricksFileSystem } from "@dbx-tools/databricks";
 * import { localFS } from "@dbx-tools/fs";
 *
 * const volume = filesystems.filesystems(
 *   new DatabricksFileSystem({ root: "/Volumes/main/default/assets" }),
 * );
 * const scratch = filesystems.filesystems(localFS.tmpFS("agent-job"));
 * ```
 */
export function filesystems(
  fs: FileSystem,
  options: MastraFileSystemAdapterOptions = {},
): MastraFileSystemAdapter {
  return new MastraFileSystemAdapter(fs, options);
}

/**
 * Thin Mastra {@link MastraFilesystem} adapter over a `@dbx-tools/shared-fs`
 * {@link FileSystem}. Identity fields are getters that read the source on
 * access; construction does not snapshot them.
 */
export class MastraFileSystemAdapter extends MastraFilesystem {
  status: ProviderStatus = "pending";

  private readonly fs: FileSystem;
  private readonly options: MastraFileSystemAdapterOptions;

  constructor(fs: FileSystem, options: MastraFileSystemAdapterOptions = {}) {
    super({
      name: options.name ?? "MastraFileSystemAdapter",
      onInit: options.onInit,
      onDestroy: options.onDestroy,
    });
    this.fs = fs;
    this.options = options;
  }

  get id(): string {
    return this.options.id ?? this.fs.id;
  }

  get name(): string {
    return this.options.name ?? "MastraFileSystemAdapter";
  }

  get provider(): string {
    return this.options.provider ?? this.fs.backend;
  }

  get displayName(): string | undefined {
    return this.options.displayName;
  }

  get description(): string | undefined {
    return this.options.description;
  }

  get readOnly(): boolean {
    return this.options.readOnly === true || this.fs.readOnly;
  }

  get basePath(): string {
    return this.fs.root;
  }

  override async init(): Promise<void> {
    await withMastraSpan("mastra.filesystem.init", this.traceAttributes("init"), () =>
      this.fs.init(),
    );
  }

  override async destroy(): Promise<void> {
    await withMastraSpan("mastra.filesystem.destroy", this.traceAttributes("destroy"), () =>
      this.fs.close(),
    );
  }

  getInfo(): FilesystemInfo<{ root: string; backend: string }> {
    return {
      id: this.id,
      name: this.name,
      provider: this.provider,
      status: this.status,
      readOnly: this.readOnly,
      metadata: { root: this.fs.root, backend: this.fs.backend },
    };
  }

  getInstructions(): string {
    if (this.options.instructions !== undefined) return this.options.instructions;
    return [
      ...(this.description ? [this.description] : []),
      `Files are served by a ${this.fs.backend} filesystem rooted at ${this.fs.root}.`,
      "Workspace paths are absolute within this mount (for example `/notes/report.md`).",
    ].join(" ");
  }

  async readFile(inputPath: string, options?: ReadOptions): Promise<string | Buffer> {
    return this.delegate("readFile", inputPath, async () => {
      if (/(?:^|\/)SKILL\.md$/.test(inputPath)) {
        await this.fs.stat(inputPath).catch(() => undefined);
      }
      const content = Buffer.from(await this.fs.readFile(inputPath));
      return options?.encoding ? content.toString(options.encoding) : content;
    });
  }

  async writeFile(inputPath: string, content: FileContent, options?: WriteOptions): Promise<void> {
    return this.delegateWrite("writeFile", inputPath, async () => {
      if (options?.recursive === false) {
        await this.assertParentExists(inputPath);
      }
      await this.fs.writeFile(inputPath, content, {
        overwrite: options?.overwrite ?? true,
      });
    });
  }

  async appendFile(inputPath: string, content: FileContent): Promise<void> {
    return this.delegateWrite("appendFile", inputPath, () =>
      this.fs.appendFile(inputPath, content),
    );
  }

  async deleteFile(inputPath: string, options?: RemoveOptions): Promise<void> {
    return this.delegateWrite("deleteFile", inputPath, () =>
      this.fs.deleteFile(inputPath, {
        force: options?.force,
        recursive: options?.recursive,
      }),
    );
  }

  async copyFile(src: string, dest: string, options?: CopyOptions): Promise<void> {
    return this.delegateWrite(
      "copyFile",
      dest,
      () => this.fs.copyFile(src, dest, { overwrite: options?.overwrite ?? true }),
      undefined,
      {
        "appkit.mastra.filesystem.source_path": src,
        "appkit.mastra.filesystem.destination_path": dest,
      },
    );
  }

  async moveFile(src: string, dest: string, options?: CopyOptions): Promise<void> {
    return this.delegateWrite(
      "moveFile",
      dest,
      () => this.fs.moveFile(src, dest, { overwrite: options?.overwrite ?? true }),
      undefined,
      {
        "appkit.mastra.filesystem.source_path": src,
        "appkit.mastra.filesystem.destination_path": dest,
      },
    );
  }

  async mkdir(inputPath: string, options?: { recursive?: boolean }): Promise<void> {
    return this.delegateWrite("mkdir", inputPath, () =>
      this.fs.mkdir(inputPath, { recursive: options?.recursive }),
    );
  }

  async rmdir(inputPath: string, options?: RemoveOptions): Promise<void> {
    return this.delegateWrite(
      "rmdir",
      inputPath,
      () =>
        this.fs.rmdir(inputPath, {
          force: options?.force,
          recursive: options?.recursive,
        }),
      { preferDirectory: true },
    );
  }

  async readdir(inputPath: string, options?: ListOptions): Promise<FileEntry[]> {
    return this.delegate(
      "readdir",
      inputPath,
      async () =>
        (
          await this.fs.readdir(inputPath, {
            recursive: options?.recursive,
            maxDepth: options?.maxDepth,
            extension: options?.extension,
          })
        ).map(toMastraEntry),
      { preferDirectory: true },
    );
  }

  async exists(inputPath: string): Promise<boolean> {
    return this.delegate("exists", inputPath, () => this.fs.exists(inputPath));
  }

  async stat(inputPath: string): Promise<FileStat> {
    return this.delegate("stat", inputPath, async () =>
      toMastraStat(await this.fs.stat(inputPath), inputPath),
    );
  }

  private async delegate<T>(
    operation: string,
    path: string,
    op: () => Promise<T>,
    options?: { preferDirectory?: boolean },
    attributes: Record<string, string> = {},
  ): Promise<T> {
    return withMastraSpan(
      `mastra.filesystem.${operation}`,
      this.traceAttributes(operation, path, attributes),
      async () => {
        await this.ensureReady();
        try {
          return await op();
        } catch (err) {
          this.rethrow(err, path, options);
        }
      },
    );
  }

  /** {@link delegate} for a mutation: refuse a read-only mount before doing any work. */
  private delegateWrite(
    operation: string,
    path: string,
    op: () => Promise<void>,
    options?: { preferDirectory?: boolean },
    attributes?: Record<string, string>,
  ): Promise<void> {
    return this.delegate(
      operation,
      path,
      async () => {
        if (this.readOnly) throw new WorkspaceReadOnlyError(operation);
        await op();
      },
      options,
      attributes,
    );
  }

  private traceAttributes(
    operation: string,
    path?: string,
    attributes: Record<string, string> = {},
  ): Record<string, string> {
    return {
      "appkit.mastra.filesystem.operation": operation,
      "appkit.mastra.filesystem.id": this.id,
      "appkit.mastra.filesystem.provider": this.provider,
      "appkit.mastra.filesystem.layer": "adapter",
      ...(path === undefined ? {} : { "appkit.mastra.filesystem.path": path }),
      ...attributes,
    };
  }

  /** When Mastra asks for non-recursive writes, require the parent directory. */
  private async assertParentExists(inputPath: string): Promise<void> {
    const parent = dirname(normalizeWorkspacePath(inputPath));
    if (parent === "/" || (await this.fs.exists(parent))) return;
    throw new DirectoryNotFoundError(parent);
  }

  private rethrow(err: unknown, inputPath: string, options?: { preferDirectory?: boolean }): never {
    if (
      err instanceof FileNotFoundError ||
      err instanceof DirectoryNotFoundError ||
      err instanceof FileExistsError ||
      err instanceof IsDirectoryError ||
      err instanceof NotDirectoryError ||
      err instanceof DirectoryNotEmptyError ||
      err instanceof PermissionError ||
      err instanceof WorkspaceReadOnlyError
    ) {
      throw err;
    }

    if (err instanceof FileSystemError) {
      throw mapSharedError(err, inputPath, options?.preferDirectory === true);
    }

    throw err;
  }
}

/**
 * Composite mount namespace whose virtual root has no repository-level
 * `.gitignore`. Mastra's list tool probes that relative file before walking;
 * an empty result keeps native ignore handling enabled without routing the
 * virtual-root lookup into an unrelated mount.
 */
export class MountedCompositeFilesystem extends CompositeFilesystem {
  private readonly skillAliases: SkillAliasRegistry;
  private readonly onMutation?: FileSystemMutationListener;

  constructor(
    config: CompositeFilesystemConfig,
    skillAliases: SkillAliasRegistry = new Map(),
    onMutation?: FileSystemMutationListener,
  ) {
    super(config);
    this.skillAliases = skillAliases;
    this.onMutation = onMutation;
  }

  /** Register a read-only virtual skill path backed by an existing source directory. */
  registerSkillAlias(aliasPath: string, sourcePath: string, skillContent: string): void {
    const alias = normalizeWorkspacePath(aliasPath);
    const source = normalizeWorkspacePath(sourcePath);
    this.skillAliases.set(alias, { sourcePath: source, skillContent });
  }

  override async readFile(inputPath: string, options?: ReadOptions): Promise<string | Buffer> {
    const resolved = this.resolveSkillAlias(inputPath);
    if (resolved?.relativePath === "SKILL.md") {
      return options?.encoding ? resolved.skillContent : Buffer.from(resolved.skillContent, "utf8");
    }
    if (
      (inputPath === ".gitignore" || inputPath === "/.gitignore") &&
      !this.getFilesystemForPath(inputPath)
    ) {
      return options?.encoding ? "" : Buffer.alloc(0);
    }
    return super.readFile(resolved?.sourcePath ?? inputPath, options);
  }

  override async readdir(inputPath: string, options?: ListOptions): Promise<FileEntry[]> {
    const resolved = this.resolveSkillAlias(inputPath);
    return super.readdir(resolved?.sourcePath ?? inputPath, options);
  }

  override async exists(inputPath: string): Promise<boolean> {
    const resolved = this.resolveSkillAlias(inputPath);
    return super.exists(resolved?.sourcePath ?? inputPath);
  }

  override async stat(inputPath: string): Promise<FileStat> {
    const resolved = this.resolveSkillAlias(inputPath);
    const stat = await super.stat(resolved?.sourcePath ?? inputPath);
    if (!resolved) return stat;
    const path = normalizeWorkspacePath(inputPath);
    return { ...stat, name: basename(path), path };
  }

  override async isFile(inputPath: string): Promise<boolean> {
    const resolved = this.resolveSkillAlias(inputPath);
    return super.isFile(resolved?.sourcePath ?? inputPath);
  }

  override async isDirectory(inputPath: string): Promise<boolean> {
    const resolved = this.resolveSkillAlias(inputPath);
    return super.isDirectory(resolved?.sourcePath ?? inputPath);
  }

  override async writeFile(
    inputPath: string,
    content: FileContent,
    options?: WriteOptions,
  ): Promise<void> {
    await this.mutate([inputPath], () => super.writeFile(inputPath, content, options));
  }

  override async appendFile(inputPath: string, content: FileContent): Promise<void> {
    await this.mutate([inputPath], () => super.appendFile(inputPath, content));
  }

  override async deleteFile(inputPath: string, options?: RemoveOptions): Promise<void> {
    await this.mutate([inputPath], () => super.deleteFile(inputPath, options));
  }

  override async copyFile(src: string, dest: string, options?: CopyOptions): Promise<void> {
    await this.mutate([dest], () => super.copyFile(src, dest, options));
  }

  override async moveFile(src: string, dest: string, options?: CopyOptions): Promise<void> {
    await this.mutate([src, dest], () => super.moveFile(src, dest, options));
  }

  override async mkdir(inputPath: string, options?: { recursive?: boolean }): Promise<void> {
    await this.mutate([inputPath], () => super.mkdir(inputPath, options));
  }

  override async rmdir(inputPath: string, options?: RemoveOptions): Promise<void> {
    await this.mutate([inputPath], () => super.rmdir(inputPath, options));
  }

  private async mutate(paths: readonly string[], operation: () => Promise<void>): Promise<void> {
    await operation();
    await this.onMutation?.(paths);
  }

  private resolveSkillAlias(inputPath: string):
    | {
        sourcePath: string;
        relativePath: string;
        skillContent: string;
      }
    | undefined {
    const path = normalizeWorkspacePath(inputPath);
    let selected:
      | {
          aliasPath: string;
          sourcePath: string;
          skillContent: string;
        }
      | undefined;
    for (const [aliasPath, alias] of this.skillAliases) {
      if (path !== aliasPath && !path.startsWith(`${aliasPath}/`)) continue;
      if (!selected || aliasPath.length > selected.aliasPath.length) {
        selected = { aliasPath, ...alias };
      }
    }
    if (!selected) return undefined;
    const relativePath =
      path === selected.aliasPath ? "" : path.slice(selected.aliasPath.length + 1);
    return {
      sourcePath: relativePath ? `${selected.sourcePath}/${relativePath}` : selected.sourcePath,
      relativePath,
      skillContent: selected.skillContent,
    };
  }
}

/** Fresh writable local temp mount on a root unique to this call. */
export function scratchFilesystem(): MastraFileSystemAdapter {
  return filesystems(scratchFS("mastra"));
}

/** Map a shared-fs error code onto the matching Mastra filesystem error. */
function mapSharedError(err: FileSystemError, inputPath: string, preferDirectory: boolean): Error {
  // Keep the backend failure: it tells a rejected credential from a real denial.
  return Object.assign(toMastraError(err, inputPath, preferDirectory), { cause: err.cause });
}

function toMastraError(err: FileSystemError, inputPath: string, preferDirectory: boolean): Error {
  const path = err.path ?? inputPath;
  switch (err.code) {
    case "NOT_FOUND":
      return preferDirectory ? new DirectoryNotFoundError(path) : new FileNotFoundError(path);
    case "ALREADY_EXISTS":
      return new FileExistsError(path);
    case "NOT_DIRECTORY":
      return new NotDirectoryError(path);
    case "IS_DIRECTORY":
      return new IsDirectoryError(path);
    case "DIRECTORY_NOT_EMPTY":
      return new DirectoryNotEmptyError(path);
    case "PERMISSION_DENIED":
      return new PermissionError(path, err.message);
    case "READ_ONLY":
      return new WorkspaceReadOnlyError(err.message);
    default:
      return err;
  }
}

function toMastraEntry(entry: SharedFileEntry): FileEntry {
  return {
    name: entry.name,
    type: entry.type === "directory" ? "directory" : "file",
    size: entry.size,
    isSymlink: entry.type === "symbolic-link",
  };
}

function toMastraStat(stat: SharedFileStat, inputPath: string): FileStat {
  const epoch = new Date(0);
  return {
    name: stat.name,
    path: normalizeWorkspacePath(stat.path || inputPath),
    type: stat.type === "directory" ? "directory" : "file",
    size: stat.size ?? 0,
    createdAt: stat.createdAt ?? epoch,
    modifiedAt: stat.modifiedAt ?? epoch,
    mimeType: stat.mimeType,
  };
}

/**
 * Mastra namespace path (`/a/b`). A `..` that would escape clamps to the root
 * rather than throwing - the wrapped filesystem enforces containment itself,
 * and a mount should not fail a listing over a stray segment.
 */
function normalizeWorkspacePath(inputPath: string): string {
  const result = normalize(inputPath);
  return result.ok ? result.path : "/";
}
