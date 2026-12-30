import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { policy } from "@dbx-tools/model";
// oxlint-disable-next-line dbx-tools/no-relative-packages -- Reuse the model package's deterministic catalog fixture.
import { fixtureCatalogRecord } from "../../model/test/fixtures/model-catalog/record.ts";
import { assertFetchUrlAllowed } from "../src/_fetch-url.ts";
import {
  assertUrlAllowed,
  normalizeUrlPattern,
  parseAllowedUrls,
  toUrlAllowList,
} from "../src/allowlist.ts";
import {
  approvalMatches,
  resolveWebSearchConfig,
  toApprovalPolicy,
  WEB_SEARCH_CONFIG_SCHEMA,
  WebSearchPluginOptionsSchema,
  type WebSearchPluginOptions,
} from "../src/config.ts";
import { htmlToText } from "../src/html-text.ts";
import {
  supportsWebSearch,
  webSearchProviderForFamily,
  webSearchToolSpec,
  WEB_SEARCH_PROVIDERS,
} from "../src/provider.ts";
import { selectWebSearchEndpoint } from "../src/search.ts";

describe("web-search allow-list", () => {
  it("strips the scheme from entries, leaving host / path verbatim", () => {
    assert.equal(normalizeUrlPattern("https://*.databricks.com"), "*.databricks.com");
    assert.equal(normalizeUrlPattern("docs.example.com/api/**"), "docs.example.com/api/**");
    assert.equal(normalizeUrlPattern("databricks.com"), "databricks.com");
  });

  it("parses CSV and array forms, trimming + de-duping", () => {
    assert.deepEqual(parseAllowedUrls("https://databricks.com, docs.example.com"), [
      "databricks.com",
      "docs.example.com",
    ]);
    assert.deepEqual(parseAllowedUrls(["databricks.com", "databricks.com"]), ["databricks.com"]);
  });

  it("permits everything when unconfigured", () => {
    const list = toUrlAllowList(parseAllowedUrls(undefined));
    assert.equal(list.restricted, false);
    assert.equal(list.allows("https://anything.example.com/x"), true);
  });

  it("a bare host permits the host and its subdomains, blocks others", () => {
    const list = toUrlAllowList(parseAllowedUrls(["databricks.com", "*.trusted.io"]));
    assert.equal(list.restricted, true);
    assert.equal(list.allows("https://databricks.com/"), true);
    assert.equal(list.allows("https://docs.databricks.com/aws/en/index.html"), true);
    assert.equal(list.allows("https://api.trusted.io/v1"), true);
    assert.equal(list.allows("https://evil.example.com/"), false);
    assert.equal(list.allows("https://notdatabricks.com/"), false);
  });

  it("a path entry constrains the pathname", () => {
    const list = toUrlAllowList(parseAllowedUrls(["docs.example.com/api/**"]));
    assert.equal(list.allows("https://docs.example.com/api/v1/x"), true);
    assert.equal(list.allows("https://docs.example.com/blog/x"), false);
  });

  it("assertUrlAllowed throws for a disallowed URL, passes an allowed one", () => {
    const list = toUrlAllowList(parseAllowedUrls(["databricks.com"]));
    assert.throws(() => assertUrlAllowed("https://evil.example.com/", list), /allow-list/);
    assert.doesNotThrow(() => assertUrlAllowed("https://databricks.com/", list));
  });
});

describe("web-fetch network policy", () => {
  const unrestricted = toUrlAllowList([]);
  const publicDns = async () => [{ address: "93.184.216.34", family: 4 }];

  it("accepts an allowed HTTPS URL that resolves publicly", async () => {
    await assert.doesNotReject(() =>
      assertFetchUrlAllowed("https://example.com/page", unrestricted, publicDns),
    );
  });

  it("rejects non-HTTPS URLs and embedded credentials", async () => {
    await assert.rejects(() =>
      assertFetchUrlAllowed("http://example.com/page", unrestricted, publicDns),
    );
    await assert.rejects(() =>
      assertFetchUrlAllowed("https://user:secret@example.com/page", unrestricted, publicDns),
    );
  });

  it("rejects literal and DNS-resolved private addresses", async () => {
    await assert.rejects(() =>
      assertFetchUrlAllowed("https://127.0.0.1/admin", unrestricted, publicDns),
    );
    await assert.rejects(() =>
      assertFetchUrlAllowed("https://example.com/admin", unrestricted, async () => [
        { address: "169.254.169.254", family: 4 },
      ]),
    );
  });

  it("returns public IPv6 literals without resolving their bracketed hostname", async () => {
    const addresses = await assertFetchUrlAllowed(
      "https://[2606:4700:4700::1111]/",
      unrestricted,
      async () => {
        throw new Error("A literal must not be resolved");
      },
    );
    assert.deepEqual(addresses, [{ address: "2606:4700:4700::1111", family: 6 }]);
  });

  for (const address of [
    "::1",
    "::ffff:127.0.0.1",
    "0:0:0:0:0:0:0:1",
    "fc00::1",
    "2001:db8::1",
    // NAT64 and 6to4 addresses that carry 127.0.0.1 and 169.254.169.254.
    "64:ff9b::7f00:1",
    "64:ff9b:1::a9fe:a9fe",
    "2002:7f00:1::",
    "2002:a9fe:a9fe::",
  ]) {
    it(`rejects the private or reserved IPv6 literal ${address}`, async () => {
      await assert.rejects(
        assertFetchUrlAllowed(`https://[${address}]/`, unrestricted, publicDns),
        /public addresses/,
      );
    });
  }

  it("rejects empty, malformed, or mismatched-family DNS answers", async () => {
    for (const answers of [
      [],
      [{ address: "not-an-address", family: 4 }],
      [{ address: "not-an-address", family: 0 }],
      [{ address: "127.0.0.1", family: 6 }],
    ]) {
      await assert.rejects(
        assertFetchUrlAllowed("https://example.com/", unrestricted, async () => answers),
        /public addresses/,
      );
    }
  });

  it("applies the allow-list to every concrete target", async () => {
    const restricted = toUrlAllowList(["docs.example.com"]);
    await assert.rejects(() =>
      assertFetchUrlAllowed("https://redirect.example.net/private", restricted, publicDns),
    );
  });
});

describe("web-search provider detection", () => {
  it("maps model-owned family values to provider contracts", () => {
    assert.equal(webSearchProviderForFamily(policy.ModelFamily.Gpt), "openai");
    assert.equal(webSearchProviderForFamily(policy.ModelFamily.Gemini), "gemini");
  });

  it("treats gpt-oss and non-web families as unsupported", () => {
    assert.equal(webSearchProviderForFamily(policy.ModelFamily.Claude), null);
    assert.equal(webSearchProviderForFamily(policy.ModelFamily.Llama), null);
    assert.equal(supportsWebSearch("databricks-claude-sonnet-4-6"), false);
    assert.equal(supportsWebSearch("databricks-gpt-oss-120b"), false);
    assert.equal(
      supportsWebSearch({
        name: "databricks-gpt-5",
        catalog: fixtureCatalogRecord("databricks-gpt-5", {
          capabilities: { ...fixtureCatalogRecord("base").capabilities, web_search: true },
        }),
      }),
      true,
    );
  });

  it("uses the built-in request fragment per provider", () => {
    assert.deepEqual(webSearchToolSpec("openai").request, {
      tools: [{ type: "web_search" }],
    });
    assert.equal(webSearchToolSpec("openai").api, "responses");
    assert.deepEqual(webSearchToolSpec("gemini").request, { google_search: {} });
    assert.equal(webSearchToolSpec("gemini").api, "chat");
    assert.deepEqual(WEB_SEARCH_PROVIDERS.openai.request, {
      tools: [{ type: "web_search" }],
    });
  });

  it("merges an operator override over the built-in map", () => {
    const overrides = { gemini: { request: { google_search_retrieval: {} } } };
    const spec = webSearchToolSpec("gemini", overrides);
    assert.deepEqual(spec.request, { google_search_retrieval: {} });
    // api falls through to the built-in when not overridden
    assert.equal(spec.api, "chat");
    // other providers keep their defaults
    assert.deepEqual(webSearchToolSpec("openai", overrides).request, {
      tools: [{ type: "web_search" }],
    });
  });
});

describe("web-search model selection", () => {
  const config = {
    modelFallbacks: ["gemini", "gpt"],
    fuzzy: true,
    fuzzyThreshold: 0.4,
  };
  const endpoints = [
    "databricks-gemini-3-5-flash",
    "databricks-gemini-3-8-flash",
    "databricks-gpt-5-6-sol",
    "databricks-gpt-6-1-sol",
    "databricks-gpt-oss-120b",
  ].map((name) => ({
    name,
    task: "llm/v1/chat" as const,
    catalog: fixtureCatalogRecord(name, {
      family: name.includes("gemini") ? "gemini" : "gpt",
      capabilities: {
        ...fixtureCatalogRecord("base").capabilities,
        web_search: !name.includes("gpt-oss"),
      },
    }),
  }));

  it("always prefers the highest-ranked Gemini model", () => {
    assert.equal(
      selectWebSearchEndpoint(endpoints, "databricks-gpt-5-6-sol", config)?.name,
      "databricks-gemini-3-8-flash",
    );
  });

  it("uses a matching GPT when Gemini is unavailable", () => {
    assert.equal(
      selectWebSearchEndpoint(
        endpoints.filter(({ name }) => !name.includes("gemini")),
        "databricks-gpt-5-6-sol",
        config,
      )?.name,
      "databricks-gpt-5-6-sol",
    );
  });

  it("otherwise uses the highest-ranked GPT when Gemini is unavailable", () => {
    assert.equal(
      selectWebSearchEndpoint(
        endpoints.filter(({ name }) => !name.includes("gemini")),
        undefined,
        config,
      )?.name,
      "databricks-gpt-6-1-sol",
    );
  });
});

describe("web-search config", () => {
  it("shares string/list and approval validation with its published schema", () => {
    for (const input of [
      { allowedUrls: "example.com" },
      { allowedUrls: ["example.com"] },
      { modelFallbacks: "gemini,gpt" },
      { modelFallbacks: ["gemini", "gpt"] },
      { approval: { mode: "urls", patterns: ["example.com"] } },
    ] satisfies WebSearchPluginOptions[]) {
      assert.equal(WebSearchPluginOptionsSchema.safeParse(input).success, true);
      assert.doesNotThrow(() => resolveWebSearchConfig(input));
    }
    assert.deepEqual(
      WEB_SEARCH_CONFIG_SCHEMA,
      WebSearchPluginOptionsSchema.toJSONSchema({ target: "draft-7", io: "input" }),
    );
    assert.equal(
      WebSearchPluginOptionsSchema.safeParse({ approval: { mode: "urls" } }).success,
      false,
    );
    assert.throws(
      () => toApprovalPolicy(JSON.parse('{"mode":"urls"}')),
      (error) => error instanceof Error && !(error instanceof TypeError),
    );
  });

  it("rejects invalid caps and preserves the ignored AppKit config boundary", () => {
    for (const maxCitations of [0, -1, 1.5]) {
      assert.equal(WebSearchPluginOptionsSchema.safeParse({ maxCitations }).success, false);
    }
    assert.equal(WebSearchPluginOptionsSchema.safeParse({ modelFuzzyThreshold: 2 }).success, false);
    assert.equal("basePath" in WebSearchPluginOptionsSchema.parse({ basePath: "/custom" }), false);
    assert.equal(resolveWebSearchConfig({ basePath: "/custom" }).maxCitations, 10);
  });

  it("defaults model fallbacks to Gemini-then-GPT and approval to none", () => {
    const c = resolveWebSearchConfig();
    assert.deepEqual(c.approval, { mode: "none" });
    assert.equal(c.model, undefined);
    assert.equal(c.modelSource, "none");
    assert.equal(c.timeoutMs, 60_000);
    assert.match(c.modelFallbacks[0]!, /gemini/);
    assert.ok(c.modelFallbacks.some((m) => m.includes("gpt")));
  });

  it("merges webSearchTools override into resolved config", () => {
    const c = resolveWebSearchConfig({ webSearchTools: { gemini: { request: { x: {} } } } });
    assert.deepEqual((c.webSearchTools as { gemini: unknown }).gemini, { request: { x: {} } });
  });

  it("enables the scrape fallback by default, honors an explicit off", () => {
    assert.equal(resolveWebSearchConfig().scrapeFallback, true);
    assert.equal(resolveWebSearchConfig({ scrapeFallback: false }).scrapeFallback, false);
  });

  it("records where a pinned endpoint came from", () => {
    assert.equal(resolveWebSearchConfig({ model: "gemini" }).modelSource, "config");
    process.env.DATABRICKS_SERVING_ENDPOINT_NAME = "databricks-claude-sonnet-4-6";
    try {
      const c = resolveWebSearchConfig();
      assert.equal(c.model, "databricks-claude-sonnet-4-6");
      assert.equal(c.modelSource, "DATABRICKS_SERVING_ENDPOINT_NAME");
      // The dedicated override wins over the shared resource binding.
      assert.equal(resolveWebSearchConfig({ model: "gemini" }).modelSource, "config");
    } finally {
      delete process.env.DATABRICKS_SERVING_ENDPOINT_NAME;
    }
  });

  it("names the URL policy, defaulting from whether an allow-list was given", () => {
    assert.equal(resolveWebSearchConfig().urlPolicy, "unrestricted");
    assert.equal(resolveWebSearchConfig().allowList.restricted, false);
    const restricted = resolveWebSearchConfig({ allowedUrls: ["databricks.com"] });
    assert.equal(restricted.urlPolicy, "allowlist");
    assert.equal(restricted.allowList.restricted, true);
    assert.equal(
      resolveWebSearchConfig({ urlPolicy: "allowlist", allowedUrls: ["databricks.com"] }).urlPolicy,
      "allowlist",
    );
  });

  it("fails loudly on a URL policy that contradicts its allow-list", () => {
    assert.throws(() => resolveWebSearchConfig({ urlPolicy: "allowlist" }), /allowedUrls/);
    assert.throws(
      () => resolveWebSearchConfig({ urlPolicy: "unrestricted", allowedUrls: ["databricks.com"] }),
      /allowedUrls/,
    );
  });

  it("rejects invalid environment values instead of using defaults", () => {
    process.env.WEB_SEARCH_MAX_CITATIONS = "many";
    process.env.WEB_SEARCH_URL_POLICY = "open";
    try {
      assert.throws(
        () => resolveWebSearchConfig(),
        /Invalid maxCitations from WEB_SEARCH_MAX_CITATIONS/,
      );
      delete process.env.WEB_SEARCH_MAX_CITATIONS;
      assert.throws(() => resolveWebSearchConfig(), /Invalid urlPolicy from WEB_SEARCH_URL_POLICY/);
    } finally {
      delete process.env.WEB_SEARCH_MAX_CITATIONS;
      delete process.env.WEB_SEARCH_URL_POLICY;
    }
  });

  it("fails loudly on a WEB_SEARCH_TOOLS value that is not a JSON object", () => {
    process.env.WEB_SEARCH_TOOLS = "not-json";
    try {
      assert.throws(() => resolveWebSearchConfig(), /WEB_SEARCH_TOOLS/);
    } finally {
      delete process.env.WEB_SEARCH_TOOLS;
    }
  });

  it("rejects a webSearchTools override that is not a request fragment", () => {
    assert.throws(() => webSearchToolSpec("gemini", { gemini: "nope" }), /webSearchTools.gemini/);
  });
});

describe("web-search approval policy", () => {
  it("normalizes every accepted spelling", () => {
    assert.deepEqual(toApprovalPolicy(undefined), { mode: "none" });
    assert.deepEqual(toApprovalPolicy(false), { mode: "none" });
    assert.deepEqual(toApprovalPolicy(true), { mode: "always" });
    assert.deepEqual(toApprovalPolicy("*.internal.example.com"), {
      mode: "urls",
      patterns: ["*.internal.example.com"],
    });
    assert.deepEqual(toApprovalPolicy({ mode: "always" }), { mode: "always" });
  });

  it("collapses an empty pattern list to no approval", () => {
    assert.deepEqual(toApprovalPolicy("  "), { mode: "none" });
    assert.deepEqual(toApprovalPolicy({ mode: "urls", patterns: [] }), { mode: "none" });
  });
});

describe("web-search approval gate", () => {
  it("boolean gates pass through", () => {
    assert.equal(approvalMatches(true, ["https://x.com"]), true);
    assert.equal(approvalMatches(false, ["https://x.com"]), false);
  });

  it("pattern gate matches only candidate URLs it covers", () => {
    assert.equal(
      approvalMatches("*.internal.example.com", ["https://api.internal.example.com/x"]),
      true,
    );
    assert.equal(
      approvalMatches("*.internal.example.com", ["https://public.example.com/x"]),
      false,
    );
    assert.equal(approvalMatches(["a.com", "b.com"], ["https://b.com/y"]), true);
  });
});

describe("web-search html-to-text", () => {
  it("strips script/style and unwraps tags", () => {
    const html =
      "<html><head><title>Hi</title><style>.x{}</style></head><body><p>One</p><script>bad()</script><p>Two</p></body></html>";
    const text = htmlToText(html);
    assert.match(text, /One/);
    assert.match(text, /Two/);
    assert.doesNotMatch(text, /bad\(\)/);
    assert.doesNotMatch(text, /\.x\{\}/);
  });

  it("decodes common entities", () => {
    assert.equal(htmlToText("<p>a &amp; b &lt;c&gt;</p>"), "a & b <c>");
  });
});
