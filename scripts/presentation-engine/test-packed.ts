import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "../../vendor/turboslide-engine");
const temporaryDirectory = await mkdtemp(join(tmpdir(), "dbx-presentation-consumer-"));

function run(args: string[], cwd: string): void {
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(`bun ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`);
  }
}

function typecheck(cwd: string): void {
  const compiler = resolve(import.meta.dir, "../../node_modules/.bin/tsc");
  const result = spawnSync(
    compiler,
    [
      "--noEmit",
      "--strict",
      "--skipLibCheck",
      "--module",
      "ESNext",
      "--moduleResolution",
      "bundler",
      "--target",
      "ES2022",
      "consumer.ts",
    ],
    {
      cwd,
      encoding: "utf8",
    },
  );
  if (result.status !== 0)
    throw new Error(`Packed consumer typecheck failed:\n${result.stdout}\n${result.stderr}`);
}

try {
  const packageDirectory = join(temporaryDirectory, "packages");
  const consumerDirectory = join(temporaryDirectory, "consumer");
  await mkdir(packageDirectory);
  await mkdir(consumerDirectory);
  await writeFile(
    join(consumerDirectory, "package.json"),
    '{"name":"packed-presentation-engine-test","private":true,"type":"module"}\n',
  );
  for (const name of ["schema", "browser"]) {
    run(["pm", "pack", "--destination", packageDirectory], join(root, name));
  }
  const tarballs = (await readdir(packageDirectory)).map((file) => join(packageDirectory, file));
  if (tarballs.length !== 2)
    throw new Error(`Expected two engine packages, found ${tarballs.length}.`);
  run(["add", ...tarballs], consumerDirectory);
  await writeFile(
    join(consumerDirectory, "consumer.ts"),
    `
    import { deckSchema, type DeckDocument } from '@dbx-tools/presentation-engine-schema/deck';
    import { slugSchema } from '@dbx-tools/presentation-engine-schema/ids';
    import { mutationSchema, type Mutation } from '@dbx-tools/presentation-engine-schema/mutations';
    import { applyWrite } from '@dbx-tools/presentation-engine-schema/reduce';
    import { validateDeck } from '@dbx-tools/presentation-engine-schema/validate';
    export const documentSchema = deckSchema;
    export const identifierSchema = slugSchema;
    export type NativeDocument = DeckDocument;
    export type NativeMutation = Mutation;
    export const nativeMutationSchema = mutationSchema;
    export const nativeReducer = applyWrite;
    export const nativeValidator = validateDeck;
  `,
  );
  typecheck(consumerDirectory);
  run(
    [
      "-e",
      `
    import { deckSchema } from '@dbx-tools/presentation-engine-schema/deck';
    import { slugSchema } from '@dbx-tools/presentation-engine-schema/ids';
    import { mutationSchema } from '@dbx-tools/presentation-engine-schema/mutations';
    import { applyWrite } from '@dbx-tools/presentation-engine-schema/reduce';
    import { validateDeck } from '@dbx-tools/presentation-engine-schema/validate';
    import { renderSlide } from '@dbx-tools/presentation-engine-browser/render/src/slide';
    import { renderStandalone } from '@dbx-tools/presentation-engine-browser/render/src/standalone';
    import { Editor } from '@dbx-tools/presentation-engine-browser/viewer/src/Editor';
    for (const value of [deckSchema, slugSchema, mutationSchema, applyWrite, validateDeck, renderSlide, renderStandalone, Editor]) {
      if (value === undefined) throw new Error('Missing engine export');
    }
  `,
    ],
    consumerDirectory,
  );
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
