import { z } from 'zod';
export { normalizeRotation, toggleFlip, zOf } from './geometry.ts';
export declare const FLIPS: readonly ['h', 'v', 'hv'];
export type Flip = (typeof FLIPS)[number];
export type Position = {
    x: number;
    y: number;
    w: number;
    h: number;
    /** Stacking order; higher draws later. Absent counts as 0 and document order breaks ties. */
    z?: number;
    /** Rotation in degrees clockwise about the box centre, 0 to 360 exclusive (SPEC-2 2.1.1). */
    rotate?: number;
    /** Mirror across the vertical axis (h), the horizontal axis (v) or both, after the rotation (SPEC-2 2.1.2). */
    flip?: Flip;
    /** The group tag the block shares with the other members of one group (SPEC-2 2.1.3). */
    group?: string;
};
export declare const positionObjectSchema: z.ZodObject<{
    x: z.ZodNumber;
    y: z.ZodNumber;
    w: z.ZodNumber;
    h: z.ZodNumber;
    z: z.ZodOptional<z.ZodNumber>;
    rotate: z.ZodOptional<z.ZodNumber>;
    flip: z.ZodOptional<z.ZodEnum<{
        h: "h";
        hv: "hv";
        v: "v";
    }>>;
    group: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
/** The position group as one inspector control (control `position`, SPEC 6.5). */
export declare const positionSchema: z.ZodOptional<z.ZodObject<{
    x: z.ZodNumber;
    y: z.ZodNumber;
    w: z.ZodNumber;
    h: z.ZodNumber;
    z: z.ZodOptional<z.ZodNumber>;
    rotate: z.ZodOptional<z.ZodNumber>;
    flip: z.ZodOptional<z.ZodEnum<{
        h: "h";
        hv: "hv";
        v: "v";
    }>>;
    group: z.ZodOptional<z.ZodString>;
}, z.core.$strict>>;
/** The centre of a position box. */
export declare function positionCenter(pos: Position): {
    x: number;
    y: number;
};
