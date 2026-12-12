/**
 * Types for the subset of the `fontkit` 3.0.0 public API used by brand font
 * verification. The published package ships no declarations; these mirror its
 * documented `create()` result and decoded table fields.
 */
declare module "fontkit" {
  /** Decoded OS/2 table fields read during verification. */
  interface FontkitOs2Table {
    usWeightClass: number;
    fsSelection: { italic: boolean; oblique: boolean };
    fsType: { noEmbedding: boolean; viewOnly: boolean; editable: boolean };
  }

  /** One variation axis exposed by a variable font. */
  interface FontkitVariationAxis {
    name: string;
    min: number;
    default: number;
    max: number;
  }

  /** Decoded single font returned by {@link create}. */
  interface FontkitFont {
    readonly familyName: string | null;
    readonly subfamilyName: string | null;
    readonly variationAxes: Record<string, FontkitVariationAxis>;
    readonly "OS/2"?: FontkitOs2Table;
    readonly "CFF "?: unknown;
    readonly CFF2?: unknown;
    getName(key: string, lang?: string): string | null;
  }

  /** Decode a font buffer; throws for unknown or malformed formats. */
  export function create(buffer: Uint8Array, postscriptName?: string): FontkitFont;
}
