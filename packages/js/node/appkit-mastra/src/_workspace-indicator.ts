/**
 * Development workspace token shown in the chat composer.
 *
 * @module
 */
import { ServiceContext } from "@databricks/appkit";
import { listProfiles, resolveProfile } from "@dbx-tools/auth";
import { classifyUpstream, matchProfile } from "@dbx-tools/auth-fetch";
import { workspaceClient } from "@dbx-tools/databricks";
import { log, toError } from "@dbx-tools/shared-core";

const logger = log.logger("mastra/workspace-indicator");

/** Injectable lookups, primarily for deterministic tests. */
export interface WorkspaceIndicatorDependencies {
  /** Host of the client serving chat; defaults to the AppKit service client. */
  servingHost?: () => Promise<string | undefined>;
  /** Accounts API workspace-name lookup for the serving credential. */
  workspaceName?: () => Promise<string | undefined>;
}

/**
 * Resolve the composer label for the credential serving chat.
 *
 * The configured profile name wins. When the AppKit service client exists, the
 * label names the profile configured for that client's workspace, using the
 * environment-selected profile only to break ties, so the token never names a
 * different workspace. The Accounts API workspace name is the nonsecret
 * fallback when no configured profile matches, and `null` hides the token.
 */
export async function workspaceIndicatorLabel(
  dependencies: WorkspaceIndicatorDependencies = {},
): Promise<string | null> {
  const configured = process.env.DATABRICKS_CONFIG_PROFILE?.trim() || undefined;
  const selected = resolveProfile(configured ? { profile: configured } : {})?.name ?? configured;
  const host = await (dependencies.servingHost ?? servingHost)();
  const profile = host ? servingProfile(host, selected) : selected;
  if (profile) return profile;
  const name = await (
    dependencies.workspaceName ?? (() => workspaceClient.tryGetWorkspaceName())
  )();
  return name?.trim() || null;
}

async function servingHost(): Promise<string | undefined> {
  if (!ServiceContext.isInitialized()) return undefined;
  try {
    return await ServiceContext.get().client.getHost();
  } catch (error) {
    logger.debug("serving workspace host unavailable", { error: toError(error) });
    return undefined;
  }
}

/** Configured profile for the serving workspace; the selected profile only breaks ties. */
function servingProfile(host: string, selected: string | undefined): string | undefined {
  const upstream = classifyUpstream(host);
  if (!upstream?.credentialed) return undefined;
  const profiles = listProfiles();
  try {
    const name = matchProfile(upstream, { profiles, fallbackProfile: selected });
    const match = profiles.find((profile) => profile.name === name);
    const target = match?.host ? classifyUpstream(match.host) : undefined;
    // matchProfile's last-resort fallback may name another workspace; never label that.
    const sameWorkspace =
      target?.origin === upstream.origin ||
      Boolean(upstream.workspaceId && match?.workspaceId === upstream.workspaceId);
    return sameWorkspace ? name : undefined;
  } catch (error) {
    logger.debug("no configured profile matches the serving workspace", {
      error: toError(error),
    });
    return undefined;
  }
}
