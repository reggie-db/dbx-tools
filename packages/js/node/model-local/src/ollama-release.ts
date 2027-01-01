/**
 * Pinned Ollama and `gguf-parser` release assets with their published digests.
 *
 * @module
 */

/** Pinned managed Ollama version. */
export const OLLAMA_VERSION = "0.40.26";

/** Pinned memory estimator version. */
export const GGUF_PARSER_VERSION = "0.32.1";

/** One Ollama release archive and the layout it unpacks to. */
export interface OllamaAsset {
  readonly file: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly entrypoint: string;
  readonly requiredPaths: readonly string[];
}

const DARWIN: OllamaAsset = {
  file: "ollama-darwin.tgz",
  sha256: "9398294c675959cbe0e01aa87682dc01efd36a38d307eaa7ce1ba4bae040ab3c",
  bytes: 199_141_603,
  entrypoint: "ollama",
  requiredPaths: ["llama-server"],
};

/** Ollama assets by `platform-arch`. The Linux archives cover CPU and NVIDIA. */
export const OLLAMA_ASSETS: Readonly<Record<string, OllamaAsset>> = {
  "darwin-arm64": DARWIN,
  "darwin-x64": DARWIN,
  "linux-x64": {
    file: "ollama-linux-amd64.tar.zst",
    sha256: "af4d3fd9162092b20626fcf1c28903d45fffe4b32a58a10343121467122a802d",
    bytes: 1_757_318_934,
    entrypoint: "bin/ollama",
    requiredPaths: ["lib/ollama"],
  },
  "linux-arm64": {
    file: "ollama-linux-arm64.tar.zst",
    sha256: "9be76f2e6c315b9d60b4a4bdcf6620e91bb742ab238f0daffb71a4c8e110aaaa",
    bytes: 1_822_722_683,
    entrypoint: "bin/ollama",
    requiredPaths: ["lib/ollama"],
  },
  "win32-x64": {
    file: "ollama-windows-amd64.zip",
    sha256: "29af00634c3e9122d0c48bc4973b96b5a1fd62ce359b0a25043c36c522bfc891",
    bytes: 1_812_044_673,
    entrypoint: "ollama.exe",
    requiredPaths: ["lib/ollama"],
  },
  "win32-arm64": {
    file: "ollama-windows-arm64.zip",
    sha256: "fe1fd4d173883f2f4cc2dee2b33df05412afdc7ca4635690a3048aaa67687984",
    bytes: 467_698_014,
    entrypoint: "ollama.exe",
    requiredPaths: ["lib/ollama"],
  },
};

/** `gguf-parser` assets and digests by `platform-arch`. */
export const GGUF_PARSER_ASSETS: Readonly<
  Record<string, { readonly file: string; readonly sha256: string }>
> = {
  "darwin-arm64": {
    file: "gguf-parser-darwin-arm64",
    sha256: "4b861d7e5323d4e865476eb04316921bfc406c6f9a75ffb8f6831a5daa53c7b5",
  },
  "darwin-x64": {
    file: "gguf-parser-darwin-amd64",
    sha256: "7d8428a5b233f4d66d04046f0d7d46aa0ffcb0b20b4b1da7e771d3404c01ab39",
  },
  "linux-x64": {
    file: "gguf-parser-linux-amd64",
    sha256: "92db1a77ff92480286a359efd9916f0216ce7dbf6fc5685232dd687efd26952d",
  },
  "linux-arm64": {
    file: "gguf-parser-linux-arm64",
    sha256: "fdb20117e6ecc63eaf656d1e77956f0c34c6e037b1a9431ec4a00022e415dff7",
  },
  "win32-x64": {
    file: "gguf-parser-windows-amd64.exe",
    sha256: "da37feb7c0ae4367b0fac0b55c97099e33941377017f20f10df78570b005cc69",
  },
  "win32-arm64": {
    file: "gguf-parser-windows-arm64.exe",
    sha256: "839add5ebe7de68269d10f7b2bedddebee59b1da456bed3c44668c5024734b0d",
  },
};
