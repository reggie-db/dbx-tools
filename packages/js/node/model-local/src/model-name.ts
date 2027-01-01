/**
 * Ollama model names: normalization, local-only validation and registry lookup.
 *
 * @module
 */

const DEFAULT_REGISTRY = "registry.ollama.ai";
const DEFAULT_NAMESPACE = "library";
const DEFAULT_TAG = "latest";

/**
 * Add the implicit `:latest` tag so a name compares equal to what Ollama lists.
 * Cloud models are refused because they do not run on this machine.
 */
export function localModelName(model: string): string {
  const name = model.trim();
  if (!name) throw new TypeError("model name must not be empty");
  const slash = name.lastIndexOf("/");
  const colon = name.indexOf(":", slash + 1);
  const tagged = colon < 0 ? `${name}:${DEFAULT_TAG}` : name;
  if (/[:-]cloud$/i.test(tagged)) {
    throw new TypeError(`cloud models are not local models: ${model}`);
  }
  return tagged;
}

/** Manifest URL for a model in the Ollama registry or an OCI-style host such as `hf.co`. */
export function registryManifestUrl(model: string): string {
  const name = localModelName(model);
  const colon = name.lastIndexOf(":");
  const segments = name.slice(0, colon).split("/");
  const tag = name.slice(colon + 1);
  const host = segments.length > 2 ? segments.shift() : DEFAULT_REGISTRY;
  const path = segments.length > 1 ? segments.join("/") : `${DEFAULT_NAMESPACE}/${segments[0]}`;
  return `https://${host}/v2/${path}/manifests/${tag}`;
}
