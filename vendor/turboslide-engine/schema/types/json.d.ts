export declare function canonicalJson(value: unknown): string;
/** Parses JSON and reports the file in the error, for the CLI's exit code 2 path. */
export declare function parseJson(text: string, file?: string): unknown;
