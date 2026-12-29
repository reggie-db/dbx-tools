import type { AuthStatus } from "@dbx-tools/shared-auth";
import { createContext } from "react";

/** Session already checked by an enclosing sign-in gate. */
export const AuthGateContext = createContext<AuthStatus | null | undefined>(undefined);
