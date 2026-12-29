import type { Passkey } from "@better-auth/passkey/client";
import { Button, Input } from "@databricks/appkit-ui/react";
import { getAuthStatus } from "@dbx-tools/shared-auth";
import {
  passkeysAvailable,
  type PasskeyOperation,
  passkeyDisplayName,
  listPasskeys,
  beginPasskeyEnrollment,
  renamePasskey,
  removePasskey,
} from "@dbx-tools/shared-auth/browser";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

/** Styling options for the authenticated passkey management surface. */
export interface PasskeyManagerProps {
  className?: string;
  /** Prefix added before the humanized tunnel subdomain in new passkey names. */
  passkeyNamePrefix?: string;
}

/** Authenticated management surface for a user's Better Auth passkeys. */
export function PasskeyManager({ className, passkeyNamePrefix }: PasskeyManagerProps): ReactNode {
  const [available] = useState(passkeysAvailable);
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [configuredPasskeyNamePrefix, setConfiguredPasskeyNamePrefix] = useState<
    string | undefined
  >();
  const enrollment = useRef<PasskeyOperation | undefined>(undefined);

  const cancelEnrollment = useCallback(() => {
    const operation = enrollment.current;
    enrollment.current = undefined;
    operation?.cancel();
  }, []);

  useEffect(() => cancelEnrollment, [cancelEnrollment]);

  const refresh = useCallback(async () => {
    const [values, status] = await Promise.all([listPasskeys(), getAuthStatus()]);
    setPasskeys(values);
    setNames(Object.fromEntries(values.map((passkey) => [passkey.id, passkey.name ?? "Passkey"])));
    setConfiguredPasskeyNamePrefix(status.passkeyNamePrefix);
    setLoaded(true);
    setNotice(null);
  }, []);

  useEffect(() => {
    if (!available) return;
    void refresh().catch(() => setNotice("Unable to load passkeys."));
  }, [available, refresh]);

  const add = useCallback(async () => {
    cancelEnrollment();
    const operation = beginPasskeyEnrollment(
      passkeyDisplayName(passkeyNamePrefix ?? configuredPasskeyNamePrefix),
    );
    enrollment.current = operation;
    setBusy(true);
    setNotice(null);
    try {
      if (!(await operation.result)) throw new Error("Passkey enrollment failed");
      if (enrollment.current !== operation) return;
      await refresh();
    } catch {
      if (enrollment.current === operation) setNotice("Unable to add a passkey.");
    } finally {
      if (enrollment.current === operation) {
        enrollment.current = undefined;
        setBusy(false);
      }
    }
  }, [cancelEnrollment, configuredPasskeyNamePrefix, passkeyNamePrefix, refresh]);

  const rename = useCallback(
    async (id: string) => {
      const name = names[id]?.trim();
      if (!name) return;
      setBusy(true);
      try {
        if (!(await renamePasskey(id, name))) throw new Error("Passkey rename failed");
        await refresh();
      } catch {
        setNotice("Unable to rename the passkey.");
      } finally {
        setBusy(false);
      }
    },
    [names, refresh],
  );

  const remove = useCallback(
    async (id: string) => {
      setBusy(true);
      try {
        if (!(await removePasskey(id))) throw new Error("Passkey removal failed");
        await refresh();
      } catch {
        setNotice("Unable to remove the passkey.");
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  if (!available) return null;

  return (
    <section className={className} aria-label="Passkeys">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-medium text-foreground">Passkeys</h2>
          <p className="text-sm text-muted-foreground">
            Add more than one device so email remains recovery, not your daily sign-in.
          </p>
        </div>
        <Button type="button" onClick={add} disabled={busy}>
          Add passkey
        </Button>
      </div>
      <div className="space-y-2">
        {passkeys.map((passkey) => (
          <div key={passkey.id} className="flex items-center gap-2 rounded-md border p-2">
            <Input
              aria-label="Passkey name"
              value={names[passkey.id] ?? ""}
              onChange={(event) =>
                setNames((current) => ({ ...current, [passkey.id]: event.target.value }))
              }
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => rename(passkey.id)}
            >
              Save
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => remove(passkey.id)}
            >
              Remove
            </Button>
          </div>
        ))}
        {loaded && passkeys.length === 0 ? (
          <p className="text-sm text-muted-foreground">No passkeys enrolled.</p>
        ) : null}
        {!loaded && !notice ? (
          <p className="text-sm text-muted-foreground">Loading passkeys.</p>
        ) : null}
      </div>
      {notice ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
    </section>
  );
}
