import { z } from 'zod';
export type InspectorControl = 'text' | 'textarea' | 'number' | 'select' | 'toggle' | 'asset' | 'icon' | 'color'
/** The typography group of typography.ts as one control: size, weight, align, tracking, leading. */
 | 'typography'
/** The position group of position.ts as one control: x, y, w, h and z on the sheet. */
 | 'position' | 'json' | 'readonly';
export type InspectorGroup = 'Slide' | 'Layout' | 'Block' | 'Text' | 'Asset' | 'Advanced';
export type Inspector = {
    /** Accessible label; the control reads `<block id>: <label>` (SPEC 6.5). */
    label: string;
    control: InspectorControl;
    /** The values a select or a snapping number offers. */
    snap?: ReadonlyArray<string | number>;
    group?: InspectorGroup;
    /** One sentence for the inspector's help text and the JSON Schema description. */
    help?: string;
};
export declare const INSPECTOR_KEY = "x-inspector";
/** Attaches an inspector annotation and returns the annotated schema. */
export declare function annotate<T extends z.ZodType>(schema: T, inspector: Inspector): T;
/** Reads the annotation back from any schema, or undefined. */
export declare function readInspector(schema: z.ZodType): Inspector | undefined;
/** The annotations of every property of an object schema, keyed by property name. */
export declare function inspectorsOf(schema: z.ZodObject): Record<string, Inspector>;
