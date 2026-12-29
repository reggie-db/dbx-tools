import { Button, Input, Label } from "@databricks/appkit-ui/react";
import { getAuthStatus, type AuthStatus } from "@dbx-tools/shared-auth";
import {
  type PasskeyOperation,
  passkeyDisplayName,
  passkeysAvailable,
  beginPasskeySignIn,
  requestEmailOtp,
  verifyEmailOtp,
  beginPasskeyEnrollment,
} from "@dbx-tools/shared-auth/browser";
import { parseEmails, isEmail } from "@dbx-tools/shared-core";
import { KeyRoundIcon } from "lucide-react";
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { BrandIcon, useBrand } from "../../branding/react/brand.tsx";
import { AuthGateContext } from "../../react/_auth-gate-context.ts";

type Phase = "loading" | "email" | "code" | "authed" | "open";

/** Protected content and optional sign-in copy rendered by {@link AuthGate}. */
export interface AuthGateProps {
  children: ReactNode;
  title?: string;
  description?: string;
  /** Prefix added before the humanized tunnel subdomain in new passkey names. */
  passkeyNamePrefix?: string;
}

/** Email OTP gate with conditional passkey sign-in and optional inline enrollment. */
export function AuthGate({
  children,
  title,
  description,
  passkeyNamePrefix,
}: AuthGateProps): ReactNode {
  const { context: brand } = useBrand();
  const [phase, setPhase] = useState<Phase>("loading");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [session, setSession] = useState<AuthStatus>();
  const passkeysEnabled = session?.passkeysEnabled === true && passkeysAvailable();
  const configuredPasskeyNamePrefix = session?.passkeyNamePrefix;
  const [createPasskey, setCreatePasskey] = useState(true);
  const id = useId();
  const passkeyOperation = useRef<PasskeyOperation | undefined>(undefined);

  const cancelPasskey = useCallback(() => {
    const operation = passkeyOperation.current;
    passkeyOperation.current = undefined;
    operation?.cancel();
  }, []);

  useEffect(() => cancelPasskey, [cancelPasskey]);

  useEffect(() => {
    let cancelled = false;
    void getAuthStatus()
      .then((status) => {
        if (cancelled) return;
        setSession(status);
        setPhase(status.enabled ? (status.authenticated ? "authed" : "email") : "open");
      })
      .catch(() => {
        if (!cancelled) setPhase("email");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!passkeysEnabled || phase !== "email") {
      cancelPasskey();
      return;
    }
    if (
      typeof PublicKeyCredential === "undefined" ||
      typeof PublicKeyCredential.isConditionalMediationAvailable !== "function"
    ) {
      return;
    }
    let cancelled = false;
    let ownedOperation: PasskeyOperation | undefined;
    // Conditional mediation cannot reveal whether a credential exists. It lets
    // the browser offer one immediately on the focused `webauthn` input without
    // showing an empty modal to users who have no passkey.
    void PublicKeyCredential.isConditionalMediationAvailable()
      .then(async (available) => {
        if (cancelled) return;
        if (!available) return;
        cancelPasskey();
        const operation = beginPasskeySignIn(true);
        ownedOperation = operation;
        passkeyOperation.current = operation;
        const authenticated = await operation.result;
        if (passkeyOperation.current === operation) {
          passkeyOperation.current = undefined;
          if (!cancelled && authenticated) setPhase("authed");
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      ownedOperation?.cancel();
      if (passkeyOperation.current === ownedOperation) passkeyOperation.current = undefined;
    };
  }, [cancelPasskey, passkeysEnabled, phase]);

  const requestCode = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (busy) return;
      const addresses = parseEmails(email);
      const address = addresses[0];
      if (addresses.length !== 1 || !address || !isEmail(address)) {
        setNotice("Enter a valid email address.");
        return;
      }
      cancelPasskey();
      setBusy(true);
      setNotice(null);
      setEmail(address);
      try {
        if (!(await requestEmailOtp(address))) throw new Error("OTP request failed");
        setPhase("code");
      } catch {
        setNotice("Unable to request a verification code. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [busy, cancelPasskey, email],
  );

  const verifyCode = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!code.trim() || busy) return;
      setBusy(true);
      setNotice(null);
      try {
        const verified = await verifyEmailOtp(
          email,
          code.trim(),
          email.split("@")[0] || "User",
        ).catch(() => false);
        if (!verified) {
          setNotice("That verification code is incorrect or has expired.");
          return;
        }
        if (passkeysEnabled && createPasskey) {
          let operation: PasskeyOperation | undefined;
          try {
            operation = beginPasskeyEnrollment(
              passkeyDisplayName(passkeyNamePrefix ?? configuredPasskeyNamePrefix),
            );
            passkeyOperation.current = operation;
            await operation.result;
          } catch {
            // The verified OTP session remains valid when enrollment is unavailable or cancelled.
          } finally {
            if (operation && passkeyOperation.current === operation) {
              passkeyOperation.current = undefined;
            }
          }
        }
        setPhase("authed");
      } finally {
        setBusy(false);
      }
    },
    [
      busy,
      code,
      configuredPasskeyNamePrefix,
      createPasskey,
      email,
      passkeyNamePrefix,
      passkeysEnabled,
    ],
  );

  const usePasskey = useCallback(async () => {
    cancelPasskey();
    const operation = beginPasskeySignIn();
    passkeyOperation.current = operation;
    setBusy(true);
    setNotice(null);
    try {
      if (!(await operation.result)) throw new Error("Passkey authentication failed");
      if (passkeyOperation.current !== operation) return;
      passkeyOperation.current = undefined;
      setPhase("authed");
    } catch {
      if (passkeyOperation.current === operation) {
        setNotice("Unable to sign in with a passkey. Use email recovery instead.");
      }
    } finally {
      if (passkeyOperation.current === operation) {
        passkeyOperation.current = undefined;
        setBusy(false);
      }
    }
  }, [cancelPasskey]);

  if (phase === "authed" || phase === "open") {
    // A sign-in after the initial check needs a fresh identity lookup.
    const checked = phase === "open" || session?.authenticated ? session : null;
    return <AuthGateContext.Provider value={checked}>{children}</AuthGateContext.Provider>;
  }
  if (phase === "loading") return null;

  return (
    <div className="flex min-h-svh items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-7">
        <div className="mb-6 space-y-4 text-foreground">
          <BrandIcon className="size-8" alt="" aria-hidden />
          <h1 className="text-xl font-semibold tracking-tight">
            {title ?? `Sign in to ${brand.name}`}
          </h1>
        </div>
        {description || phase === "code" ? (
          <p className="mb-4 break-words text-sm text-muted-foreground">
            {phase === "code" ? `Check ${email} for a verification code.` : description}
          </p>
        ) : null}

        {phase === "email" ? (
          <form noValidate onSubmit={requestCode} className="space-y-3">
            <Label htmlFor={`${id}-email`}>Email</Label>
            <Input
              id={`${id}-email`}
              type="email"
              autoComplete="email webauthn"
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-11 text-base md:text-base"
              required
            />
            <Button type="submit" disabled={busy} className="h-11 w-full">
              Send code
            </Button>
            {passkeysEnabled ? (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                className="h-11 w-full text-muted-foreground"
                onClick={usePasskey}
              >
                Passkey
              </Button>
            ) : null}
          </form>
        ) : phase === "code" ? (
          <form onSubmit={verifyCode} className="space-y-3">
            <Label htmlFor={`${id}-code`}>Verification code</Label>
            <div className="flex items-center gap-2">
              <Input
                id={`${id}-code`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                placeholder="6-digit code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className="h-11 min-w-0 flex-1 text-base md:text-base"
                required
              />
              {passkeysEnabled ? (
                <Button
                  type="button"
                  variant="outline"
                  className={`size-11 shrink-0 p-0 ${createPasskey ? "border-primary bg-primary/10 text-primary" : ""}`}
                  disabled={busy}
                  onClick={() => setCreatePasskey((current) => !current)}
                  aria-label="Create a passkey after sign-in"
                  aria-pressed={createPasskey}
                  title="Create a passkey after sign-in"
                >
                  <KeyRoundIcon className="size-5" aria-hidden="true" />
                </Button>
              ) : null}
            </div>
            <Button type="submit" disabled={busy} className="h-11 w-full">
              Verify
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              className="h-11 w-full text-muted-foreground"
              onClick={() => {
                setCode("");
                setNotice(null);
                setPhase("email");
              }}
            >
              Use a different email
            </Button>
          </form>
        ) : null}

        {notice ? (
          <p role="status" aria-live="polite" className="mt-3 text-xs text-muted-foreground">
            {notice}
          </p>
        ) : null}
      </div>
    </div>
  );
}
