import { Buffer } from "node:buffer";

import { installAbortGlobals } from "./abort.ts";
import { PythonHeaders } from "./headers.ts";
import { installPythonGlobals, pythonHost } from "./host.ts";
import { webcrypto } from "./node___crypto.ts";

installPythonGlobals();

(globalThis as typeof globalThis & { Buffer?: typeof Buffer }).Buffer = Buffer;

const globals = globalThis as typeof globalThis & {
  AbortController?: typeof AbortController;
  AbortSignal?: typeof AbortSignal;
  Headers?: typeof Headers;
  Request?: typeof Request;
  Response?: typeof Response;
  structuredClone?: typeof structuredClone;
  TextDecoder?: typeof TextDecoder;
  TextEncoder?: typeof TextEncoder;
  URL?: typeof URL;
  URLSearchParams?: typeof URLSearchParams;
  fetch?: typeof fetch;
  crypto?: typeof webcrypto;
};
installAbortGlobals(globals);
globals.crypto ??= webcrypto as unknown as Crypto;

globals.Headers ??= PythonHeaders as unknown as typeof Headers;

/** Request metadata required by bundled fetch clients under PythonMonkey. */
class _PythonRequest {
  readonly #credentials: RequestCredentials;
  readonly #headers: Headers;
  readonly #method: string;
  readonly #url: string;

  constructor(input: string | URL | Request, init: RequestInit = {}) {
    const source = typeof input === "object" && "url" in input ? input : undefined;
    this.#url = source?.url ?? String(input);
    this.#method = (init.method ?? source?.method ?? "GET").toUpperCase();
    this.#headers = new Headers(init.headers ?? source?.headers);
    this.#credentials = init.credentials ?? source?.credentials ?? "same-origin";
  }

  get credentials(): RequestCredentials {
    return this.#credentials;
  }

  get headers(): Headers {
    return this.#headers;
  }

  get method(): string {
    return this.#method;
  }

  get url(): string {
    return this.#url;
  }
}

globals.Request ??= _PythonRequest as unknown as typeof Request;

class PythonResponse {
  readonly body: ReadableStream<Uint8Array>;
  readonly headers: Headers;
  readonly ok: boolean;
  readonly status: number;
  readonly #body: Uint8Array;

  constructor(body: Uint8Array, init: ResponseInit = {}) {
    this.#body = body;
    this.body = pythonResponseBody(body);
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.headers = new Headers(init.headers);
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    return this.#body.slice().buffer;
  }

  async text(): Promise<string> {
    return new TextDecoder().decode(this.#body);
  }

  async json(): Promise<unknown> {
    return JSON.parse(await this.text());
  }
}

function pythonResponseBody(body: Uint8Array): ReadableStream<Uint8Array> {
  let consumed = false;
  return {
    cancel: async () => {
      consumed = true;
    },
    getReader: () => ({
      read: async () => {
        if (consumed) return { done: true, value: undefined };
        consumed = true;
        return { done: false, value: body };
      },
      releaseLock() {},
    }),
  } as unknown as ReadableStream<Uint8Array>;
}

globals.Response ??= PythonResponse as unknown as typeof Response;
globals.structuredClone ??= ((value: unknown) => cloneStructured(value)) as typeof structuredClone;
globals.TextEncoder ??= class TextEncoder {
  encode(value: string): Uint8Array {
    const encoded = unescape(encodeURIComponent(String(value)));
    return Uint8Array.from(encoded, (character) => character.charCodeAt(0));
  }
} as typeof TextEncoder;
globals.TextDecoder ??= class TextDecoder {
  decode(value?: ArrayBuffer | ArrayBufferView): string {
    const bytes =
      value instanceof ArrayBuffer
        ? new Uint8Array(value)
        : value
          ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
          : new Uint8Array();
    const encoded = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
    return decodeURIComponent(escape(encoded));
  }
} as typeof TextDecoder;
const { URL: WhatwgURL, URLSearchParams: WhatwgURLSearchParams } =
  require("whatwg-url") as typeof import("whatwg-url");
globals.URL ??= WhatwgURL as unknown as typeof URL;
globals.URLSearchParams ??= WhatwgURLSearchParams as unknown as typeof URLSearchParams;
globals.fetch ??= (async (input: string | URL | Request, init: RequestInit = {}) => {
  const request = typeof input === "object" && "url" in input ? input : undefined;
  const headers = init.headers ?? request?.headers;
  const response = await pythonHost().http.fetch(
    request?.url ?? String(input),
    init.method ?? request?.method,
    headers ? Object.fromEntries(new Headers(headers).entries()) : undefined,
    requestBody(init.body),
  );
  return new Response(Uint8Array.from(response.body), {
    status: response.status,
    headers: response.headers,
  });
}) as typeof fetch;

function requestBody(body: BodyInit | null | undefined): string | undefined {
  if (typeof body === "string") return body;
  if (body instanceof URLSearchParams) return body.toString();
  return undefined;
}

function cloneStructured(value: unknown, seen = new Map<object, unknown>()): unknown {
  if (value === null || typeof value !== "object") return value;
  const cached = seen.get(value);
  if (cached !== undefined) return cached;
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) {
    const clone: unknown[] = [];
    seen.set(value, clone);
    for (const item of value) clone.push(cloneStructured(item, seen));
    return clone;
  }
  if (Object.getPrototypeOf(value) === Object.prototype) {
    const clone: Record<string, unknown> = {};
    seen.set(value, clone);
    for (const [key, item] of Object.entries(value)) clone[key] = cloneStructured(item, seen);
    return clone;
  }
  throw new TypeError(`PythonMonkey structuredClone does not support ${value.constructor.name}`);
}
