export declare const PRESET_DEFINITIONS_SHA256 = "eaff19f4405b3be6822428c96ef46cc685499217366fd58e5e63a5a24739f02f";
export type GuideDefinition = {
    name: string;
    fmla: string;
};
export type AdjustHandle = {
    kind: 'xy';
    pos: [string, string];
    gdRefX?: string;
    minX?: string;
    maxX?: string;
    gdRefY?: string;
    minY?: string;
    maxY?: string;
} | {
    kind: 'polar';
    pos: [string, string];
    gdRefR?: string;
    minR?: string;
    maxR?: string;
    gdRefAng?: string;
    minAng?: string;
    maxAng?: string;
};
export type ConnectionSite = {
    ang: string;
    pos: [string, string];
};
export type PathCommand = {
    op: 'moveTo';
    x: string;
    y: string;
} | {
    op: 'lnTo';
    x: string;
    y: string;
} | {
    op: 'arcTo';
    wR: string;
    hR: string;
    stAng: string;
    swAng: string;
} | {
    op: 'quadBezTo';
    points: [string, string][];
} | {
    op: 'cubicBezTo';
    points: [string, string][];
} | {
    op: 'close';
};
export type PathDefinition = {
    /** The coordinate space the path is drawn in; the shape box when absent. */
    w?: number;
    h?: number;
    /** none, norm, lighten, lightenLess, darken or darkenLess; norm when absent. */
    fill?: string;
    /** false when the path draws no outline. */
    stroke?: boolean;
    extrusionOk?: boolean;
    commands: PathCommand[];
};
export type PresetDefinition = {
    avLst: GuideDefinition[];
    gdLst: GuideDefinition[];
    ahLst: AdjustHandle[];
    cxnLst: ConnectionSite[];
    rect?: {
        l: string;
        t: string;
        r: string;
        b: string;
    };
    pathLst: PathDefinition[];
};
export declare const PRESET_DEFINITIONS: Readonly<Record<string, PresetDefinition>>;
