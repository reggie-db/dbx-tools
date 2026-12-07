import type { Slide } from './deck.ts';
import type { FontId } from './fonts.ts';
import type { Mutation, SlideFieldId } from './mutations.ts';
import type { Typography } from './typography.ts';
/** The slide pointer the field records live under. */
export declare const FIELD_TYPOGRAPHY_ROOT = "/typography";
/** The record a field carries, or undefined for the kit's face and the grammar's defaults. */
export declare function slideFieldTypography(slide: Slide, field: SlideFieldId): Typography | undefined;
/** The catalog face a field names of its own, or null for the kit's face (the theme's id counts as none). */
export declare function slideFieldFamily(slide: Slide, field: SlideFieldId): FontId | null;
/** Every field record a slide carries, in field order, for the used family walks. */
export declare function slideFieldTypographies(slide: Slide): Typography[];
/**
 * The one `slide.set` that gives a field a typography record, or takes it away for an empty
 * record: at `/typography` with `{ <field>: record }` when the slide carries no map yet (the
 * inverse removes the map whole), else at `/typography/<field>`; an empty record removes the
 * field, or the map when the field was its last key; null when there is nothing to write. Throws
 * TypeError for a field the slide's kind does not carry.
 */
export declare function fieldTypographyMutation(slide: Slide, field: SlideFieldId, typography: Typography | Record<string, unknown>): Mutation | null;
