import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import plugin, { bareSpecifierPackage } from "../oxlint/plugin.js";

type Node = { type: string; [key: string]: unknown };

const workspace = mkdtempSync(join(tmpdir(), "oxlint-plugin-"));
after(() => rmSync(workspace, { recursive: true, force: true }));

function manifest(directory: string, contents: Record<string, unknown>): void {
  mkdirSync(join(workspace, directory, "src"), { recursive: true });
  writeFileSync(join(workspace, directory, "package.json"), JSON.stringify(contents));
}

manifest(".", { name: "@fixture/root", devDependencies: { projen: "1" } });
manifest("packages/core", {
  name: "@fixture/core",
  dependencies: { zod: "4" },
  devDependencies: { typescript: "5" },
  peerDependencies: { react: "19" },
  optionalDependencies: { fsevents: "2" },
});
manifest("packages/model", { name: "@fixture/model" });

const literal = (value: string): Node => ({ type: "Literal", value });
const importOf = (source: string, importKind = "value"): [string, Node] => [
  "ImportDeclaration",
  { type: "ImportDeclaration", source: literal(source), importKind, specifiers: [] },
];

/** Run one rule over `nodes` as if it linted `file`; returns the reported messages. */
function run(
  rule: keyof typeof plugin.rules,
  file: string,
  nodes: Array<[string, Node]>,
  options: unknown[] = [],
): string[] {
  const messages: string[] = [];
  const visitor = plugin.rules[rule].create({
    options,
    filename: join(workspace, file),
    report: ({ message }) => messages.push(message),
  });
  for (const [kind, node] of nodes) visitor[kind]?.(node);
  return messages;
}

describe("bareSpecifierPackage", () => {
  it("names installed packages and skips everything else", () => {
    assert.equal(bareSpecifierPackage("zod"), "zod");
    assert.equal(bareSpecifierPackage("zod/v4"), "zod");
    assert.equal(bareSpecifierPackage("@scope/pkg/sub"), "@scope/pkg");
    for (const specifier of [
      "./a",
      "../b",
      "/abs",
      "node:fs",
      "fs",
      "bun",
      "bun:test",
      "#x",
      "@/ui",
      "virtual:x",
    ]) {
      assert.equal(bareSpecifierPackage(specifier), undefined, specifier);
    }
  });
});

describe("no-restricted-syntax", () => {
  it("reports each configured selector with its message", () => {
    const messages: string[] = [];
    const visitor = plugin.rules["no-restricted-syntax"].create({
      options: [
        { selector: "CallExpression", message: "first" },
        { selector: "CallExpression", message: "second" },
      ],
      filename: join(workspace, "packages/core/src/a.ts"),
      report: ({ message }) => messages.push(message),
    });
    visitor.CallExpression?.({ type: "CallExpression" });
    assert.deepEqual(messages, ["first", "second"]);
  });
});

describe("no-relative-packages", () => {
  it("rejects relative imports that cross a package boundary", () => {
    const messages = run("no-relative-packages", "packages/core/src/a.ts", [
      importOf("../../model/src/catalog.ts"),
    ]);
    assert.deepEqual(messages, [
      "Relative import from another package is not allowed. Use `@fixture/model/src/catalog.ts` instead of `../../model/src/catalog.ts`.",
    ]);
  });

  it("permits relative imports within the package", () => {
    assert.deepEqual(
      run("no-relative-packages", "packages/core/src/a.ts", [
        importOf("./b.ts"),
        importOf("../package.json"),
      ]),
      [],
    );
  });
});

describe("no-extraneous-dependencies", () => {
  const options = [{ devDependencies: true, optionalDependencies: false, peerDependencies: true }];

  it("accepts declared, builtin, self, and type-only references", () => {
    assert.deepEqual(
      run(
        "no-extraneous-dependencies",
        "packages/core/src/a.ts",
        [
          importOf("zod"),
          importOf("typescript"),
          importOf("react"),
          importOf("node:fs"),
          importOf("bun:test"),
          importOf("@fixture/core"),
          importOf("undeclared-types", "type"),
        ],
        options,
      ),
      [],
    );
  });

  it("rejects undeclared and disallowed dependency kinds", () => {
    const messages = run(
      "no-extraneous-dependencies",
      "packages/core/src/a.ts",
      [
        importOf("projen"),
        importOf("fsevents"),
        [
          "CallExpression",
          {
            type: "CallExpression",
            callee: { type: "Identifier", name: "require" },
            arguments: [literal("left-pad")],
          },
        ],
      ],
      options,
    );
    assert.equal(messages.length, 3);
    assert.match(messages[0]!, /'projen' should be listed in .*packages\/core\/package\.json/);
    assert.match(messages[1]!, /'fsevents'/);
    assert.match(messages[2]!, /'left-pad'/);
  });
});

describe("no-self-package-imports", () => {
  it("rejects importing the current package by name", () => {
    assert.deepEqual(
      run("no-self-package-imports", "packages/core/src/a.ts", [
        importOf("@fixture/core"),
        importOf("@fixture/core/sub"),
        importOf("@fixture/model"),
      ]),
      ["Use relative imports within this package.", "Use relative imports within this package."],
    );
  });
});
