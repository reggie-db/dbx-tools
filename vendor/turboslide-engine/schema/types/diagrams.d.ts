import type { DiagramKind, DiagramStyle } from './actions.ts';
import { DIAGRAM_KINDS, DIAGRAM_STYLES } from './actions.ts';
import type { Block } from './blocks.ts';
import type { Position } from './position.ts';
export { DIAGRAM_KINDS, DIAGRAM_STYLES };
export type { DiagramKind, DiagramStyle };
/** Google's labels for the six types (R05 A8). */
export declare const DIAGRAM_KIND_LABELS: Readonly<Record<DiagramKind, string>>;
/** The three styles as the panel names them; the theme has one palette, so the styles are its tones. */
export declare const DIAGRAM_STYLE_LABELS: Readonly<Record<DiagramStyle, string>>;
/** The box a diagram lands in when none is given: 960 by 540 centred on the sheet (SPEC-2 2.8.2). */
export declare const DIAGRAM_DEFAULT_BOX: Position;
export type DiagramCounts = {
    min: number;
    max: number;
    /** the count control's name in Google's panel: Items, Levels, Dates, Steps */
    noun: string;
};
export type DiagramTemplate = {
    kind: DiagramKind;
    label: string;
    counts: DiagramCounts;
    styles: ReadonlyArray<DiagramStyle>;
    /** how many labelled nodes (a shape carrying its label, or a timeline's text under a dot) a count gives; the count itself except for a hierarchy */
    nodes: (count: number) => number;
    /** the blocks, positioned inside `box`, every one tagged with `group` */
    make: (count: number, style: DiagramStyle, box: Position, group: string) => Block[];
};
/** The six templates by kind (SPEC-2 2.8.3): counts, styles and `make`. */
export declare const DIAGRAM_TEMPLATES: Readonly<Record<DiagramKind, DiagramTemplate>>;
export declare function isDiagramKind(kind: string): kind is DiagramKind;
export declare function isDiagramStyle(style: string): style is DiagramStyle;
/** A count inside the template's range (the panel's stepper and the CLI clamp the same way). */
export declare function clampDiagramCount(kind: DiagramKind, count: number): number;
/**
 * The blocks of a template at a count and style inside a box, tagged with a group: the shape
 * `diagram.insert` binds as its `deps.diagrams` (store-actions.ts `DiagramMaker`). An unknown kind
 * or style is a TypeError, so a transport that passed the schema never reaches it and a caller
 * that skipped the schema hears why.
 */
export declare function makeDiagram(kind: string, count: number, style: string, box: Position, group: string): Block[];
/**
 * The group tags a duplicate keeps (docs/archive/rounds/OBJECTS.md 4.2 item 3): the groups of which the copied
 * ids hold some member but not every one. A member copied alone (Cmd+D on an entered diagram
 * step) stays in its group, so the copy is one more step of the diagram; a group copied whole
 * (Cmd+D on the selected diagram) is not in the answer and takes a fresh tag, as
 * `block.duplicate` gives it today (store-actions.ts `blockDuplicate`). Pure over the slide's
 * placed blocks and the ids; a block without a position or a group counts for nothing.
 */
export declare function groupsKeptOnDuplicate(blocks: ReadonlyArray<Pick<Block, 'id' | 'pos'>>, copiedIds: ReadonlyArray<string>): Set<string>;
