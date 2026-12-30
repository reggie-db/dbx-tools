// @ts-check
/**
 * Oxlint JS plugin for workspace rules that oxlint does not implement natively.
 *
 * Plain ESM on purpose: oxlint loads JS plugins in the runtime that launched it,
 * and Node refuses to strip TypeScript types from files beneath `node_modules`,
 * which is where consumers of `@dbx-tools/projen` install this file. JSDoc keeps
 * it typechecked through the package's `checkJs` configuration.
 *
 * Package boundaries come from the nearest `package.json`, so the rules work in
 * any workspace layout without per-package configuration.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/**
 * @typedef {{
 *   name?: string;
 *   dependencies?: Record<string, string>;
 *   devDependencies?: Record<string, string>;
 *   peerDependencies?: Record<string, string>;
 *   optionalDependencies?: Record<string, string>;
 * }} PackageManifest
 * @typedef {{ root: string; manifest: PackageManifest }} PackageInfo
 * @typedef {{ type: string; [key: string]: any }} AstNode
 * @typedef {{
 *   options: unknown[];
 *   filename: string;
 *   report(descriptor: { node: AstNode; message: string }): void;
 * }} RuleContext
 * @typedef {Record<string, (node: AstNode) => void>} RuleVisitor
 * @typedef {{ meta?: Record<string, unknown>; create(context: RuleContext): RuleVisitor }} Rule
 */

const BUILTINS = new Set(builtinModules);

/** @type {Map<string, PackageInfo | null>} */
const packageCache = new Map();

/**
 * Nearest directory at or above `directory` holding a `package.json`.
 *
 * @param {string} directory
 * @returns {PackageInfo | null}
 */
function packageOf(directory) {
  const cached = packageCache.get(directory);
  if (cached !== undefined) return cached;
  const manifestPath = join(directory, "package.json");
  /** @type {PackageInfo | null} */
  let info = null;
  if (existsSync(manifestPath)) {
    let manifest = {};
    try {
      manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    } catch {
      // An unreadable manifest still marks the package boundary.
    }
    info = { root: directory, manifest };
  } else {
    const parent = dirname(directory);
    info = parent === directory ? null : packageOf(parent);
  }
  packageCache.set(directory, info);
  return info;
}

/**
 * The package name a bare specifier refers to, or `undefined` for specifiers
 * that never name an installed package (relative, absolute, builtin, protocol,
 * subpath-import, and `@/`-style path aliases).
 *
 * @param {string} specifier
 * @returns {string | undefined}
 */
export function bareSpecifierPackage(specifier) {
  if (!specifier || specifier.startsWith(".") || isAbsolute(specifier)) return undefined;
  if (specifier.startsWith("#") || specifier.startsWith("~") || specifier.startsWith("@/")) {
    return undefined;
  }
  if (specifier.includes(":")) return undefined;
  const segments = specifier.split("/");
  const name = specifier.startsWith("@") ? segments.slice(0, 2).join("/") : segments[0];
  if (!name || BUILTINS.has(name) || name === "bun") return undefined;
  return name;
}

/**
 * Literal module specifiers in a module, with whether the reference is type-only.
 *
 * @param {(node: AstNode, specifier: string, typeOnly: boolean) => void} visit
 * @returns {RuleVisitor}
 */
function moduleReferences(visit) {
  /** @param {AstNode | null | undefined} source */
  const literal = (source) =>
    source && source.type === "Literal" && typeof source.value === "string"
      ? source.value
      : undefined;
  return {
    ImportDeclaration(node) {
      const specifier = literal(node.source);
      if (specifier === undefined) return;
      const specifiers = /** @type {AstNode[]} */ (node.specifiers ?? []);
      const typeOnly =
        node.importKind === "type" ||
        (specifiers.length > 0 && specifiers.every((entry) => entry.importKind === "type"));
      visit(node.source, specifier, typeOnly);
    },
    ExportNamedDeclaration(node) {
      const specifier = literal(node.source);
      if (specifier !== undefined) visit(node.source, specifier, node.exportKind === "type");
    },
    ExportAllDeclaration(node) {
      const specifier = literal(node.source);
      if (specifier !== undefined) visit(node.source, specifier, node.exportKind === "type");
    },
    ImportExpression(node) {
      const specifier = literal(node.source);
      if (specifier !== undefined) visit(node.source, specifier, false);
    },
    CallExpression(node) {
      if (node.callee?.type !== "Identifier" || node.callee.name !== "require") return;
      const specifier = literal(node.arguments?.[0]);
      if (specifier !== undefined) visit(node.arguments[0], specifier, false);
    },
  };
}

/** @type {Rule} */
const noRestrictedSyntax = {
  meta: {
    docs: { description: "Disallow syntax matched by configured selectors." },
    schema: {
      type: "array",
      items: {
        type: "object",
        properties: { selector: { type: "string" }, message: { type: "string" } },
        required: ["selector", "message"],
        additionalProperties: false,
      },
    },
  },
  create(context) {
    /** @type {RuleVisitor} */
    const visitor = {};
    for (const entry of /** @type {{ selector: string; message: string }[]} */ (context.options)) {
      const previous = visitor[entry.selector];
      visitor[entry.selector] = (node) => {
        previous?.(node);
        context.report({ node, message: entry.message });
      };
    }
    return visitor;
  },
};

/** @type {Rule} */
const noRelativePackages = {
  meta: {
    docs: { description: "Import another workspace package by name, not by relative path." },
    schema: [],
  },
  create(context) {
    const directory = dirname(context.filename);
    const own = packageOf(directory);
    return moduleReferences((node, specifier) => {
      if (!specifier.startsWith(".")) return;
      const target = resolve(directory, specifier);
      const targetDirectory =
        existsSync(target) && statSync(target).isDirectory() ? target : dirname(target);
      const other = packageOf(targetDirectory);
      if (!other || !own || other.root === own.root) return;
      const subpath = relative(other.root, target).split(sep).join("/");
      const suggestion = other.manifest.name
        ? ` Use \`${subpath ? `${other.manifest.name}/${subpath}` : other.manifest.name}\` instead of \`${specifier}\`.`
        : "";
      context.report({
        node,
        message: `Relative import from another package is not allowed.${suggestion}`,
      });
    });
  },
};

/** @type {Rule} */
const noExtraneousDependencies = {
  meta: {
    docs: { description: "Require imported packages to be declared in the nearest package.json." },
    schema: [
      {
        type: "object",
        properties: {
          devDependencies: { type: "boolean" },
          optionalDependencies: { type: "boolean" },
          peerDependencies: { type: "boolean" },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const options = /** @type {Record<string, boolean | undefined>} */ (context.options[0] ?? {});
    const own = packageOf(dirname(context.filename));
    if (!own) return {};
    const { manifest } = own;
    const declared = new Set([
      ...Object.keys(manifest.dependencies ?? {}),
      ...(options.devDependencies === false ? [] : Object.keys(manifest.devDependencies ?? {})),
      ...(options.peerDependencies === false ? [] : Object.keys(manifest.peerDependencies ?? {})),
      ...(options.optionalDependencies === false
        ? []
        : Object.keys(manifest.optionalDependencies ?? {})),
    ]);
    return moduleReferences((node, specifier, typeOnly) => {
      if (typeOnly) return;
      const name = bareSpecifierPackage(specifier);
      if (!name || name === manifest.name || declared.has(name)) return;
      const location = relative(process.cwd(), join(own.root, "package.json")) || "package.json";
      context.report({ node, message: `'${name}' should be listed in ${location}.` });
    });
  },
};

/** @type {Rule} */
const noSelfPackageImports = {
  meta: {
    docs: { description: "Import modules of the current package relatively, not by its name." },
    schema: [],
  },
  create(context) {
    const name = packageOf(dirname(context.filename))?.manifest.name;
    if (!name) return {};
    return moduleReferences((node, specifier) => {
      if (bareSpecifierPackage(specifier) !== name) return;
      context.report({ node, message: "Use relative imports within this package." });
    });
  },
};

export default {
  meta: { name: "dbx-tools" },
  rules: {
    "no-extraneous-dependencies": noExtraneousDependencies,
    "no-relative-packages": noRelativePackages,
    "no-restricted-syntax": noRestrictedSyntax,
    "no-self-package-imports": noSelfPackageImports,
  },
};
