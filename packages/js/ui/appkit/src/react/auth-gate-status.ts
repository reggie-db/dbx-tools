import { usePluginClientConfig } from "@databricks/appkit-ui/react";
import {
  AUTH_BASE_PATH,
  AUTH_GATE_PLUGIN_NAME,
  getAuthStatus,
  resolveAuthGateBasePath,
  type AuthStatus,
} from "@dbx-tools/shared-auth";
import { useContext, useEffect, useState } from "react";
import { AuthGateContext } from "./_auth-gate-context.ts";
import { scopedStorageKey } from "./storage.ts";

/**
 * Read the optional AppKit or tunnel gate. Only ungated hosts use unscoped keys.
 * While identity is unknown, storageKey returns undefined to disable persistence.
 */
export function useAuthGateStatus() {
  const inherited = useContext(AuthGateContext);
  const config = usePluginClientConfig<unknown>(AUTH_GATE_PLUGIN_NAME);
  const basePath = inherited !== undefined ? AUTH_BASE_PATH : resolveAuthGateBasePath(config);
  const [result, setResult] = useState<AuthStatus | null>();
  useEffect(() => {
    if (inherited || !basePath) return;
    let cancelled = false;
    void getAuthStatus(basePath).then(
      (status) => {
        if (!cancelled) setResult(status);
      },
      () => {
        if (!cancelled) setResult(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [basePath, inherited]);

  const status = inherited ?? result;
  const loading = Boolean(basePath && status === undefined);
  const ungated = !basePath || status?.enabled === false;
  const email = status?.authenticated ? status.email?.trim().toLowerCase() : undefined;
  const storageKey = (key: string) =>
    ungated ? key : email ? scopedStorageKey(key, email) : undefined;
  return { basePath, status, loading, ungated, storageKey };
}
