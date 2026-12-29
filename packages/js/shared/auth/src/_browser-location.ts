/** Typed access to `location` for consumers compiled without DOM types. */
interface BrowserLocation {
  readonly hostname: string;
  readonly origin: string;
  assign(url: string): void;
}

/** The current page location, or `undefined` outside a browser. */
export function browserLocation(): BrowserLocation | undefined {
  return (globalThis as unknown as { location?: BrowserLocation }).location;
}
