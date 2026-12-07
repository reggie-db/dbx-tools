import { z } from 'zod';
export type ImportResidual = {
    /** Inline CSS declarations applied to the block root, for example `gap:10px`. */
    style?: string;
    /** Extra class names kept on the block root so residual rules can target them. */
    classes?: string[];
    /**
     * Scoped CSS rules; on a slide they are rewritten under `.ts-x-<slideId>`. Made safe inside a
     * style element when parsed (style-text.ts).
     */
    css?: string;
    /** The original scoped class of the source section, for the report. */
    scope?: string;
};
export declare const importResidualSchema: z.ZodObject<{
    style: z.ZodOptional<z.ZodString>;
    classes: z.ZodOptional<z.ZodArray<z.ZodString>>;
    css: z.ZodOptional<z.ZodString>;
    scope: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
/**
 * `ext` with `import.css` made safe inside a style element (style-text.ts), the same object when
 * there is nothing to change. `extSchema` runs it on every slide, block and asset it parses, so a
 * write cannot store the breakout and a deck stored before the check loads with it neutralised.
 */
export declare function withSafeImportCss(ext: Record<string, unknown>): Record<string, unknown>;
/** An `ext` record that may carry the importer's residual. */
export type ExtWithImport = Record<string, unknown> & {
    import?: ImportResidual;
};
/**
 * Reads `ext.import` from a slide, block or asset `ext` record. Returns undefined when the record
 * is absent or does not parse, so a renderer never trusts a hand-edited residual.
 */
export declare function importResidual(ext: Record<string, unknown> | undefined): ImportResidual | undefined;
/** Returns `ext` with `import` merged over the current residual. */
export declare function withImportResidual(ext: Record<string, unknown> | undefined, patch: ImportResidual): ExtWithImport;
/**
 * `ext.assist` on a block or a slide the assistant wrote: when, under which run and from which
 * card. The stage draws the chip word "Assistant" while it is set; the seller's next edit of the
 * block clears it (the editor's commit does that), so the mark says "not yet read by a person"
 * and nothing else. The exports, the standalone HTML and the published player carry it as plain
 * `ext` data and draw nothing from it.
 */
export type AssistMark = {
    /** ISO 8601, the Accept */
    at: string;
    /** the assistant's run id, the same the write's author carries */
    runId: string;
    /** the card id the write came from */
    card: string;
};
export declare const assistMarkSchema: z.ZodObject<{
    at: z.ZodString;
    runId: z.ZodString;
    card: z.ZodString;
}, z.core.$strict>;
/** Reads `ext.assist`; undefined when absent or malformed, so a hand edited record draws nothing. */
export declare function assistMark(ext: Record<string, unknown> | undefined): AssistMark | undefined;
/** Returns `ext` with the assistant's mark set. */
export declare function withAssistMark(ext: Record<string, unknown> | undefined, mark: AssistMark): Record<string, unknown>;
/**
 * Returns `ext` without the assistant's mark: undefined when nothing else was there (so the
 * block loses the `ext` key altogether), the rest of the record otherwise.
 */
export declare function withoutAssistMark(ext: Record<string, unknown> | undefined): Record<string, unknown> | undefined;
