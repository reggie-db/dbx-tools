/** Scoped presentation resources persisted only through the host-provided filesystem. */
import { createHash } from "node:crypto";
import { BrandContextSchema } from "@dbx-tools/shared-core";
import type { FileSystem } from "@dbx-tools/shared-fs";
import {
  PresentationLayoutPackSchema,
  PresentationScopeSchema,
} from "@dbx-tools/shared-presentation";
import { z } from "zod";

const resourceIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
  .describe("Opaque presentation resource identifier without paths or URLs.");

export type PresentationResourceKind =
  "asset" | "pack" | "brand" | "artifact" | "preview" | "thumbnail";

/** Durable reference contains no filesystem path or authorization scope. */
export interface PresentationResourceReference {
  readonly id: string;
  readonly kind: PresentationResourceKind;
  readonly sha256: string;
  readonly size: number;
}

function digest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function scopeKey(namespace: string, scope: string): string {
  return digest(new TextEncoder().encode(`${namespace}:${scope}`));
}

/** Resource access is always resolved from host scope and an opaque identifier. */
export class PresentationResourceStore {
  constructor(
    private readonly files: FileSystem,
    private readonly namespace: string,
    private readonly limits: {
      readonly maxAssetBytes: number;
      readonly maxArtifactBytes: number;
      readonly maxDocumentBytes: number;
    },
  ) {}

  private path(scopeValue: string, kind: PresentationResourceKind, idValue: string): string {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const id = resourceIdSchema.parse(idValue);
    return `presentations/resources/${scopeKey(this.namespace, scope)}/${kind}/${id}`;
  }

  private limit(kind: PresentationResourceKind): number {
    if (kind === "asset" || kind === "thumbnail" || kind === "preview") {
      return this.limits.maxAssetBytes;
    }
    if (kind === "artifact") return this.limits.maxArtifactBytes;
    return this.limits.maxDocumentBytes;
  }

  private async write(
    scope: string,
    kind: PresentationResourceKind,
    id: string,
    content: Uint8Array,
  ): Promise<PresentationResourceReference> {
    if (this.files.readOnly) throw new TypeError("Presentation resource filesystem is read-only.");
    if (content.byteLength > this.limit(kind)) {
      throw new TypeError(`Presentation ${kind} exceeds the configured size limit.`);
    }
    const path = this.path(scope, kind, id);
    await this.files.mkdir(path.slice(0, path.lastIndexOf("/")), { recursive: true });
    await this.files.writeFile(path, content, { overwrite: false });
    const written = await this.files.readFile(path);
    const sha256 = digest(content);
    if (written.byteLength !== content.byteLength || digest(written) !== sha256) {
      throw new Error(`Presentation ${kind} write failed integrity verification.`);
    }
    return { id, kind, sha256, size: content.byteLength };
  }

  /** Persist authorized asset bytes; host-local and remote URLs are never accepted. */
  writeAsset(
    scope: string,
    id: string,
    content: Uint8Array,
  ): Promise<PresentationResourceReference> {
    return this.write(scope, "asset", id, content);
  }

  /** Persist a validated brand snapshot as immutable JSON. */
  writeBrand(scope: string, id: string, input: unknown): Promise<PresentationResourceReference> {
    const content = new TextEncoder().encode(JSON.stringify(BrandContextSchema.parse(input)));
    return this.write(scope, "brand", id, content);
  }

  /** Persist a validated brand-independent layout pack as immutable JSON. */
  writePack(scope: string, id: string, input: unknown): Promise<PresentationResourceReference> {
    const content = new TextEncoder().encode(
      JSON.stringify(PresentationLayoutPackSchema.parse(input)),
    );
    return this.write(scope, "pack", id, content);
  }

  /** Persist a complete final artifact; partial output must never call this method. */
  writeArtifact(
    scope: string,
    id: string,
    content: Uint8Array,
  ): Promise<PresentationResourceReference> {
    return this.write(scope, "artifact", id, content);
  }

  writePreview(
    scope: string,
    id: string,
    content: Uint8Array,
  ): Promise<PresentationResourceReference> {
    return this.write(scope, "preview", id, content);
  }

  writeThumbnail(
    scope: string,
    id: string,
    content: Uint8Array,
  ): Promise<PresentationResourceReference> {
    return this.write(scope, "thumbnail", id, content);
  }

  /** Read and verify a resource inside the current caller scope. */
  async read(scope: string, reference: PresentationResourceReference): Promise<Uint8Array> {
    const bytes = await this.files.readFile(this.path(scope, reference.kind, reference.id));
    if (
      bytes.byteLength !== reference.size ||
      bytes.byteLength > this.limit(reference.kind) ||
      digest(bytes) !== reference.sha256
    ) {
      throw new Error(`Presentation ${reference.kind} integrity check failed.`);
    }
    return bytes;
  }
}
