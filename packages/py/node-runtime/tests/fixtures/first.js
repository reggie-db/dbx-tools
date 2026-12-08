const fixture = {
  add: (left, right) => left + right,
  makeCounter: (value) => ({
    value,
    increment(amount) {
      this.value += amount;
      return this.value;
    },
  }),
};

const modules = { fixture: () => fixture };

module.exports = {
  __pythonRuntimeAbiVersion: 1,
  __pythonGet: (target, name) => target[name],
  __pythonInvokePositioned: (fn, entries) => {
    const args = [];
    for (const [index, value] of entries) args[index] = value;
    return fn(...args);
  },
  __pythonKind: (value) => {
    if (value === null) return "null";
    if (Array.isArray(value)) return "array";
    if (typeof value !== "object") return typeof value;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null ? "record" : "instance";
  },
  __pythonInvokeMethod: async (target, name, args) => {
    try {
      return { ok: true, value: await Reflect.apply(target[name], target, args) };
    } catch (error) {
      return {
        ok: false,
        error: {
          name: error instanceof Error ? error.name : "Error",
          message: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        },
      };
    }
  },
  __pythonModule: (name) => modules[name](),
  abortGlobalsMatch: () => new AbortController().signal instanceof AbortSignal,
  digest: async (algorithm, value, offset, length) => {
    const bytes = new TextEncoder().encode(value);
    const input = offset === undefined ? bytes.buffer : new Uint8Array(bytes.buffer, offset, length);
    const digest = await globalThis.crypto.subtle.digest(algorithm, input);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  },
  headersBehave: () => {
    const headers = new Headers({ Authorization: "Bearer secret" });
    headers.append("set-cookie", "first=1");
    headers.append("Set-Cookie", "second=2");
    headers.set("accept", "application/json");
    headers.delete("authorization");
    return {
      accept: headers.get("ACCEPT"),
      authorization: headers.has("Authorization"),
      cookies: headers.getSetCookie(),
      keys: [...headers.keys()],
    };
  },
  asyncLocalStorageBehaves: async () => {
    const { AsyncLocalStorage } =
      globalThis[Symbol.for("@dbx-tools/node-runtime/runtime")].modules["node:async_hooks"];
    const storage = new AsyncLocalStorage();
    const inside = await storage.run("scope", async () => {
      await Promise.resolve();
      return storage.getStore();
    });
    return { inside, outside: storage.getStore() ?? null };
  },
  requestBehaves: () => {
    const request = new Request("https://example.com/data", {
      method: "post",
      credentials: "include",
      headers: { accept: "application/json" },
    });
    return {
      credentials: request.credentials,
      method: request.method,
      url: request.url,
      accept: request.headers.get("accept"),
      credentialsOnPrototype: "credentials" in Request.prototype,
    };
  },
  environmentValue: (name) => process.env[name],
  setEnvironmentValue: (name, value) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  },
  postForm: async (url) => {
    const response = await fetch(url, {
      method: "POST",
      body: new URLSearchParams({ grant_type: "client_credentials", scope: "all-apis" }),
    });
    return response.text();
  },
  runSync: (command, args) => {
    const result = globalThis[Symbol.for("@dbx-tools/node-runtime/runtime")].modules[
      "node:child_process"
    ].spawnSync(command, args);
    return {
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
      ...(result.error
        ? {
            error: {
              message: result.error.message,
              code: result.error.code,
              errno: result.error.errno,
              syscall: result.error.syscall,
              path: result.error.path,
              spawnargs: result.error.spawnargs,
            },
          }
        : {}),
    };
  },
  runtimeAbi: () => globalThis[Symbol.for("@dbx-tools/node-runtime/runtime")].abiVersion,
};
