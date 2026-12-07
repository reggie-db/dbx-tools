import { z } from 'zod';
import type { BrandKit } from './brand.ts';
import { APPEARANCES, THEMES } from './deck.ts';
export type Transport = 'cli' | 'mcp' | 'http' | 'window';
export declare const TRANSPORTS: readonly ['cli', 'mcp', 'http', 'window'];
export declare const ALL_TRANSPORTS: ReadonlyArray<Transport>;
/** M1 to M6 are the first six milestones; GS1, GS2 and GS3 are the Google Slides parity rounds (docs/gslides-parity). */
export type Milestone = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'GS1' | 'GS2' | 'GS3' | 'P1';
/** The milestones in landing order, for the manifest's "expected here" answer. */
export declare const MILESTONES: readonly ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'GS1', 'GS2', 'GS3', 'P1'];
/**
 * The palette groups (SPEC 6.1) and the docs sections; presence, sync, comment, share, account and
 * admin are round three's (gslides-parity SPEC-3 12).
 */
export type ActionGroup = 'deck' | 'slide' | 'block' | 'asset' | 'render' | 'lint' | 'version' | 'export' | 'view' | 'studio' | 'presence' | 'sync' | 'comment' | 'share' | 'account' | 'admin';
export declare const ACTION_GROUPS: readonly ["deck", "slide", "block", "asset", "render", "lint", "version", "export", "view", "studio", "presence", "sync", "comment", "share", "account", "admin"];
export type ActionCli = {
    /** The documented command; `<name>` tokens are positionals named after input keys. */
    usage: string;
    /** The input key read from stdin when the usage ends in `< file.json`. */
    stdin?: string;
    /** Input keys the command line does not spell: options of the hosted transports only (SPEC-2 8.1 `batch`, `merge`). */
    omit?: string[];
};
export type ActionSpec = {
    id: ActionId;
    label: string;
    /** One sentence of documentation. */
    doc: string;
    group: ActionGroup;
    mutates: boolean;
    transports: ReadonlyArray<Transport>;
    milestone: Milestone;
    input: z.ZodType;
    output: z.ZodType;
    cli?: ActionCli;
    /** The MCP tool name, deck_<action>. */
    mcp?: string;
    /** An input that parses; the coverage test runs every example through `input`. */
    example: unknown;
};
export declare const ACTION_IDS: readonly ['deck.info', 'deck.create', 'deck.rename', 'deck.set', 'deck.pack', 'deck.unpack', 'deck.push', 'deck.pull', 'deck.list', 'deck.copy', 'deck.trash', 'deck.restore', 'deck.remove', 'deck.setBackground', 'deck.setHtml', 'deck.guides', 'template.list', 'template.slides', 'template.create', 'template.update', 'template.rename', 'template.delete', 'template.setDefault', 'slide.list', 'slide.get', 'slide.insert', 'slide.remove', 'slide.move', 'slide.update', 'slide.replace', 'slide.setLayout', 'slide.new', 'slide.duplicate', 'slide.skip', 'slide.applyLayout', 'slide.import', 'slide.toCanvas', 'slide.setBackground', 'slide.setHtml', 'text.replaceAll', 'block.set', 'block.insert', 'block.remove', 'block.move', 'block.align', 'block.distribute', 'block.order', 'block.duplicate', 'block.group', 'block.ungroup', 'block.regroup', 'block.rotate', 'block.flip', 'block.crop', 'block.mask', 'block.resetImage', 'block.adjust', 'block.setAlt', 'block.shadow', 'block.autofit', 'text.style', 'text.list', 'text.spacing', 'text.columns', 'text.indent', 'text.case', 'text.insert', 'chart.setData', 'chart.setKind', 'table.merge', 'table.unmerge', 'table.insertRows', 'table.insertColumns', 'table.deleteRows', 'table.deleteColumns', 'table.distribute', 'table.cellStyle', 'shape.set', 'line.set', 'diagram.insert', 'section.set', 'slide.lease', 'asset.add', 'asset.dither', 'asset.capture', 'material.capture', 'material.list', 'render.slide', 'render.sheet', 'lint.run', 'fix.run', 'diff.run', 'version.save', 'version.list', 'version.restore', 'judge.bundle', 'view.goto', 'view.mode', 'view.theme', 'view.present', 'view.zoom', 'export.run', 'export.check', 'export.text', 'build.run', 'fonts.build', 'import.run', 'validate.run', 'source.read', 'source.apply', 'controls.list', 'control.activate', 'control.set', 'artifact.download', 'deck.tailor', 'assist.propose', 'assist.accept', 'brand.get', 'brand.set', 'brand.reset', 'font.list', 'logo.search', 'logo.insert', 'logo.refresh', 'shader.list', 'shader.insert', 'shader.set', 'shader.frame', 'shader.capture', 'shader.render', 'admin.avatar.sweep', 'theme.list', 'motion.list', 'motion.add', 'motion.set', 'motion.remove', 'motion.move', 'slide.transition', 'slide.advance', 'presence.list', 'presence.follow', 'presence.unfollow', 'presence.pointer', 'sync.status', 'deck.watch', 'deck.follow', 'comment.add', 'comment.reply', 'comment.edit', 'comment.delete', 'comment.resolve', 'comment.reopen', 'comment.assign', 'comment.done', 'comment.react', 'comment.list', 'comment.get', 'comment.link', 'notification.list', 'notification.markRead', 'notification.settings', 'activity.list', 'version.diff', 'share.get', 'share.setGeneralAccess', 'share.createLink', 'share.revokeLink', 'share.rotateLink', 'share.stop', 'share.invite', 'share.setRole', 'share.remove', 'share.setExpiry', 'share.settings', 'share.requestAccess', 'share.listRequests', 'share.respond', 'share.transferOwnership', 'share.acceptOwnership', 'share.declineOwnership', 'share.claim', 'share.emailCollaborators', 'deck.publish', 'deck.unpublish', 'account.decks', 'account.tokens.create', 'account.tokens.list', 'account.tokens.revoke', 'account.me', 'account.setName', 'account.setAvatar', 'account.sessions', 'account.signOut', 'account.forget', 'admin.bootstrap', 'admin.assignOwner', 'admin.flag', 'admin.migrateStorage', 'admin.mail.list', 'picture.dither', 'picture.materialize', 'slide.setBackgroundPicture', 'slide.setBackgroundMaterial'];
export type ActionId = (typeof ACTION_IDS)[number];
/** The 64 ids round three added (gslides-parity SPEC-3 12, 0.40), in table order. */
export declare const GS3_ACTION_IDS: ("account.decks" | "account.forget" | "account.me" | "account.sessions" | "account.setAvatar" | "account.setName" | "account.signOut" | "account.tokens.create" | "account.tokens.list" | "account.tokens.revoke" | "activity.list" | "admin.assignOwner" | "admin.avatar.sweep" | "admin.bootstrap" | "admin.flag" | "admin.mail.list" | "admin.migrateStorage" | "artifact.download" | "asset.add" | "asset.capture" | "asset.dither" | "assist.accept" | "assist.propose" | "block.adjust" | "block.align" | "block.autofit" | "block.crop" | "block.distribute" | "block.duplicate" | "block.flip" | "block.group" | "block.insert" | "block.mask" | "block.move" | "block.order" | "block.regroup" | "block.remove" | "block.resetImage" | "block.rotate" | "block.set" | "block.setAlt" | "block.shadow" | "block.ungroup" | "brand.get" | "brand.reset" | "brand.set" | "build.run" | "chart.setData" | "chart.setKind" | "comment.add" | "comment.assign" | "comment.delete" | "comment.done" | "comment.edit" | "comment.get" | "comment.link" | "comment.list" | "comment.react" | "comment.reopen" | "comment.reply" | "comment.resolve" | "control.activate" | "control.set" | "controls.list" | "deck.copy" | "deck.create" | "deck.follow" | "deck.guides" | "deck.info" | "deck.list" | "deck.pack" | "deck.publish" | "deck.pull" | "deck.push" | "deck.remove" | "deck.rename" | "deck.restore" | "deck.set" | "deck.setBackground" | "deck.setHtml" | "deck.tailor" | "deck.trash" | "deck.unpack" | "deck.unpublish" | "deck.watch" | "diagram.insert" | "diff.run" | "export.check" | "export.run" | "export.text" | "fix.run" | "font.list" | "fonts.build" | "import.run" | "judge.bundle" | "line.set" | "lint.run" | "logo.insert" | "logo.refresh" | "logo.search" | "material.capture" | "material.list" | "motion.add" | "motion.list" | "motion.move" | "motion.remove" | "motion.set" | "notification.list" | "notification.markRead" | "notification.settings" | "picture.dither" | "picture.materialize" | "presence.follow" | "presence.list" | "presence.pointer" | "presence.unfollow" | "render.sheet" | "render.slide" | "section.set" | "shader.capture" | "shader.frame" | "shader.insert" | "shader.list" | "shader.render" | "shader.set" | "shape.set" | "share.acceptOwnership" | "share.claim" | "share.createLink" | "share.declineOwnership" | "share.emailCollaborators" | "share.get" | "share.invite" | "share.listRequests" | "share.remove" | "share.requestAccess" | "share.respond" | "share.revokeLink" | "share.rotateLink" | "share.setExpiry" | "share.setGeneralAccess" | "share.setRole" | "share.settings" | "share.stop" | "share.transferOwnership" | "slide.advance" | "slide.applyLayout" | "slide.duplicate" | "slide.get" | "slide.import" | "slide.insert" | "slide.lease" | "slide.list" | "slide.move" | "slide.new" | "slide.remove" | "slide.replace" | "slide.setBackground" | "slide.setBackgroundMaterial" | "slide.setBackgroundPicture" | "slide.setHtml" | "slide.setLayout" | "slide.skip" | "slide.toCanvas" | "slide.transition" | "slide.update" | "source.apply" | "source.read" | "sync.status" | "table.cellStyle" | "table.deleteColumns" | "table.deleteRows" | "table.distribute" | "table.insertColumns" | "table.insertRows" | "table.merge" | "table.unmerge" | "template.create" | "template.delete" | "template.list" | "template.rename" | "template.setDefault" | "template.slides" | "template.update" | "text.case" | "text.columns" | "text.indent" | "text.insert" | "text.list" | "text.replaceAll" | "text.spacing" | "text.style" | "theme.list" | "validate.run" | "version.diff" | "version.list" | "version.restore" | "version.save" | "view.goto" | "view.mode" | "view.present" | "view.theme" | "view.zoom")[];
/**
 * The round three writes with no revisioned record to base on (gslides-parity SPEC-3 12): page
 * state (follow, pointer), the principal record (name, avatar, pointer, notification settings),
 * the inbox (mark read), the identity store (tokens, sessions, bootstrap), a checkout mirror
 * (deck.follow), the request list (request access) and the flags. Every other GS3 write names
 * the document's, the comments' or the access record's revision.
 */
export declare const NO_REVISION_WRITES: ReadonlySet<ActionId>;
export declare const outlineSchema: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    slides: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        n: z.ZodNumber;
        title: z.ZodString;
        kind: z.ZodEnum<{
            closing: "closing";
            content: "content";
            mood: "mood";
            opener: "opener";
            statement: "statement";
            title: "title";
        }>;
    }, z.core.$strict>>;
}, z.core.$strict>>;
export declare const slideResultSchema: z.ZodObject<{
    slide: z.ZodDiscriminatedUnion<[z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        schemaMinor: z.ZodOptional<z.ZodNumber>;
        id: z.ZodString;
        title: z.ZodOptional<z.ZodString>;
        notes: z.ZodOptional<z.ZodString>;
        tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
        skip: z.ZodOptional<z.ZodLiteral<true>>;
        counter: z.ZodOptional<z.ZodEnum<{
            off: "off";
            on: "on";
        }>>;
        play: z.ZodOptional<z.ZodEnum<{
            hold: "hold";
            play: "play";
        }>>;
        template: z.ZodOptional<z.ZodEnum<{
            "big-number": "big-number";
            blank: "blank";
            board: "board";
            closing: "closing";
            cols: "cols";
            details: "details";
            figure: "figure";
            matrix: "matrix";
            mood: "mood";
            "one-column": "one-column";
            opener: "opener";
            pair: "pair";
            plain: "plain";
            rows: "rows";
            "section-description": "section-description";
            split: "split";
            statement: "statement";
            "subtitle-body": "subtitle-body";
            table: "table";
            tiles: "tiles";
            title: "title";
            "title-only": "title-only";
        }>>;
        background: z.ZodOptional<z.ZodObject<{
            color: z.ZodUnion<readonly [z.ZodEnum<{
                accent: "accent";
                amber: "amber";
                blue: "blue";
                edge: "edge";
                green: "green";
                hair: "hair";
                "hair-soft": "hair-soft";
                ink: "ink";
                "ink-2": "ink-2";
                paper: "paper";
                plate: "plate";
                red: "red";
                titanium: "titanium";
            }>, z.ZodTemplateLiteral<`#${string}`>]>;
        }, z.core.$strict>>;
        html: z.ZodOptional<z.ZodObject<{
            css: z.ZodOptional<z.ZodString>;
            markup: z.ZodOptional<z.ZodString>;
            layer: z.ZodOptional<z.ZodEnum<{
                over: "over";
                under: "under";
            }>>;
        }, z.core.$strict>>;
        grammar: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                closing: "closing";
                content: "content";
                mood: "mood";
                opener: "opener";
                statement: "statement";
                title: "title";
            }>;
            layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">>>;
            slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                plate: "plate";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
            boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
            fields: z.ZodOptional<z.ZodObject<{
                mark: z.ZodOptional<z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>>;
                measure: z.ZodOptional<z.ZodNumber>;
                picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>>>;
                plate: z.ZodOptional<z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                }, z.core.$strict>>;
                sectionId: z.ZodOptional<z.ZodString>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            block: z.ZodString;
            role: z.ZodEnum<{
                emphasis: "emphasis";
                enter: "enter";
                exit: "exit";
            }>;
            motion: z.ZodUnion<readonly [z.ZodObject<{
                preset: z.ZodEnum<{
                    draw: "draw";
                    fade: "fade";
                    float: "float";
                    "glyph-stagger": "glyph-stagger";
                    "line-reveal": "line-reveal";
                    "pop-in": "pop-in";
                    pulse: "pulse";
                    "push-in": "push-in";
                    "rise-in": "rise-in";
                    "slide-in": "slide-in";
                    "tracking-in": "tracking-in";
                    "type-on": "type-on";
                    wipe: "wipe";
                    "word-rise": "word-rise";
                }>;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
                amount: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                keyframes: z.ZodArray<z.ZodObject<{
                    at: z.ZodNumber;
                    style: z.ZodRecord<z.ZodString, z.ZodString>;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                path: z.ZodString;
                rotate: z.ZodOptional<z.ZodLiteral<true>>;
            }, z.core.$strict>]>;
            start: z.ZodEnum<{
                after: "after";
                click: "click";
                with: "with";
            }>;
            delayMs: z.ZodOptional<z.ZodNumber>;
            durationMs: z.ZodNumber;
            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                "ease-in-out": "ease-in-out";
                "ease-out-expo": "ease-out-expo";
                linear: "linear";
                overshoot: "overshoot";
            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
            repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
            split: z.ZodOptional<z.ZodObject<{
                by: z.ZodEnum<{
                    glyph: "glyph";
                    line: "line";
                    word: "word";
                }>;
                staggerMs: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>>;
        transition: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "blur-swipe": "blur-swipe";
                crossfade: "crossfade";
                "drift-fade": "drift-fade";
                "flip-fade": "flip-fade";
                none: "none";
                "rise-fade": "rise-fade";
                "rotate-fade": "rotate-fade";
                "scale-fade": "scale-fade";
                "slide-fade": "slide-fade";
                "spring-pop": "spring-pop";
                "zoom-through": "zoom-through";
            }>;
            durationMs: z.ZodNumber;
            from: z.ZodOptional<z.ZodEnum<{
                bottom: "bottom";
                left: "left";
                right: "right";
                top: "top";
            }>>;
        }, z.core.$strict>>;
        advance: z.ZodOptional<z.ZodObject<{
            afterMs: z.ZodNumber;
        }, z.core.$strict>>;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        kind: z.ZodLiteral<"content">;
        layout: z.ZodDiscriminatedUnion<[z.ZodObject<{
            type: z.ZodLiteral<"cols">;
            ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                left: z.ZodNumber;
            }, z.core.$strict>, z.ZodObject<{
                right: z.ZodNumber;
            }, z.core.$strict>]>;
            gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
            align: z.ZodOptional<z.ZodEnum<{
                center: "center";
                start: "start";
            }>>;
        }, z.core.$strict>, z.ZodObject<{
            type: z.ZodLiteral<"split">;
            gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
            head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                cols: z.ZodLiteral<"4/8" | "5/7">;
                align: z.ZodOptional<z.ZodEnum<{
                    baseline: "baseline";
                    start: "start";
                }>>;
            }, z.core.$strict>]>>;
            body: z.ZodOptional<z.ZodObject<{
                align: z.ZodEnum<{
                    center: "center";
                    end: "end";
                    start: "start";
                }>;
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            type: z.ZodLiteral<"center">;
        }, z.core.$strict>, z.ZodObject<{
            type: z.ZodLiteral<"left-mid">;
        }, z.core.$strict>, z.ZodObject<{
            type: z.ZodLiteral<"stack">;
            gap: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>, z.ZodObject<{
            type: z.ZodLiteral<"freeform">;
        }, z.core.$strict>], "type">;
        slots: z.ZodRecord<z.ZodEnum<{
            body: "body";
            head: "head";
            headLeft: "headLeft";
            headRight: "headRight";
            left: "left";
            main: "main";
            right: "right";
        }> & z.core.$partial, z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>>;
    }, z.core.$strict>, z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        schemaMinor: z.ZodOptional<z.ZodNumber>;
        id: z.ZodString;
        title: z.ZodOptional<z.ZodString>;
        notes: z.ZodOptional<z.ZodString>;
        tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
        skip: z.ZodOptional<z.ZodLiteral<true>>;
        counter: z.ZodOptional<z.ZodEnum<{
            off: "off";
            on: "on";
        }>>;
        play: z.ZodOptional<z.ZodEnum<{
            hold: "hold";
            play: "play";
        }>>;
        template: z.ZodOptional<z.ZodEnum<{
            "big-number": "big-number";
            blank: "blank";
            board: "board";
            closing: "closing";
            cols: "cols";
            details: "details";
            figure: "figure";
            matrix: "matrix";
            mood: "mood";
            "one-column": "one-column";
            opener: "opener";
            pair: "pair";
            plain: "plain";
            rows: "rows";
            "section-description": "section-description";
            split: "split";
            statement: "statement";
            "subtitle-body": "subtitle-body";
            table: "table";
            tiles: "tiles";
            title: "title";
            "title-only": "title-only";
        }>>;
        background: z.ZodOptional<z.ZodObject<{
            color: z.ZodUnion<readonly [z.ZodEnum<{
                accent: "accent";
                amber: "amber";
                blue: "blue";
                edge: "edge";
                green: "green";
                hair: "hair";
                "hair-soft": "hair-soft";
                ink: "ink";
                "ink-2": "ink-2";
                paper: "paper";
                plate: "plate";
                red: "red";
                titanium: "titanium";
            }>, z.ZodTemplateLiteral<`#${string}`>]>;
        }, z.core.$strict>>;
        html: z.ZodOptional<z.ZodObject<{
            css: z.ZodOptional<z.ZodString>;
            markup: z.ZodOptional<z.ZodString>;
            layer: z.ZodOptional<z.ZodEnum<{
                over: "over";
                under: "under";
            }>>;
        }, z.core.$strict>>;
        grammar: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                closing: "closing";
                content: "content";
                mood: "mood";
                opener: "opener";
                statement: "statement";
                title: "title";
            }>;
            layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">>>;
            slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                plate: "plate";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
            boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
            fields: z.ZodOptional<z.ZodObject<{
                mark: z.ZodOptional<z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>>;
                measure: z.ZodOptional<z.ZodNumber>;
                picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>>>;
                plate: z.ZodOptional<z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                }, z.core.$strict>>;
                sectionId: z.ZodOptional<z.ZodString>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            block: z.ZodString;
            role: z.ZodEnum<{
                emphasis: "emphasis";
                enter: "enter";
                exit: "exit";
            }>;
            motion: z.ZodUnion<readonly [z.ZodObject<{
                preset: z.ZodEnum<{
                    draw: "draw";
                    fade: "fade";
                    float: "float";
                    "glyph-stagger": "glyph-stagger";
                    "line-reveal": "line-reveal";
                    "pop-in": "pop-in";
                    pulse: "pulse";
                    "push-in": "push-in";
                    "rise-in": "rise-in";
                    "slide-in": "slide-in";
                    "tracking-in": "tracking-in";
                    "type-on": "type-on";
                    wipe: "wipe";
                    "word-rise": "word-rise";
                }>;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
                amount: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                keyframes: z.ZodArray<z.ZodObject<{
                    at: z.ZodNumber;
                    style: z.ZodRecord<z.ZodString, z.ZodString>;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                path: z.ZodString;
                rotate: z.ZodOptional<z.ZodLiteral<true>>;
            }, z.core.$strict>]>;
            start: z.ZodEnum<{
                after: "after";
                click: "click";
                with: "with";
            }>;
            delayMs: z.ZodOptional<z.ZodNumber>;
            durationMs: z.ZodNumber;
            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                "ease-in-out": "ease-in-out";
                "ease-out-expo": "ease-out-expo";
                linear: "linear";
                overshoot: "overshoot";
            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
            repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
            split: z.ZodOptional<z.ZodObject<{
                by: z.ZodEnum<{
                    glyph: "glyph";
                    line: "line";
                    word: "word";
                }>;
                staggerMs: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>>;
        transition: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "blur-swipe": "blur-swipe";
                crossfade: "crossfade";
                "drift-fade": "drift-fade";
                "flip-fade": "flip-fade";
                none: "none";
                "rise-fade": "rise-fade";
                "rotate-fade": "rotate-fade";
                "scale-fade": "scale-fade";
                "slide-fade": "slide-fade";
                "spring-pop": "spring-pop";
                "zoom-through": "zoom-through";
            }>;
            durationMs: z.ZodNumber;
            from: z.ZodOptional<z.ZodEnum<{
                bottom: "bottom";
                left: "left";
                right: "right";
                top: "top";
            }>>;
        }, z.core.$strict>>;
        advance: z.ZodOptional<z.ZodObject<{
            afterMs: z.ZodNumber;
        }, z.core.$strict>>;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        kind: z.ZodLiteral<"opener">;
        sectionId: z.ZodString;
        picture: z.ZodObject<{
            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
            fit: z.ZodLiteral<"cover">;
            position: z.ZodOptional<z.ZodEnum<{
                bottom: "bottom";
                center: "center";
                top: "top";
            }>>;
        }, z.core.$strict>;
        plate: z.ZodObject<{
            side: z.ZodEnum<{
                "lower-left": "lower-left";
                "lower-right": "lower-right";
                "upper-left": "upper-left";
            }>;
            maxWidth: z.ZodLiteral<560 | 720 | 740>;
            blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
        }, z.core.$strict>;
    }, z.core.$strict>, z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        schemaMinor: z.ZodOptional<z.ZodNumber>;
        id: z.ZodString;
        title: z.ZodOptional<z.ZodString>;
        notes: z.ZodOptional<z.ZodString>;
        tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
        skip: z.ZodOptional<z.ZodLiteral<true>>;
        counter: z.ZodOptional<z.ZodEnum<{
            off: "off";
            on: "on";
        }>>;
        play: z.ZodOptional<z.ZodEnum<{
            hold: "hold";
            play: "play";
        }>>;
        template: z.ZodOptional<z.ZodEnum<{
            "big-number": "big-number";
            blank: "blank";
            board: "board";
            closing: "closing";
            cols: "cols";
            details: "details";
            figure: "figure";
            matrix: "matrix";
            mood: "mood";
            "one-column": "one-column";
            opener: "opener";
            pair: "pair";
            plain: "plain";
            rows: "rows";
            "section-description": "section-description";
            split: "split";
            statement: "statement";
            "subtitle-body": "subtitle-body";
            table: "table";
            tiles: "tiles";
            title: "title";
            "title-only": "title-only";
        }>>;
        background: z.ZodOptional<z.ZodObject<{
            color: z.ZodUnion<readonly [z.ZodEnum<{
                accent: "accent";
                amber: "amber";
                blue: "blue";
                edge: "edge";
                green: "green";
                hair: "hair";
                "hair-soft": "hair-soft";
                ink: "ink";
                "ink-2": "ink-2";
                paper: "paper";
                plate: "plate";
                red: "red";
                titanium: "titanium";
            }>, z.ZodTemplateLiteral<`#${string}`>]>;
        }, z.core.$strict>>;
        html: z.ZodOptional<z.ZodObject<{
            css: z.ZodOptional<z.ZodString>;
            markup: z.ZodOptional<z.ZodString>;
            layer: z.ZodOptional<z.ZodEnum<{
                over: "over";
                under: "under";
            }>>;
        }, z.core.$strict>>;
        grammar: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                closing: "closing";
                content: "content";
                mood: "mood";
                opener: "opener";
                statement: "statement";
                title: "title";
            }>;
            layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">>>;
            slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                plate: "plate";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
            boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
            fields: z.ZodOptional<z.ZodObject<{
                mark: z.ZodOptional<z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>>;
                measure: z.ZodOptional<z.ZodNumber>;
                picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>>>;
                plate: z.ZodOptional<z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                }, z.core.$strict>>;
                sectionId: z.ZodOptional<z.ZodString>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            block: z.ZodString;
            role: z.ZodEnum<{
                emphasis: "emphasis";
                enter: "enter";
                exit: "exit";
            }>;
            motion: z.ZodUnion<readonly [z.ZodObject<{
                preset: z.ZodEnum<{
                    draw: "draw";
                    fade: "fade";
                    float: "float";
                    "glyph-stagger": "glyph-stagger";
                    "line-reveal": "line-reveal";
                    "pop-in": "pop-in";
                    pulse: "pulse";
                    "push-in": "push-in";
                    "rise-in": "rise-in";
                    "slide-in": "slide-in";
                    "tracking-in": "tracking-in";
                    "type-on": "type-on";
                    wipe: "wipe";
                    "word-rise": "word-rise";
                }>;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
                amount: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                keyframes: z.ZodArray<z.ZodObject<{
                    at: z.ZodNumber;
                    style: z.ZodRecord<z.ZodString, z.ZodString>;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                path: z.ZodString;
                rotate: z.ZodOptional<z.ZodLiteral<true>>;
            }, z.core.$strict>]>;
            start: z.ZodEnum<{
                after: "after";
                click: "click";
                with: "with";
            }>;
            delayMs: z.ZodOptional<z.ZodNumber>;
            durationMs: z.ZodNumber;
            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                "ease-in-out": "ease-in-out";
                "ease-out-expo": "ease-out-expo";
                linear: "linear";
                overshoot: "overshoot";
            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
            repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
            split: z.ZodOptional<z.ZodObject<{
                by: z.ZodEnum<{
                    glyph: "glyph";
                    line: "line";
                    word: "word";
                }>;
                staggerMs: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>>;
        transition: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "blur-swipe": "blur-swipe";
                crossfade: "crossfade";
                "drift-fade": "drift-fade";
                "flip-fade": "flip-fade";
                none: "none";
                "rise-fade": "rise-fade";
                "rotate-fade": "rotate-fade";
                "scale-fade": "scale-fade";
                "slide-fade": "slide-fade";
                "spring-pop": "spring-pop";
                "zoom-through": "zoom-through";
            }>;
            durationMs: z.ZodNumber;
            from: z.ZodOptional<z.ZodEnum<{
                bottom: "bottom";
                left: "left";
                right: "right";
                top: "top";
            }>>;
        }, z.core.$strict>>;
        advance: z.ZodOptional<z.ZodObject<{
            afterMs: z.ZodNumber;
        }, z.core.$strict>>;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        kind: z.ZodLiteral<"mood">;
        picture: z.ZodObject<{
            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
            fit: z.ZodLiteral<"cover">;
            position: z.ZodOptional<z.ZodEnum<{
                bottom: "bottom";
                center: "center";
                top: "top";
            }>>;
        }, z.core.$strict>;
        plate: z.ZodObject<{
            side: z.ZodEnum<{
                "lower-left": "lower-left";
                "lower-right": "lower-right";
                "upper-left": "upper-left";
            }>;
            maxWidth: z.ZodLiteral<560 | 720 | 740>;
            blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
        }, z.core.$strict>;
    }, z.core.$strict>, z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        schemaMinor: z.ZodOptional<z.ZodNumber>;
        id: z.ZodString;
        title: z.ZodOptional<z.ZodString>;
        notes: z.ZodOptional<z.ZodString>;
        tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
        skip: z.ZodOptional<z.ZodLiteral<true>>;
        counter: z.ZodOptional<z.ZodEnum<{
            off: "off";
            on: "on";
        }>>;
        play: z.ZodOptional<z.ZodEnum<{
            hold: "hold";
            play: "play";
        }>>;
        template: z.ZodOptional<z.ZodEnum<{
            "big-number": "big-number";
            blank: "blank";
            board: "board";
            closing: "closing";
            cols: "cols";
            details: "details";
            figure: "figure";
            matrix: "matrix";
            mood: "mood";
            "one-column": "one-column";
            opener: "opener";
            pair: "pair";
            plain: "plain";
            rows: "rows";
            "section-description": "section-description";
            split: "split";
            statement: "statement";
            "subtitle-body": "subtitle-body";
            table: "table";
            tiles: "tiles";
            title: "title";
            "title-only": "title-only";
        }>>;
        background: z.ZodOptional<z.ZodObject<{
            color: z.ZodUnion<readonly [z.ZodEnum<{
                accent: "accent";
                amber: "amber";
                blue: "blue";
                edge: "edge";
                green: "green";
                hair: "hair";
                "hair-soft": "hair-soft";
                ink: "ink";
                "ink-2": "ink-2";
                paper: "paper";
                plate: "plate";
                red: "red";
                titanium: "titanium";
            }>, z.ZodTemplateLiteral<`#${string}`>]>;
        }, z.core.$strict>>;
        html: z.ZodOptional<z.ZodObject<{
            css: z.ZodOptional<z.ZodString>;
            markup: z.ZodOptional<z.ZodString>;
            layer: z.ZodOptional<z.ZodEnum<{
                over: "over";
                under: "under";
            }>>;
        }, z.core.$strict>>;
        grammar: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                closing: "closing";
                content: "content";
                mood: "mood";
                opener: "opener";
                statement: "statement";
                title: "title";
            }>;
            layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">>>;
            slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                plate: "plate";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
            boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
            fields: z.ZodOptional<z.ZodObject<{
                mark: z.ZodOptional<z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>>;
                measure: z.ZodOptional<z.ZodNumber>;
                picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>>>;
                plate: z.ZodOptional<z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                }, z.core.$strict>>;
                sectionId: z.ZodOptional<z.ZodString>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            block: z.ZodString;
            role: z.ZodEnum<{
                emphasis: "emphasis";
                enter: "enter";
                exit: "exit";
            }>;
            motion: z.ZodUnion<readonly [z.ZodObject<{
                preset: z.ZodEnum<{
                    draw: "draw";
                    fade: "fade";
                    float: "float";
                    "glyph-stagger": "glyph-stagger";
                    "line-reveal": "line-reveal";
                    "pop-in": "pop-in";
                    pulse: "pulse";
                    "push-in": "push-in";
                    "rise-in": "rise-in";
                    "slide-in": "slide-in";
                    "tracking-in": "tracking-in";
                    "type-on": "type-on";
                    wipe: "wipe";
                    "word-rise": "word-rise";
                }>;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
                amount: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                keyframes: z.ZodArray<z.ZodObject<{
                    at: z.ZodNumber;
                    style: z.ZodRecord<z.ZodString, z.ZodString>;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                path: z.ZodString;
                rotate: z.ZodOptional<z.ZodLiteral<true>>;
            }, z.core.$strict>]>;
            start: z.ZodEnum<{
                after: "after";
                click: "click";
                with: "with";
            }>;
            delayMs: z.ZodOptional<z.ZodNumber>;
            durationMs: z.ZodNumber;
            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                "ease-in-out": "ease-in-out";
                "ease-out-expo": "ease-out-expo";
                linear: "linear";
                overshoot: "overshoot";
            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
            repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
            split: z.ZodOptional<z.ZodObject<{
                by: z.ZodEnum<{
                    glyph: "glyph";
                    line: "line";
                    word: "word";
                }>;
                staggerMs: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>>;
        transition: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "blur-swipe": "blur-swipe";
                crossfade: "crossfade";
                "drift-fade": "drift-fade";
                "flip-fade": "flip-fade";
                none: "none";
                "rise-fade": "rise-fade";
                "rotate-fade": "rotate-fade";
                "scale-fade": "scale-fade";
                "slide-fade": "slide-fade";
                "spring-pop": "spring-pop";
                "zoom-through": "zoom-through";
            }>;
            durationMs: z.ZodNumber;
            from: z.ZodOptional<z.ZodEnum<{
                bottom: "bottom";
                left: "left";
                right: "right";
                top: "top";
            }>>;
        }, z.core.$strict>>;
        advance: z.ZodOptional<z.ZodObject<{
            afterMs: z.ZodNumber;
        }, z.core.$strict>>;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        kind: z.ZodLiteral<"closing">;
        picture: z.ZodObject<{
            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
            fit: z.ZodLiteral<"cover">;
            position: z.ZodOptional<z.ZodEnum<{
                bottom: "bottom";
                center: "center";
                top: "top";
            }>>;
        }, z.core.$strict>;
        plate: z.ZodObject<{
            side: z.ZodEnum<{
                "lower-left": "lower-left";
                "lower-right": "lower-right";
                "upper-left": "upper-left";
            }>;
            maxWidth: z.ZodLiteral<560 | 720 | 740>;
            blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
        }, z.core.$strict>;
        mark: z.ZodOptional<z.ZodObject<{
            w: z.ZodNumber;
            h: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        schemaMinor: z.ZodOptional<z.ZodNumber>;
        id: z.ZodString;
        title: z.ZodOptional<z.ZodString>;
        notes: z.ZodOptional<z.ZodString>;
        tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
        skip: z.ZodOptional<z.ZodLiteral<true>>;
        counter: z.ZodOptional<z.ZodEnum<{
            off: "off";
            on: "on";
        }>>;
        play: z.ZodOptional<z.ZodEnum<{
            hold: "hold";
            play: "play";
        }>>;
        template: z.ZodOptional<z.ZodEnum<{
            "big-number": "big-number";
            blank: "blank";
            board: "board";
            closing: "closing";
            cols: "cols";
            details: "details";
            figure: "figure";
            matrix: "matrix";
            mood: "mood";
            "one-column": "one-column";
            opener: "opener";
            pair: "pair";
            plain: "plain";
            rows: "rows";
            "section-description": "section-description";
            split: "split";
            statement: "statement";
            "subtitle-body": "subtitle-body";
            table: "table";
            tiles: "tiles";
            title: "title";
            "title-only": "title-only";
        }>>;
        background: z.ZodOptional<z.ZodObject<{
            color: z.ZodUnion<readonly [z.ZodEnum<{
                accent: "accent";
                amber: "amber";
                blue: "blue";
                edge: "edge";
                green: "green";
                hair: "hair";
                "hair-soft": "hair-soft";
                ink: "ink";
                "ink-2": "ink-2";
                paper: "paper";
                plate: "plate";
                red: "red";
                titanium: "titanium";
            }>, z.ZodTemplateLiteral<`#${string}`>]>;
        }, z.core.$strict>>;
        html: z.ZodOptional<z.ZodObject<{
            css: z.ZodOptional<z.ZodString>;
            markup: z.ZodOptional<z.ZodString>;
            layer: z.ZodOptional<z.ZodEnum<{
                over: "over";
                under: "under";
            }>>;
        }, z.core.$strict>>;
        grammar: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                closing: "closing";
                content: "content";
                mood: "mood";
                opener: "opener";
                statement: "statement";
                title: "title";
            }>;
            layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">>>;
            slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                plate: "plate";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
            boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
            fields: z.ZodOptional<z.ZodObject<{
                mark: z.ZodOptional<z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>>;
                measure: z.ZodOptional<z.ZodNumber>;
                picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>>>;
                plate: z.ZodOptional<z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                }, z.core.$strict>>;
                sectionId: z.ZodOptional<z.ZodString>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            block: z.ZodString;
            role: z.ZodEnum<{
                emphasis: "emphasis";
                enter: "enter";
                exit: "exit";
            }>;
            motion: z.ZodUnion<readonly [z.ZodObject<{
                preset: z.ZodEnum<{
                    draw: "draw";
                    fade: "fade";
                    float: "float";
                    "glyph-stagger": "glyph-stagger";
                    "line-reveal": "line-reveal";
                    "pop-in": "pop-in";
                    pulse: "pulse";
                    "push-in": "push-in";
                    "rise-in": "rise-in";
                    "slide-in": "slide-in";
                    "tracking-in": "tracking-in";
                    "type-on": "type-on";
                    wipe: "wipe";
                    "word-rise": "word-rise";
                }>;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
                amount: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                keyframes: z.ZodArray<z.ZodObject<{
                    at: z.ZodNumber;
                    style: z.ZodRecord<z.ZodString, z.ZodString>;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                path: z.ZodString;
                rotate: z.ZodOptional<z.ZodLiteral<true>>;
            }, z.core.$strict>]>;
            start: z.ZodEnum<{
                after: "after";
                click: "click";
                with: "with";
            }>;
            delayMs: z.ZodOptional<z.ZodNumber>;
            durationMs: z.ZodNumber;
            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                "ease-in-out": "ease-in-out";
                "ease-out-expo": "ease-out-expo";
                linear: "linear";
                overshoot: "overshoot";
            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
            repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
            split: z.ZodOptional<z.ZodObject<{
                by: z.ZodEnum<{
                    glyph: "glyph";
                    line: "line";
                    word: "word";
                }>;
                staggerMs: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>>;
        transition: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "blur-swipe": "blur-swipe";
                crossfade: "crossfade";
                "drift-fade": "drift-fade";
                "flip-fade": "flip-fade";
                none: "none";
                "rise-fade": "rise-fade";
                "rotate-fade": "rotate-fade";
                "scale-fade": "scale-fade";
                "slide-fade": "slide-fade";
                "spring-pop": "spring-pop";
                "zoom-through": "zoom-through";
            }>;
            durationMs: z.ZodNumber;
            from: z.ZodOptional<z.ZodEnum<{
                bottom: "bottom";
                left: "left";
                right: "right";
                top: "top";
            }>>;
        }, z.core.$strict>>;
        advance: z.ZodOptional<z.ZodObject<{
            afterMs: z.ZodNumber;
        }, z.core.$strict>>;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        kind: z.ZodLiteral<"title">;
        mark: z.ZodObject<{
            w: z.ZodNumber;
            h: z.ZodNumber;
        }, z.core.$strict>;
        heading: z.ZodString;
        lead: z.ZodString;
        typography: z.ZodOptional<z.ZodObject<{
            heading: z.ZodOptional<z.ZodObject<{
                size: z.ZodOptional<z.ZodNumber>;
                weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    justify: "justify";
                    left: "left";
                    right: "right";
                }>>;
                tracking: z.ZodOptional<z.ZodNumber>;
                leading: z.ZodOptional<z.ZodNumber>;
                spaceBefore: z.ZodOptional<z.ZodNumber>;
                spaceAfter: z.ZodOptional<z.ZodNumber>;
                columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                indent: z.ZodOptional<z.ZodNumber>;
                family: z.ZodOptional<z.ZodEnum<{
                    "bebas-neue": "bebas-neue";
                    "bricolage-grotesque": "bricolage-grotesque";
                    "dm-sans": "dm-sans";
                    "eb-garamond": "eb-garamond";
                    "fira-code": "fira-code";
                    fraunces: "fraunces";
                    geist: "geist";
                    "geist-mono": "geist-mono";
                    "ibm-plex-mono": "ibm-plex-mono";
                    "ibm-plex-sans": "ibm-plex-sans";
                    "instrument-sans": "instrument-sans";
                    inter: "inter";
                    "jetbrains-mono": "jetbrains-mono";
                    lato: "lato";
                    "libre-baskerville": "libre-baskerville";
                    lora: "lora";
                    manrope: "manrope";
                    merriweather: "merriweather";
                    montserrat: "montserrat";
                    newsreader: "newsreader";
                    nunito: "nunito";
                    "open-sans": "open-sans";
                    oswald: "oswald";
                    "playfair-display": "playfair-display";
                    poppins: "poppins";
                    "pt-serif": "pt-serif";
                    raleway: "raleway";
                    roboto: "roboto";
                    "roboto-mono": "roboto-mono";
                    "schibsted-grotesk": "schibsted-grotesk";
                    "source-sans-3": "source-sans-3";
                    "source-serif-4": "source-serif-4";
                    "space-grotesk": "space-grotesk";
                    "work-sans": "work-sans";
                }>>;
                numerals: z.ZodOptional<z.ZodEnum<{
                    tabular: "tabular";
                }>>;
            }, z.core.$strict>>;
            lead: z.ZodOptional<z.ZodObject<{
                size: z.ZodOptional<z.ZodNumber>;
                weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    justify: "justify";
                    left: "left";
                    right: "right";
                }>>;
                tracking: z.ZodOptional<z.ZodNumber>;
                leading: z.ZodOptional<z.ZodNumber>;
                spaceBefore: z.ZodOptional<z.ZodNumber>;
                spaceAfter: z.ZodOptional<z.ZodNumber>;
                columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                indent: z.ZodOptional<z.ZodNumber>;
                family: z.ZodOptional<z.ZodEnum<{
                    "bebas-neue": "bebas-neue";
                    "bricolage-grotesque": "bricolage-grotesque";
                    "dm-sans": "dm-sans";
                    "eb-garamond": "eb-garamond";
                    "fira-code": "fira-code";
                    fraunces: "fraunces";
                    geist: "geist";
                    "geist-mono": "geist-mono";
                    "ibm-plex-mono": "ibm-plex-mono";
                    "ibm-plex-sans": "ibm-plex-sans";
                    "instrument-sans": "instrument-sans";
                    inter: "inter";
                    "jetbrains-mono": "jetbrains-mono";
                    lato: "lato";
                    "libre-baskerville": "libre-baskerville";
                    lora: "lora";
                    manrope: "manrope";
                    merriweather: "merriweather";
                    montserrat: "montserrat";
                    newsreader: "newsreader";
                    nunito: "nunito";
                    "open-sans": "open-sans";
                    oswald: "oswald";
                    "playfair-display": "playfair-display";
                    poppins: "poppins";
                    "pt-serif": "pt-serif";
                    raleway: "raleway";
                    roboto: "roboto";
                    "roboto-mono": "roboto-mono";
                    "schibsted-grotesk": "schibsted-grotesk";
                    "source-sans-3": "source-sans-3";
                    "source-serif-4": "source-serif-4";
                    "space-grotesk": "space-grotesk";
                    "work-sans": "work-sans";
                }>>;
                numerals: z.ZodOptional<z.ZodEnum<{
                    tabular: "tabular";
                }>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        schemaMinor: z.ZodOptional<z.ZodNumber>;
        id: z.ZodString;
        title: z.ZodOptional<z.ZodString>;
        notes: z.ZodOptional<z.ZodString>;
        tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
        skip: z.ZodOptional<z.ZodLiteral<true>>;
        counter: z.ZodOptional<z.ZodEnum<{
            off: "off";
            on: "on";
        }>>;
        play: z.ZodOptional<z.ZodEnum<{
            hold: "hold";
            play: "play";
        }>>;
        template: z.ZodOptional<z.ZodEnum<{
            "big-number": "big-number";
            blank: "blank";
            board: "board";
            closing: "closing";
            cols: "cols";
            details: "details";
            figure: "figure";
            matrix: "matrix";
            mood: "mood";
            "one-column": "one-column";
            opener: "opener";
            pair: "pair";
            plain: "plain";
            rows: "rows";
            "section-description": "section-description";
            split: "split";
            statement: "statement";
            "subtitle-body": "subtitle-body";
            table: "table";
            tiles: "tiles";
            title: "title";
            "title-only": "title-only";
        }>>;
        background: z.ZodOptional<z.ZodObject<{
            color: z.ZodUnion<readonly [z.ZodEnum<{
                accent: "accent";
                amber: "amber";
                blue: "blue";
                edge: "edge";
                green: "green";
                hair: "hair";
                "hair-soft": "hair-soft";
                ink: "ink";
                "ink-2": "ink-2";
                paper: "paper";
                plate: "plate";
                red: "red";
                titanium: "titanium";
            }>, z.ZodTemplateLiteral<`#${string}`>]>;
        }, z.core.$strict>>;
        html: z.ZodOptional<z.ZodObject<{
            css: z.ZodOptional<z.ZodString>;
            markup: z.ZodOptional<z.ZodString>;
            layer: z.ZodOptional<z.ZodEnum<{
                over: "over";
                under: "under";
            }>>;
        }, z.core.$strict>>;
        grammar: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                closing: "closing";
                content: "content";
                mood: "mood";
                opener: "opener";
                statement: "statement";
                title: "title";
            }>;
            layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">>>;
            slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                plate: "plate";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
            boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
            fields: z.ZodOptional<z.ZodObject<{
                mark: z.ZodOptional<z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>>;
                measure: z.ZodOptional<z.ZodNumber>;
                picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>>>;
                plate: z.ZodOptional<z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                }, z.core.$strict>>;
                sectionId: z.ZodOptional<z.ZodString>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            block: z.ZodString;
            role: z.ZodEnum<{
                emphasis: "emphasis";
                enter: "enter";
                exit: "exit";
            }>;
            motion: z.ZodUnion<readonly [z.ZodObject<{
                preset: z.ZodEnum<{
                    draw: "draw";
                    fade: "fade";
                    float: "float";
                    "glyph-stagger": "glyph-stagger";
                    "line-reveal": "line-reveal";
                    "pop-in": "pop-in";
                    pulse: "pulse";
                    "push-in": "push-in";
                    "rise-in": "rise-in";
                    "slide-in": "slide-in";
                    "tracking-in": "tracking-in";
                    "type-on": "type-on";
                    wipe: "wipe";
                    "word-rise": "word-rise";
                }>;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
                amount: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                keyframes: z.ZodArray<z.ZodObject<{
                    at: z.ZodNumber;
                    style: z.ZodRecord<z.ZodString, z.ZodString>;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                path: z.ZodString;
                rotate: z.ZodOptional<z.ZodLiteral<true>>;
            }, z.core.$strict>]>;
            start: z.ZodEnum<{
                after: "after";
                click: "click";
                with: "with";
            }>;
            delayMs: z.ZodOptional<z.ZodNumber>;
            durationMs: z.ZodNumber;
            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                "ease-in-out": "ease-in-out";
                "ease-out-expo": "ease-out-expo";
                linear: "linear";
                overshoot: "overshoot";
            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
            repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
            split: z.ZodOptional<z.ZodObject<{
                by: z.ZodEnum<{
                    glyph: "glyph";
                    line: "line";
                    word: "word";
                }>;
                staggerMs: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>>;
        transition: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "blur-swipe": "blur-swipe";
                crossfade: "crossfade";
                "drift-fade": "drift-fade";
                "flip-fade": "flip-fade";
                none: "none";
                "rise-fade": "rise-fade";
                "rotate-fade": "rotate-fade";
                "scale-fade": "scale-fade";
                "slide-fade": "slide-fade";
                "spring-pop": "spring-pop";
                "zoom-through": "zoom-through";
            }>;
            durationMs: z.ZodNumber;
            from: z.ZodOptional<z.ZodEnum<{
                bottom: "bottom";
                left: "left";
                right: "right";
                top: "top";
            }>>;
        }, z.core.$strict>>;
        advance: z.ZodOptional<z.ZodObject<{
            afterMs: z.ZodNumber;
        }, z.core.$strict>>;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        kind: z.ZodLiteral<"statement">;
        big: z.ZodString;
        measure: z.ZodOptional<z.ZodNumber>;
        typography: z.ZodOptional<z.ZodObject<{
            big: z.ZodOptional<z.ZodObject<{
                size: z.ZodOptional<z.ZodNumber>;
                weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    justify: "justify";
                    left: "left";
                    right: "right";
                }>>;
                tracking: z.ZodOptional<z.ZodNumber>;
                leading: z.ZodOptional<z.ZodNumber>;
                spaceBefore: z.ZodOptional<z.ZodNumber>;
                spaceAfter: z.ZodOptional<z.ZodNumber>;
                columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                indent: z.ZodOptional<z.ZodNumber>;
                family: z.ZodOptional<z.ZodEnum<{
                    "bebas-neue": "bebas-neue";
                    "bricolage-grotesque": "bricolage-grotesque";
                    "dm-sans": "dm-sans";
                    "eb-garamond": "eb-garamond";
                    "fira-code": "fira-code";
                    fraunces: "fraunces";
                    geist: "geist";
                    "geist-mono": "geist-mono";
                    "ibm-plex-mono": "ibm-plex-mono";
                    "ibm-plex-sans": "ibm-plex-sans";
                    "instrument-sans": "instrument-sans";
                    inter: "inter";
                    "jetbrains-mono": "jetbrains-mono";
                    lato: "lato";
                    "libre-baskerville": "libre-baskerville";
                    lora: "lora";
                    manrope: "manrope";
                    merriweather: "merriweather";
                    montserrat: "montserrat";
                    newsreader: "newsreader";
                    nunito: "nunito";
                    "open-sans": "open-sans";
                    oswald: "oswald";
                    "playfair-display": "playfair-display";
                    poppins: "poppins";
                    "pt-serif": "pt-serif";
                    raleway: "raleway";
                    roboto: "roboto";
                    "roboto-mono": "roboto-mono";
                    "schibsted-grotesk": "schibsted-grotesk";
                    "source-sans-3": "source-sans-3";
                    "source-serif-4": "source-serif-4";
                    "space-grotesk": "space-grotesk";
                    "work-sans": "work-sans";
                }>>;
                numerals: z.ZodOptional<z.ZodEnum<{
                    tabular: "tabular";
                }>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
    }, z.core.$strict>], "kind">;
    revision: z.ZodNumber;
    findings: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        rule: z.ZodEnum<{
            "asset/credit-on-plate": "asset/credit-on-plate";
            "asset/license-missing": "asset/license-missing";
            "asset/stretched": "asset/stretched";
            "asset/twin-or-border": "asset/twin-or-border";
            "chart/size": "chart/size";
            "color/off-palette": "color/off-palette";
            "color/semantic-icons-only": "color/semantic-icons-only";
            "color/tokens-only": "color/tokens-only";
            "contrast/both-themes": "contrast/both-themes";
            "copy/contrast-pair": "copy/contrast-pair";
            "copy/empty-placeholder": "copy/empty-placeholder";
            "copy/full-sentence-caption": "copy/full-sentence-caption";
            "copy/heading-is-name": "copy/heading-is-name";
            "copy/heading-period": "copy/heading-period";
            "copy/metaphor-candidate": "copy/metaphor-candidate";
            "copy/no-em-dash": "copy/no-em-dash";
            "copy/no-exclamation": "copy/no-exclamation";
            "copy/no-eyebrow": "copy/no-eyebrow";
            "copy/sentence-case": "copy/sentence-case";
            "copy/token-first": "copy/token-first";
            "count/hard-coded": "count/hard-coded";
            "dia/fit-slot": "dia/fit-slot";
            "dia/half-pixel": "dia/half-pixel";
            "dia/label-clearance": "dia/label-clearance";
            "dia/stroke-grammar": "dia/stroke-grammar";
            "escape/html-block": "escape/html-block";
            "export/non-native": "export/non-native";
            "freeform/off-sheet": "freeform/off-sheet";
            "freeform/overlap": "freeform/overlap";
            "html/sanitize": "html/sanitize";
            "icon/known": "icon/known";
            "icon/placement": "icon/placement";
            "layout/columns-aligned": "layout/columns-aligned";
            "layout/empty-half": "layout/empty-half";
            "layout/freeform": "layout/freeform";
            "layout/pair-gaps": "layout/pair-gaps";
            "lines/law": "lines/law";
            "numbers/contradiction": "numbers/contradiction";
            "opener/sentence-lists-section": "opener/sentence-lists-section";
            "picture/blank-twin": "picture/blank-twin";
            "picture/mood-placement": "picture/mood-placement";
            "picture/plate-clear": "picture/plate-clear";
            "rows/key-snap": "rows/key-snap";
            "rows/two-lines": "rows/two-lines";
            "scales/marker-equals-value": "scales/marker-equals-value";
            "sheet/overflow": "sheet/overflow";
            "sheet/rail-touch": "sheet/rail-touch";
            "sheet/thumb-legible": "sheet/thumb-legible";
            "table/size": "table/size";
            "text/overflow": "text/overflow";
            "type/face": "type/face";
            "type/floor-15": "type/floor-15";
            "type/ladder": "type/ladder";
            "type/sizes-ladder": "type/sizes-ladder";
            "type/svg-label-min": "type/svg-label-min";
            "type/weight-cap": "type/weight-cap";
        }>;
        severity: z.ZodLiteral<1 | 2 | 3>;
        kind: z.ZodEnum<{
            accuracy: "accuracy";
            copy: "copy";
            defect: "defect";
            diagram: "diagram";
            polish: "polish";
        }>;
        slideId: z.ZodString;
        blockId: z.ZodOptional<z.ZodString>;
        path: z.ZodOptional<z.ZodString>;
        theme: z.ZodOptional<z.ZodEnum<{
            dark: "dark";
            light: "light";
        }>>;
        evidence: z.ZodObject<{
            text: z.ZodOptional<z.ZodString>;
            box: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>>;
            measured: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNumber>>;
            image: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
        proposal: z.ZodString;
        fix: z.ZodOptional<z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
            op: z.ZodLiteral<"slide.insert">;
            sectionId: z.ZodString;
            after: z.ZodOptional<z.ZodString>;
            slide: z.ZodDiscriminatedUnion<[z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"content">;
                layout: z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">;
                slots: z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"opener">;
                sectionId: z.ZodString;
                picture: z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>;
                plate: z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
                }, z.core.$strict>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"mood">;
                picture: z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>;
                plate: z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
                }, z.core.$strict>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"closing">;
                picture: z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>;
                plate: z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
                }, z.core.$strict>;
                mark: z.ZodOptional<z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"title">;
                mark: z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>;
                heading: z.ZodString;
                lead: z.ZodString;
                typography: z.ZodOptional<z.ZodObject<{
                    heading: z.ZodOptional<z.ZodObject<{
                        size: z.ZodOptional<z.ZodNumber>;
                        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            justify: "justify";
                            left: "left";
                            right: "right";
                        }>>;
                        tracking: z.ZodOptional<z.ZodNumber>;
                        leading: z.ZodOptional<z.ZodNumber>;
                        spaceBefore: z.ZodOptional<z.ZodNumber>;
                        spaceAfter: z.ZodOptional<z.ZodNumber>;
                        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                        indent: z.ZodOptional<z.ZodNumber>;
                        family: z.ZodOptional<z.ZodEnum<{
                            "bebas-neue": "bebas-neue";
                            "bricolage-grotesque": "bricolage-grotesque";
                            "dm-sans": "dm-sans";
                            "eb-garamond": "eb-garamond";
                            "fira-code": "fira-code";
                            fraunces: "fraunces";
                            geist: "geist";
                            "geist-mono": "geist-mono";
                            "ibm-plex-mono": "ibm-plex-mono";
                            "ibm-plex-sans": "ibm-plex-sans";
                            "instrument-sans": "instrument-sans";
                            inter: "inter";
                            "jetbrains-mono": "jetbrains-mono";
                            lato: "lato";
                            "libre-baskerville": "libre-baskerville";
                            lora: "lora";
                            manrope: "manrope";
                            merriweather: "merriweather";
                            montserrat: "montserrat";
                            newsreader: "newsreader";
                            nunito: "nunito";
                            "open-sans": "open-sans";
                            oswald: "oswald";
                            "playfair-display": "playfair-display";
                            poppins: "poppins";
                            "pt-serif": "pt-serif";
                            raleway: "raleway";
                            roboto: "roboto";
                            "roboto-mono": "roboto-mono";
                            "schibsted-grotesk": "schibsted-grotesk";
                            "source-sans-3": "source-sans-3";
                            "source-serif-4": "source-serif-4";
                            "space-grotesk": "space-grotesk";
                            "work-sans": "work-sans";
                        }>>;
                        numerals: z.ZodOptional<z.ZodEnum<{
                            tabular: "tabular";
                        }>>;
                    }, z.core.$strict>>;
                    lead: z.ZodOptional<z.ZodObject<{
                        size: z.ZodOptional<z.ZodNumber>;
                        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            justify: "justify";
                            left: "left";
                            right: "right";
                        }>>;
                        tracking: z.ZodOptional<z.ZodNumber>;
                        leading: z.ZodOptional<z.ZodNumber>;
                        spaceBefore: z.ZodOptional<z.ZodNumber>;
                        spaceAfter: z.ZodOptional<z.ZodNumber>;
                        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                        indent: z.ZodOptional<z.ZodNumber>;
                        family: z.ZodOptional<z.ZodEnum<{
                            "bebas-neue": "bebas-neue";
                            "bricolage-grotesque": "bricolage-grotesque";
                            "dm-sans": "dm-sans";
                            "eb-garamond": "eb-garamond";
                            "fira-code": "fira-code";
                            fraunces: "fraunces";
                            geist: "geist";
                            "geist-mono": "geist-mono";
                            "ibm-plex-mono": "ibm-plex-mono";
                            "ibm-plex-sans": "ibm-plex-sans";
                            "instrument-sans": "instrument-sans";
                            inter: "inter";
                            "jetbrains-mono": "jetbrains-mono";
                            lato: "lato";
                            "libre-baskerville": "libre-baskerville";
                            lora: "lora";
                            manrope: "manrope";
                            merriweather: "merriweather";
                            montserrat: "montserrat";
                            newsreader: "newsreader";
                            nunito: "nunito";
                            "open-sans": "open-sans";
                            oswald: "oswald";
                            "playfair-display": "playfair-display";
                            poppins: "poppins";
                            "pt-serif": "pt-serif";
                            raleway: "raleway";
                            roboto: "roboto";
                            "roboto-mono": "roboto-mono";
                            "schibsted-grotesk": "schibsted-grotesk";
                            "source-sans-3": "source-sans-3";
                            "source-serif-4": "source-serif-4";
                            "space-grotesk": "space-grotesk";
                            "work-sans": "work-sans";
                        }>>;
                        numerals: z.ZodOptional<z.ZodEnum<{
                            tabular: "tabular";
                        }>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"statement">;
                big: z.ZodString;
                measure: z.ZodOptional<z.ZodNumber>;
                typography: z.ZodOptional<z.ZodObject<{
                    big: z.ZodOptional<z.ZodObject<{
                        size: z.ZodOptional<z.ZodNumber>;
                        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            justify: "justify";
                            left: "left";
                            right: "right";
                        }>>;
                        tracking: z.ZodOptional<z.ZodNumber>;
                        leading: z.ZodOptional<z.ZodNumber>;
                        spaceBefore: z.ZodOptional<z.ZodNumber>;
                        spaceAfter: z.ZodOptional<z.ZodNumber>;
                        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                        indent: z.ZodOptional<z.ZodNumber>;
                        family: z.ZodOptional<z.ZodEnum<{
                            "bebas-neue": "bebas-neue";
                            "bricolage-grotesque": "bricolage-grotesque";
                            "dm-sans": "dm-sans";
                            "eb-garamond": "eb-garamond";
                            "fira-code": "fira-code";
                            fraunces: "fraunces";
                            geist: "geist";
                            "geist-mono": "geist-mono";
                            "ibm-plex-mono": "ibm-plex-mono";
                            "ibm-plex-sans": "ibm-plex-sans";
                            "instrument-sans": "instrument-sans";
                            inter: "inter";
                            "jetbrains-mono": "jetbrains-mono";
                            lato: "lato";
                            "libre-baskerville": "libre-baskerville";
                            lora: "lora";
                            manrope: "manrope";
                            merriweather: "merriweather";
                            montserrat: "montserrat";
                            newsreader: "newsreader";
                            nunito: "nunito";
                            "open-sans": "open-sans";
                            oswald: "oswald";
                            "playfair-display": "playfair-display";
                            poppins: "poppins";
                            "pt-serif": "pt-serif";
                            raleway: "raleway";
                            roboto: "roboto";
                            "roboto-mono": "roboto-mono";
                            "schibsted-grotesk": "schibsted-grotesk";
                            "source-sans-3": "source-sans-3";
                            "source-serif-4": "source-serif-4";
                            "space-grotesk": "space-grotesk";
                            "work-sans": "work-sans";
                        }>>;
                        numerals: z.ZodOptional<z.ZodEnum<{
                            tabular: "tabular";
                        }>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
            }, z.core.$strict>], "kind">;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"slide.remove">;
            slideId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"slide.move">;
            slideId: z.ZodString;
            sectionId: z.ZodString;
            after: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"slide.set">;
            slideId: z.ZodString;
            path: z.ZodString;
            value: z.ZodOptional<z.ZodUnknown>;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"slide.replace">;
            slideId: z.ZodString;
            slide: z.ZodDiscriminatedUnion<[z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"content">;
                layout: z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">;
                slots: z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"opener">;
                sectionId: z.ZodString;
                picture: z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>;
                plate: z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
                }, z.core.$strict>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"mood">;
                picture: z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>;
                plate: z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
                }, z.core.$strict>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"closing">;
                picture: z.ZodObject<{
                    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                    fit: z.ZodLiteral<"cover">;
                    position: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        center: "center";
                        top: "top";
                    }>>;
                }, z.core.$strict>;
                plate: z.ZodObject<{
                    side: z.ZodEnum<{
                        "lower-left": "lower-left";
                        "lower-right": "lower-right";
                        "upper-left": "upper-left";
                    }>;
                    maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
                }, z.core.$strict>;
                mark: z.ZodOptional<z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"title">;
                mark: z.ZodObject<{
                    w: z.ZodNumber;
                    h: z.ZodNumber;
                }, z.core.$strict>;
                heading: z.ZodString;
                lead: z.ZodString;
                typography: z.ZodOptional<z.ZodObject<{
                    heading: z.ZodOptional<z.ZodObject<{
                        size: z.ZodOptional<z.ZodNumber>;
                        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            justify: "justify";
                            left: "left";
                            right: "right";
                        }>>;
                        tracking: z.ZodOptional<z.ZodNumber>;
                        leading: z.ZodOptional<z.ZodNumber>;
                        spaceBefore: z.ZodOptional<z.ZodNumber>;
                        spaceAfter: z.ZodOptional<z.ZodNumber>;
                        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                        indent: z.ZodOptional<z.ZodNumber>;
                        family: z.ZodOptional<z.ZodEnum<{
                            "bebas-neue": "bebas-neue";
                            "bricolage-grotesque": "bricolage-grotesque";
                            "dm-sans": "dm-sans";
                            "eb-garamond": "eb-garamond";
                            "fira-code": "fira-code";
                            fraunces: "fraunces";
                            geist: "geist";
                            "geist-mono": "geist-mono";
                            "ibm-plex-mono": "ibm-plex-mono";
                            "ibm-plex-sans": "ibm-plex-sans";
                            "instrument-sans": "instrument-sans";
                            inter: "inter";
                            "jetbrains-mono": "jetbrains-mono";
                            lato: "lato";
                            "libre-baskerville": "libre-baskerville";
                            lora: "lora";
                            manrope: "manrope";
                            merriweather: "merriweather";
                            montserrat: "montserrat";
                            newsreader: "newsreader";
                            nunito: "nunito";
                            "open-sans": "open-sans";
                            oswald: "oswald";
                            "playfair-display": "playfair-display";
                            poppins: "poppins";
                            "pt-serif": "pt-serif";
                            raleway: "raleway";
                            roboto: "roboto";
                            "roboto-mono": "roboto-mono";
                            "schibsted-grotesk": "schibsted-grotesk";
                            "source-sans-3": "source-sans-3";
                            "source-serif-4": "source-serif-4";
                            "space-grotesk": "space-grotesk";
                            "work-sans": "work-sans";
                        }>>;
                        numerals: z.ZodOptional<z.ZodEnum<{
                            tabular: "tabular";
                        }>>;
                    }, z.core.$strict>>;
                    lead: z.ZodOptional<z.ZodObject<{
                        size: z.ZodOptional<z.ZodNumber>;
                        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            justify: "justify";
                            left: "left";
                            right: "right";
                        }>>;
                        tracking: z.ZodOptional<z.ZodNumber>;
                        leading: z.ZodOptional<z.ZodNumber>;
                        spaceBefore: z.ZodOptional<z.ZodNumber>;
                        spaceAfter: z.ZodOptional<z.ZodNumber>;
                        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                        indent: z.ZodOptional<z.ZodNumber>;
                        family: z.ZodOptional<z.ZodEnum<{
                            "bebas-neue": "bebas-neue";
                            "bricolage-grotesque": "bricolage-grotesque";
                            "dm-sans": "dm-sans";
                            "eb-garamond": "eb-garamond";
                            "fira-code": "fira-code";
                            fraunces: "fraunces";
                            geist: "geist";
                            "geist-mono": "geist-mono";
                            "ibm-plex-mono": "ibm-plex-mono";
                            "ibm-plex-sans": "ibm-plex-sans";
                            "instrument-sans": "instrument-sans";
                            inter: "inter";
                            "jetbrains-mono": "jetbrains-mono";
                            lato: "lato";
                            "libre-baskerville": "libre-baskerville";
                            lora: "lora";
                            manrope: "manrope";
                            merriweather: "merriweather";
                            montserrat: "montserrat";
                            newsreader: "newsreader";
                            nunito: "nunito";
                            "open-sans": "open-sans";
                            oswald: "oswald";
                            "playfair-display": "playfair-display";
                            poppins: "poppins";
                            "pt-serif": "pt-serif";
                            raleway: "raleway";
                            roboto: "roboto";
                            "roboto-mono": "roboto-mono";
                            "schibsted-grotesk": "schibsted-grotesk";
                            "source-sans-3": "source-sans-3";
                            "source-serif-4": "source-serif-4";
                            "space-grotesk": "space-grotesk";
                            "work-sans": "work-sans";
                        }>>;
                        numerals: z.ZodOptional<z.ZodEnum<{
                            tabular: "tabular";
                        }>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                schemaVersion: z.ZodLiteral<1>;
                schemaMinor: z.ZodOptional<z.ZodNumber>;
                id: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                notes: z.ZodOptional<z.ZodString>;
                tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
                skip: z.ZodOptional<z.ZodLiteral<true>>;
                counter: z.ZodOptional<z.ZodEnum<{
                    off: "off";
                    on: "on";
                }>>;
                play: z.ZodOptional<z.ZodEnum<{
                    hold: "hold";
                    play: "play";
                }>>;
                template: z.ZodOptional<z.ZodEnum<{
                    "big-number": "big-number";
                    blank: "blank";
                    board: "board";
                    closing: "closing";
                    cols: "cols";
                    details: "details";
                    figure: "figure";
                    matrix: "matrix";
                    mood: "mood";
                    "one-column": "one-column";
                    opener: "opener";
                    pair: "pair";
                    plain: "plain";
                    rows: "rows";
                    "section-description": "section-description";
                    split: "split";
                    statement: "statement";
                    "subtitle-body": "subtitle-body";
                    table: "table";
                    tiles: "tiles";
                    title: "title";
                    "title-only": "title-only";
                }>>;
                background: z.ZodOptional<z.ZodObject<{
                    color: z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>;
                }, z.core.$strict>>;
                html: z.ZodOptional<z.ZodObject<{
                    css: z.ZodOptional<z.ZodString>;
                    markup: z.ZodOptional<z.ZodString>;
                    layer: z.ZodOptional<z.ZodEnum<{
                        over: "over";
                        under: "under";
                    }>>;
                }, z.core.$strict>>;
                grammar: z.ZodOptional<z.ZodObject<{
                    kind: z.ZodEnum<{
                        closing: "closing";
                        content: "content";
                        mood: "mood";
                        opener: "opener";
                        statement: "statement";
                        title: "title";
                    }>;
                    layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                        type: z.ZodLiteral<"cols">;
                        ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                            left: z.ZodNumber;
                        }, z.core.$strict>, z.ZodObject<{
                            right: z.ZodNumber;
                        }, z.core.$strict>]>;
                        gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            start: "start";
                        }>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"split">;
                        gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                        head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                            cols: z.ZodLiteral<"4/8" | "5/7">;
                            align: z.ZodOptional<z.ZodEnum<{
                                baseline: "baseline";
                                start: "start";
                            }>>;
                        }, z.core.$strict>]>>;
                        body: z.ZodOptional<z.ZodObject<{
                            align: z.ZodEnum<{
                                center: "center";
                                end: "end";
                                start: "start";
                            }>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"center">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"left-mid">;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"stack">;
                        gap: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        type: z.ZodLiteral<"freeform">;
                    }, z.core.$strict>], "type">>>;
                    slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                        body: "body";
                        head: "head";
                        headLeft: "headLeft";
                        headRight: "headRight";
                        left: "left";
                        main: "main";
                        plate: "plate";
                        right: "right";
                    }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                    boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                    fields: z.ZodOptional<z.ZodObject<{
                        mark: z.ZodOptional<z.ZodObject<{
                            w: z.ZodNumber;
                            h: z.ZodNumber;
                        }, z.core.$strict>>;
                        measure: z.ZodOptional<z.ZodNumber>;
                        picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                            fit: z.ZodLiteral<"cover">;
                            position: z.ZodOptional<z.ZodEnum<{
                                bottom: "bottom";
                                center: "center";
                                top: "top";
                            }>>;
                        }, z.core.$strict>>>;
                        plate: z.ZodOptional<z.ZodObject<{
                            side: z.ZodEnum<{
                                "lower-left": "lower-left";
                                "lower-right": "lower-right";
                                "upper-left": "upper-left";
                            }>;
                            maxWidth: z.ZodLiteral<560 | 720 | 740>;
                        }, z.core.$strict>>;
                        sectionId: z.ZodOptional<z.ZodString>;
                        template: z.ZodOptional<z.ZodEnum<{
                            "big-number": "big-number";
                            blank: "blank";
                            board: "board";
                            closing: "closing";
                            cols: "cols";
                            details: "details";
                            figure: "figure";
                            matrix: "matrix";
                            mood: "mood";
                            "one-column": "one-column";
                            opener: "opener";
                            pair: "pair";
                            plain: "plain";
                            rows: "rows";
                            "section-description": "section-description";
                            split: "split";
                            statement: "statement";
                            "subtitle-body": "subtitle-body";
                            table: "table";
                            tiles: "tiles";
                            title: "title";
                            "title-only": "title-only";
                        }>>;
                        autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    block: z.ZodString;
                    role: z.ZodEnum<{
                        emphasis: "emphasis";
                        enter: "enter";
                        exit: "exit";
                    }>;
                    motion: z.ZodUnion<readonly [z.ZodObject<{
                        preset: z.ZodEnum<{
                            draw: "draw";
                            fade: "fade";
                            float: "float";
                            "glyph-stagger": "glyph-stagger";
                            "line-reveal": "line-reveal";
                            "pop-in": "pop-in";
                            pulse: "pulse";
                            "push-in": "push-in";
                            "rise-in": "rise-in";
                            "slide-in": "slide-in";
                            "tracking-in": "tracking-in";
                            "type-on": "type-on";
                            wipe: "wipe";
                            "word-rise": "word-rise";
                        }>;
                        from: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            left: "left";
                            right: "right";
                            top: "top";
                        }>>;
                        amount: z.ZodOptional<z.ZodNumber>;
                    }, z.core.$strict>, z.ZodObject<{
                        keyframes: z.ZodArray<z.ZodObject<{
                            at: z.ZodNumber;
                            style: z.ZodRecord<z.ZodString, z.ZodString>;
                            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                                "ease-in-out": "ease-in-out";
                                "ease-out-expo": "ease-out-expo";
                                linear: "linear";
                                overshoot: "overshoot";
                            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                        }, z.core.$strict>>;
                    }, z.core.$strict>, z.ZodObject<{
                        path: z.ZodString;
                        rotate: z.ZodOptional<z.ZodLiteral<true>>;
                    }, z.core.$strict>]>;
                    start: z.ZodEnum<{
                        after: "after";
                        click: "click";
                        with: "with";
                    }>;
                    delayMs: z.ZodOptional<z.ZodNumber>;
                    durationMs: z.ZodNumber;
                    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        "ease-in-out": "ease-in-out";
                        "ease-out-expo": "ease-out-expo";
                        linear: "linear";
                        overshoot: "overshoot";
                    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                    split: z.ZodOptional<z.ZodObject<{
                        by: z.ZodEnum<{
                            glyph: "glyph";
                            line: "line";
                            word: "word";
                        }>;
                        staggerMs: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>>;
                transition: z.ZodOptional<z.ZodObject<{
                    name: z.ZodEnum<{
                        "blur-swipe": "blur-swipe";
                        crossfade: "crossfade";
                        "drift-fade": "drift-fade";
                        "flip-fade": "flip-fade";
                        none: "none";
                        "rise-fade": "rise-fade";
                        "rotate-fade": "rotate-fade";
                        "scale-fade": "scale-fade";
                        "slide-fade": "slide-fade";
                        "spring-pop": "spring-pop";
                        "zoom-through": "zoom-through";
                    }>;
                    durationMs: z.ZodNumber;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                }, z.core.$strict>>;
                advance: z.ZodOptional<z.ZodObject<{
                    afterMs: z.ZodNumber;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
                kind: z.ZodLiteral<"statement">;
                big: z.ZodString;
                measure: z.ZodOptional<z.ZodNumber>;
                typography: z.ZodOptional<z.ZodObject<{
                    big: z.ZodOptional<z.ZodObject<{
                        size: z.ZodOptional<z.ZodNumber>;
                        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                        align: z.ZodOptional<z.ZodEnum<{
                            center: "center";
                            justify: "justify";
                            left: "left";
                            right: "right";
                        }>>;
                        tracking: z.ZodOptional<z.ZodNumber>;
                        leading: z.ZodOptional<z.ZodNumber>;
                        spaceBefore: z.ZodOptional<z.ZodNumber>;
                        spaceAfter: z.ZodOptional<z.ZodNumber>;
                        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                        indent: z.ZodOptional<z.ZodNumber>;
                        family: z.ZodOptional<z.ZodEnum<{
                            "bebas-neue": "bebas-neue";
                            "bricolage-grotesque": "bricolage-grotesque";
                            "dm-sans": "dm-sans";
                            "eb-garamond": "eb-garamond";
                            "fira-code": "fira-code";
                            fraunces: "fraunces";
                            geist: "geist";
                            "geist-mono": "geist-mono";
                            "ibm-plex-mono": "ibm-plex-mono";
                            "ibm-plex-sans": "ibm-plex-sans";
                            "instrument-sans": "instrument-sans";
                            inter: "inter";
                            "jetbrains-mono": "jetbrains-mono";
                            lato: "lato";
                            "libre-baskerville": "libre-baskerville";
                            lora: "lora";
                            manrope: "manrope";
                            merriweather: "merriweather";
                            montserrat: "montserrat";
                            newsreader: "newsreader";
                            nunito: "nunito";
                            "open-sans": "open-sans";
                            oswald: "oswald";
                            "playfair-display": "playfair-display";
                            poppins: "poppins";
                            "pt-serif": "pt-serif";
                            raleway: "raleway";
                            roboto: "roboto";
                            "roboto-mono": "roboto-mono";
                            "schibsted-grotesk": "schibsted-grotesk";
                            "source-sans-3": "source-sans-3";
                            "source-serif-4": "source-serif-4";
                            "space-grotesk": "space-grotesk";
                            "work-sans": "work-sans";
                        }>>;
                        numerals: z.ZodOptional<z.ZodEnum<{
                            tabular: "tabular";
                        }>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
            }, z.core.$strict>], "kind">;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"block.insert">;
            slideId: z.ZodString;
            slot: z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                plate: "plate";
                right: "right";
            }>;
            after: z.ZodOptional<z.ZodString>;
            block: z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"block.remove">;
            slideId: z.ZodString;
            blockId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"block.move">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            slot: z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                plate: "plate";
                right: "right";
            }>;
            after: z.ZodOptional<z.ZodString>;
            z: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"block.set">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            path: z.ZodString;
            value: z.ZodOptional<z.ZodUnknown>;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"text.replace">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            path: z.ZodString;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            text: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"text.splice">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            path: z.ZodString;
            at: z.ZodNumber;
            remove: z.ZodNumber;
            insert: z.ZodString;
            flags: z.ZodOptional<z.ZodObject<{
                i: z.ZodOptional<z.ZodLiteral<true>>;
                u: z.ZodOptional<z.ZodLiteral<true>>;
                s: z.ZodOptional<z.ZodLiteral<true>>;
                sup: z.ZodOptional<z.ZodLiteral<true>>;
                sub: z.ZodOptional<z.ZodLiteral<true>>;
                color: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>>;
                hl: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>>;
                size: z.ZodOptional<z.ZodNumber>;
                b: z.ZodOptional<z.ZodLiteral<true>>;
                link: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"text.mark">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            path: z.ZodString;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            edit: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"marks">;
                set: z.ZodOptional<z.ZodObject<{
                    i: z.ZodOptional<z.ZodLiteral<true>>;
                    u: z.ZodOptional<z.ZodLiteral<true>>;
                    s: z.ZodOptional<z.ZodLiteral<true>>;
                    sup: z.ZodOptional<z.ZodLiteral<true>>;
                    sub: z.ZodOptional<z.ZodLiteral<true>>;
                    color: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>>;
                    hl: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                        accent: "accent";
                        amber: "amber";
                        blue: "blue";
                        edge: "edge";
                        green: "green";
                        hair: "hair";
                        "hair-soft": "hair-soft";
                        ink: "ink";
                        "ink-2": "ink-2";
                        paper: "paper";
                        plate: "plate";
                        red: "red";
                        titanium: "titanium";
                    }>, z.ZodTemplateLiteral<`#${string}`>]>>;
                    size: z.ZodOptional<z.ZodNumber>;
                    b: z.ZodOptional<z.ZodLiteral<true>>;
                    link: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>>;
                clear: z.ZodOptional<z.ZodArray<z.ZodEnum<{
                    b: "b";
                    color: "color";
                    hl: "hl";
                    i: "i";
                    link: "link";
                    s: "s";
                    size: "size";
                    sub: "sub";
                    sup: "sup";
                    u: "u";
                }>>>;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"case">;
                mode: z.ZodEnum<{
                    lower: "lower";
                    title: "title";
                    upper: "upper";
                }>;
            }, z.core.$strict>], "kind">;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"section.set">;
            sections: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                name: z.ZodString;
                slideIds: z.ZodArray<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"asset.set">;
            asset: z.ZodObject<{
                id: z.ZodString;
                role: z.ZodEnum<{
                    capture: "capture";
                    detail: "detail";
                    frame: "frame";
                    icon: "icon";
                    logo: "logo";
                    mood: "mood";
                    opener: "opener";
                    other: "other";
                    render: "render";
                    thumb: "thumb";
                }>;
                alt: z.ZodString;
                kind: z.ZodOptional<z.ZodLiteral<"svg">>;
                vector: z.ZodOptional<z.ZodUnion<readonly [z.ZodObject<{
                    light: z.ZodString;
                    dark: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    neutral: z.ZodString;
                }, z.core.$strict>]>>;
                twins: z.ZodUnion<readonly [z.ZodObject<{
                    light: z.ZodString;
                    dark: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    neutral: z.ZodString;
                }, z.core.$strict>]>;
                size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                scale: z.ZodLiteral<1 | 2 | 3>;
                source: z.ZodDiscriminatedUnion<[z.ZodObject<{
                    kind: z.ZodLiteral<"material">;
                    materialId: z.ZodString;
                    uniforms: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>>;
                    size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                    timeMs: z.ZodNumber;
                    backend: z.ZodEnum<{
                        "angle-metal": "angle-metal";
                        client: "client";
                        swiftshader: "swiftshader";
                    }>;
                    renderer: z.ZodString;
                    recipeKey: z.ZodString;
                    frameKey: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"capture">;
                    url: z.ZodString;
                    viewport: z.ZodTuple<[z.ZodLiteral<1440>, z.ZodLiteral<900>], null>;
                    scale: z.ZodLiteral<2>;
                    theme: z.ZodEnum<{
                        both: "both";
                        dark: "dark";
                        light: "light";
                    }>;
                    region: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>>;
                    recipe: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"photo">;
                    origin: z.ZodString;
                    title: z.ZodOptional<z.ZodString>;
                    artist: z.ZodOptional<z.ZodString>;
                    license: z.ZodString;
                    shareAlike: z.ZodBoolean;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"file">;
                    sanitized: z.ZodOptional<z.ZodObject<{
                        removed: z.ZodArray<z.ZodString>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"logo">;
                    provider: z.ZodLiteral<"thesvg">;
                    slug: z.ZodString;
                    variant: z.ZodString;
                    title: z.ZodString;
                    license: z.ZodString;
                    url: z.ZodOptional<z.ZodString>;
                    guidelines: z.ZodOptional<z.ZodString>;
                    fetchedAt: z.ZodString;
                    digest: z.ZodString;
                    sanitized: z.ZodOptional<z.ZodObject<{
                        removed: z.ZodArray<z.ZodString>;
                    }, z.core.$strict>>;
                    tint: z.ZodOptional<z.ZodObject<{
                        light: z.ZodOptional<z.ZodString>;
                        dark: z.ZodOptional<z.ZodString>;
                    }, z.core.$strict>>;
                }, z.core.$strict>], "kind">;
                treatment: z.ZodOptional<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    kind: z.ZodLiteral<"two-tone">;
                    crop: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
                    channel: z.ZodOptional<z.ZodEnum<{
                        b: "b";
                        g: "g";
                        gray: "gray";
                        r: "r";
                    }>>;
                    invert: z.ZodOptional<z.ZodBoolean>;
                    blur: z.ZodOptional<z.ZodNumber>;
                    autocontrast: z.ZodLiteral<0.5>;
                    black: z.ZodOptional<z.ZodNumber>;
                    white: z.ZodOptional<z.ZodNumber>;
                    gamma: z.ZodOptional<z.ZodNumber>;
                    minFilter: z.ZodOptional<z.ZodNumber>;
                    unsharp: z.ZodOptional<z.ZodObject<{
                        rows: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                        amount: z.ZodNumber;
                    }, z.core.$strict>>;
                    polarity: z.ZodEnum<{
                        "dark-ground": "dark-ground";
                        "light-ground": "light-ground";
                    }>;
                    cell: z.ZodLiteral<2>;
                    bayer: z.ZodLiteral<8>;
                    resampler: z.ZodLiteral<"lanczos3">;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"continuous">;
                    quality: z.ZodLiteral<88 | 92 | 95>;
                }, z.core.$strict>], "kind">>;
                sourceFile: z.ZodOptional<z.ZodString>;
                credit: z.ZodOptional<z.ZodString>;
                inline: z.ZodEnum<{
                    native: "native";
                    "pass-through": "pass-through";
                    "resample-1280": "resample-1280";
                    "two-color": "two-color";
                }>;
                metrics: z.ZodOptional<z.ZodObject<{
                    litFraction: z.ZodNumber;
                    plateClear: z.ZodOptional<z.ZodObject<{
                        plate: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
                        nearestLitPx: z.ZodNumber;
                        litUnder: z.ZodNumber;
                        litInBand: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                variants: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
                    key: z.ZodString;
                    twins: z.ZodUnion<readonly [z.ZodObject<{
                        light: z.ZodString;
                        dark: z.ZodString;
                    }, z.core.$strict>, z.ZodObject<{
                        neutral: z.ZodString;
                    }, z.core.$strict>]>;
                    size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                    scale: z.ZodLiteral<1 | 2>;
                    metrics: z.ZodOptional<z.ZodObject<{
                        litFraction: z.ZodNumber;
                        plateClear: z.ZodOptional<z.ZodObject<{
                            plate: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
                            nearestLitPx: z.ZodNumber;
                            litUnder: z.ZodNumber;
                            litInBand: z.ZodNumber;
                        }, z.core.$strict>>;
                    }, z.core.$strict>>;
                    producedAt: z.ZodString;
                }, z.core.$strict>>>;
                thumb: z.ZodOptional<z.ZodObject<{
                    file: z.ZodString;
                    size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                }, z.core.$strict>>;
                ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            }, z.core.$strict>;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"asset.remove">;
            assetId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"deck.set">;
            path: z.ZodString;
            value: z.ZodOptional<z.ZodUnknown>;
        }, z.core.$strict>, z.ZodObject<{
            op: z.ZodLiteral<"version.restore">;
            n: z.ZodNumber;
        }, z.core.$strict>], "op">>>;
        source: z.ZodUnion<readonly [z.ZodLiteral<"lint">, z.ZodLiteral<"skeptic">, z.ZodTemplateLiteral<`judge:${string}`>]>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const viewStateSchema: z.ZodObject<{
    slideId: z.ZodString;
    n: z.ZodNumber;
    mode: z.ZodEnum<{
        book: "book";
        grid: "grid";
        slide: "slide";
    }>;
    theme: z.ZodEnum<{
        dark: "dark";
        light: "light";
    }>;
    present: z.ZodBoolean;
    edit: z.ZodOptional<z.ZodBoolean>;
    zoom: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"fit">]>>;
    scroll: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>;
/** The diagram templates of gslides-parity SPEC-2 2.8.3 (diagrams.ts DIAGRAM_TEMPLATES, B5). */
export declare const DIAGRAM_KINDS: readonly ['grid', 'hierarchy', 'timeline', 'process', 'relationship', 'cycle'];
export type DiagramKind = (typeof DIAGRAM_KINDS)[number];
export declare const DIAGRAM_STYLES: readonly ['outline', 'plate', 'ink'];
export type DiagramStyle = (typeof DIAGRAM_STYLES)[number];
/** One deck of the deck list (gslides-parity SPEC 7.5 deck.list): the manifest facts, newest first. */
export declare const deckHeadSchema: z.ZodObject<{
    id: z.ZodString;
    title: z.ZodString;
    slides: z.ZodNumber;
    sections: z.ZodNumber;
    revision: z.ZodNumber;
    updatedAt: z.ZodString;
    createdAt: z.ZodString;
    trashedAt: z.ZodOptional<z.ZodString>;
    owner: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    role: z.ZodOptional<z.ZodEnum<{
        commenter: "commenter";
        editor: "editor";
        owner: "owner";
        viewer: "viewer";
    }>>;
}, z.core.$strict>;
/**
 * The two-tone parameters a capture or an intake takes before the pipeline fills the fixed
 * fields (kind, autocontrast 0.5, cell 2, bayer 8, lanczos3) and the crop default of the whole
 * source; every field is optional so `--black 24` alone is a complete request (SPEC 5.4).
 */
export declare const twoToneParamsSchema: z.ZodObject<{
    crop: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>>;
    channel: z.ZodOptional<z.ZodEnum<{
        b: "b";
        g: "g";
        gray: "gray";
        r: "r";
    }>>;
    invert: z.ZodOptional<z.ZodBoolean>;
    blur: z.ZodOptional<z.ZodNumber>;
    black: z.ZodOptional<z.ZodNumber>;
    white: z.ZodOptional<z.ZodNumber>;
    gamma: z.ZodOptional<z.ZodNumber>;
    minFilter: z.ZodOptional<z.ZodNumber>;
    polarity: z.ZodOptional<z.ZodEnum<{
        "dark-ground": "dark-ground";
        "light-ground": "light-ground";
    }>>;
}, z.core.$strict>;
/** One asset's dither report: the twins, the metrics and the verification counts. */
export declare const ditherResultSchema: z.ZodObject<{
    assetId: z.ZodString;
    twins: z.ZodUnion<readonly [z.ZodObject<{
        light: z.ZodString;
        dark: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        neutral: z.ZodString;
    }, z.core.$strict>]>;
    metrics: z.ZodOptional<z.ZodObject<{
        litFraction: z.ZodNumber;
        plateClear: z.ZodOptional<z.ZodObject<{
            plate: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
            nearestLitPx: z.ZodNumber;
            litUnder: z.ZodNumber;
            litInBand: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    mismatchedCells: z.ZodOptional<z.ZodNumber>;
    twinInverseMismatch: z.ZodOptional<z.ZodNumber>;
    missingParameter: z.ZodOptional<z.ZodBoolean>;
    missingSource: z.ZodOptional<z.ZodBoolean>;
    missingTwins: z.ZodOptional<z.ZodBoolean>;
    written: z.ZodArray<z.ZodString>;
}, z.core.$strict>;
/**
 * The two built in templates: the GT brand template record under decks/templates/gt-brand (the
 * deck's manifest and slides with a template.json naming it) and the blank deck. Since the
 * product round (docs/archive/rounds/PRODUCT.md 4.3) deck.create `from` takes any id of the template index
 * (`decks/templates/templates.json`, read by `template.list`); these two are the ids a decks folder
 * without an index still answers, and `blank` is the deployment default when `default.json` is
 * absent.
 */
export declare const DECK_TEMPLATES: readonly ['gt-brand', 'blank'];
export type DeckTemplateId = (typeof DECK_TEMPLATES)[number];
/**
 * The gallery categories a template record may carry (gslides-parity SPEC-5 4.1, Google's three
 * headings; the round after's Templates pane groups by them). The gallery page of the product
 * round groups by `organisation` instead: the templates saved on this deployment first, then
 * Turboslide's (docs/archive/rounds/PRODUCT.md 4.3).
 */
export declare const TEMPLATE_CATEGORIES: readonly ['personal', 'work', 'education'];
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];
/** One row of `decks/templates/templates.json`, what `template.list` answers (docs/archive/rounds/PRODUCT.md 4.3). */
export type TemplateIndexEntry = {
    /** the template id, the folder under decks/templates and the `deck.create --from` value */
    id: string;
    name: string;
    category: TemplateCategory;
    /** the one sentence the gallery card shows */
    description?: string;
    /** the slide the card renders as the cover; the first slide when absent */
    cover?: string;
    useCases?: string[];
    slides: number;
    theme: (typeof THEMES)[number];
    /** the appearance a deck created from the template opens in; the theme's default when absent */
    appearance?: (typeof APPEARANCES)[number];
    /** set on a template saved on this deployment (Your organisation); absent on Turboslide's */
    organisation?: true;
    /** the brand kit record the template carries (docs/archive/rounds/PRODUCT.md 4.1 `Deck.brand`, B5a's `BrandKit`), as saved */
    brand?: BrandKit;
};
export declare const templateIndexEntrySchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    category: z.ZodEnum<{
        education: "education";
        personal: "personal";
        work: "work";
    }>;
    description: z.ZodOptional<z.ZodString>;
    cover: z.ZodOptional<z.ZodString>;
    useCases: z.ZodOptional<z.ZodArray<z.ZodString>>;
    slides: z.ZodNumber;
    theme: z.ZodEnum<{
        coral: "coral";
        "general-translation": "general-translation";
        "gt-ink-paper": "gt-ink-paper";
        mint: "mint";
        night: "night";
        sand: "sand";
        signal: "signal";
        simple: "simple";
        slate: "slate";
        swiss: "swiss";
    }>;
    appearance: z.ZodOptional<z.ZodEnum<{
        dark: "dark";
        light: "light";
    }>>;
    organisation: z.ZodOptional<z.ZodLiteral<true>>;
    brand: z.ZodOptional<z.ZodObject<{
        name: z.ZodOptional<z.ZodString>;
        appearance: z.ZodOptional<z.ZodEnum<{
            dark: "dark";
            light: "light";
        }>>;
        colors: z.ZodOptional<z.ZodObject<{
            light: z.ZodOptional<z.ZodObject<{
                text: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                background: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                caption: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                hint: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                primary: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                accent: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
            }, z.core.$strict>>;
            dark: z.ZodOptional<z.ZodObject<{
                text: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                background: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                caption: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                hint: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                primary: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                accent: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        fonts: z.ZodOptional<z.ZodObject<{
            display: z.ZodOptional<z.ZodEnum<{
                "bebas-neue": "bebas-neue";
                "bricolage-grotesque": "bricolage-grotesque";
                "dm-sans": "dm-sans";
                "eb-garamond": "eb-garamond";
                "fira-code": "fira-code";
                fraunces: "fraunces";
                geist: "geist";
                "geist-mono": "geist-mono";
                "ibm-plex-mono": "ibm-plex-mono";
                "ibm-plex-sans": "ibm-plex-sans";
                "instrument-sans": "instrument-sans";
                inter: "inter";
                "jetbrains-mono": "jetbrains-mono";
                lato: "lato";
                "libre-baskerville": "libre-baskerville";
                lora: "lora";
                manrope: "manrope";
                merriweather: "merriweather";
                montserrat: "montserrat";
                newsreader: "newsreader";
                nunito: "nunito";
                "open-sans": "open-sans";
                oswald: "oswald";
                "playfair-display": "playfair-display";
                poppins: "poppins";
                "pt-serif": "pt-serif";
                raleway: "raleway";
                roboto: "roboto";
                "roboto-mono": "roboto-mono";
                "schibsted-grotesk": "schibsted-grotesk";
                "source-sans-3": "source-sans-3";
                "source-serif-4": "source-serif-4";
                "space-grotesk": "space-grotesk";
                "work-sans": "work-sans";
            }>>;
            text: z.ZodOptional<z.ZodEnum<{
                "bebas-neue": "bebas-neue";
                "bricolage-grotesque": "bricolage-grotesque";
                "dm-sans": "dm-sans";
                "eb-garamond": "eb-garamond";
                "fira-code": "fira-code";
                fraunces: "fraunces";
                geist: "geist";
                "geist-mono": "geist-mono";
                "ibm-plex-mono": "ibm-plex-mono";
                "ibm-plex-sans": "ibm-plex-sans";
                "instrument-sans": "instrument-sans";
                inter: "inter";
                "jetbrains-mono": "jetbrains-mono";
                lato: "lato";
                "libre-baskerville": "libre-baskerville";
                lora: "lora";
                manrope: "manrope";
                merriweather: "merriweather";
                montserrat: "montserrat";
                newsreader: "newsreader";
                nunito: "nunito";
                "open-sans": "open-sans";
                oswald: "oswald";
                "playfair-display": "playfair-display";
                poppins: "poppins";
                "pt-serif": "pt-serif";
                raleway: "raleway";
                roboto: "roboto";
                "roboto-mono": "roboto-mono";
                "schibsted-grotesk": "schibsted-grotesk";
                "source-sans-3": "source-sans-3";
                "source-serif-4": "source-serif-4";
                "space-grotesk": "space-grotesk";
                "work-sans": "work-sans";
            }>>;
        }, z.core.$strict>>;
        mark: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                default: "default";
                none: "none";
                picture: "picture";
            }>;
            assetId: z.ZodOptional<z.ZodString>;
            box: z.ZodOptional<z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        footer: z.ZodOptional<z.ZodObject<{
            logo: z.ZodOptional<z.ZodEnum<{
                default: "default";
                none: "none";
                picture: "picture";
            }>>;
            assetId: z.ZodOptional<z.ZodString>;
            text: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        counter: z.ZodOptional<z.ZodObject<{
            show: z.ZodOptional<z.ZodBoolean>;
            format: z.ZodOptional<z.ZodEnum<{
                "Slide n": "Slide n";
                n: "n";
                "n / N": "n / N";
            }>>;
            skipTitle: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>>;
        frame: z.ZodOptional<z.ZodObject<{
            rails: z.ZodOptional<z.ZodBoolean>;
            rules: z.ZodOptional<z.ZodBoolean>;
            crosses: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>>;
        positions: z.ZodOptional<z.ZodObject<{
            mark: z.ZodOptional<z.ZodEnum<{
                "bottom-left": "bottom-left";
                "bottom-right": "bottom-right";
                hidden: "hidden";
                "top-left": "top-left";
                "top-right": "top-right";
            }>>;
            footerLogo: z.ZodOptional<z.ZodEnum<{
                "bottom-left": "bottom-left";
                "bottom-right": "bottom-right";
                hidden: "hidden";
                "top-left": "top-left";
                "top-right": "top-right";
            }>>;
        }, z.core.$strict>>;
        lexicon: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const bundlePackResultSchema: z.ZodObject<{
    deckId: z.ZodString;
    title: z.ZodString;
    revision: z.ZodNumber;
    out: z.ZodString;
    bytes: z.ZodNumber;
    sha256: z.ZodString;
    counts: z.ZodObject<{
        documents: z.ZodNumber;
        assets: z.ZodNumber;
        versions: z.ZodNumber;
    }, z.core.$strict>;
}, z.core.$strict>;
export declare const bundleUnpackInputSchema: z.ZodObject<{
    file: z.ZodString;
    as: z.ZodOptional<z.ZodString>;
    replace: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const bundleUnpackResultSchema: z.ZodObject<{
    deckId: z.ZodString;
    sourceDeckId: z.ZodString;
    title: z.ZodString;
    revision: z.ZodNumber;
    dir: z.ZodString;
    replaced: z.ZodBoolean;
    renamed: z.ZodBoolean;
    counts: z.ZodObject<{
        slides: z.ZodNumber;
        assets: z.ZodNumber;
        versions: z.ZodNumber;
        documents: z.ZodNumber;
    }, z.core.$strict>;
}, z.core.$strict>;
/** A thread and the revision it landed at: what every comment write answers. */
export declare const threadResultSchema: z.ZodObject<{
    thread: z.ZodObject<{
        id: z.ZodString;
        deckId: z.ZodString;
        anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"deck">;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"slide">;
            slideId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"block">;
            slideId: z.ZodString;
            blockId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"text">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            path: z.ZodString;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            quoted: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"cell">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"notes">;
            slideId: z.ZodString;
        }, z.core.$strict>], "kind">;
        comment: z.ZodObject<{
            id: z.ZodString;
            author: z.ZodObject<{
                principalId: z.ZodString;
                label: z.ZodString;
                kind: z.ZodEnum<{
                    agent: "agent";
                    human: "human";
                }>;
            }, z.core.$strict>;
            createdAt: z.ZodString;
            editedAt: z.ZodOptional<z.ZodString>;
            body: z.ZodObject<{
                text: z.ZodString;
                mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    kind: z.ZodLiteral<"principal">;
                    principalId: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"invite">;
                    inviteId: z.ZodString;
                }, z.core.$strict>], "kind">>;
            }, z.core.$strict>;
            reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
                emoji: z.ZodEnum<{
                    "\u26A0\uFE0F": "⚠️";
                    "\u2705": "✅";
                    "\u274C": "❌";
                    "\u2753": "❓";
                    "\u2764\uFE0F": "❤️";
                    "\u2795": "➕";
                    "\u2796": "➖";
                    "\u2B50": "⭐";
                    "\uD83C\uDF89": "🎉";
                    "\uD83D\uDC40": "👀";
                    "\uD83D\uDC4D": "👍";
                    "\uD83D\uDC4E": "👎";
                    "\uD83D\uDC4F": "👏";
                    "\uD83D\uDCA1": "💡";
                    "\uD83D\uDCAF": "💯";
                    "\uD83D\uDD25": "🔥";
                    "\uD83D\uDE02": "😂";
                    "\uD83D\uDE0D": "😍";
                    "\uD83D\uDE22": "😢";
                    "\uD83D\uDE2E": "😮";
                    "\uD83D\uDE4C": "🙌";
                    "\uD83D\uDE4F": "🙏";
                    "\uD83D\uDE80": "🚀";
                    "\uD83E\uDD14": "🤔";
                }>;
                principalIds: z.ZodArray<z.ZodString>;
            }, z.core.$strict>>>;
            deleted: z.ZodOptional<z.ZodObject<{
                at: z.ZodString;
                by: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        replies: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            author: z.ZodObject<{
                principalId: z.ZodString;
                label: z.ZodString;
                kind: z.ZodEnum<{
                    agent: "agent";
                    human: "human";
                }>;
            }, z.core.$strict>;
            createdAt: z.ZodString;
            editedAt: z.ZodOptional<z.ZodString>;
            body: z.ZodObject<{
                text: z.ZodString;
                mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    kind: z.ZodLiteral<"principal">;
                    principalId: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"invite">;
                    inviteId: z.ZodString;
                }, z.core.$strict>], "kind">>;
            }, z.core.$strict>;
            reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
                emoji: z.ZodEnum<{
                    "\u26A0\uFE0F": "⚠️";
                    "\u2705": "✅";
                    "\u274C": "❌";
                    "\u2753": "❓";
                    "\u2764\uFE0F": "❤️";
                    "\u2795": "➕";
                    "\u2796": "➖";
                    "\u2B50": "⭐";
                    "\uD83C\uDF89": "🎉";
                    "\uD83D\uDC40": "👀";
                    "\uD83D\uDC4D": "👍";
                    "\uD83D\uDC4E": "👎";
                    "\uD83D\uDC4F": "👏";
                    "\uD83D\uDCA1": "💡";
                    "\uD83D\uDCAF": "💯";
                    "\uD83D\uDD25": "🔥";
                    "\uD83D\uDE02": "😂";
                    "\uD83D\uDE0D": "😍";
                    "\uD83D\uDE22": "😢";
                    "\uD83D\uDE2E": "😮";
                    "\uD83D\uDE4C": "🙌";
                    "\uD83D\uDE4F": "🙏";
                    "\uD83D\uDE80": "🚀";
                    "\uD83E\uDD14": "🤔";
                }>;
                principalIds: z.ZodArray<z.ZodString>;
            }, z.core.$strict>>>;
            deleted: z.ZodOptional<z.ZodObject<{
                at: z.ZodString;
                by: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        resolved: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
        assignee: z.ZodOptional<z.ZodObject<{
            to: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"principal">;
                principalId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"invite">;
                inviteId: z.ZodString;
            }, z.core.$strict>], "kind">;
            by: z.ZodString;
            at: z.ZodString;
            done: z.ZodOptional<z.ZodObject<{
                at: z.ZodString;
                by: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
        revision: z.ZodNumber;
    }, z.core.$strict>;
    commentsRevision: z.ZodNumber;
}, z.core.$strict>;
/** A thread with its anchor resolved against the current document (SPEC-3 5.1). */
export declare const placedThreadSchema: z.ZodObject<{
    id: z.ZodString;
    deckId: z.ZodString;
    anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"deck">;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"slide">;
        slideId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"block">;
        slideId: z.ZodString;
        blockId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"text">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        quoted: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"cell">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"notes">;
        slideId: z.ZodString;
    }, z.core.$strict>], "kind">;
    comment: z.ZodObject<{
        id: z.ZodString;
        author: z.ZodObject<{
            principalId: z.ZodString;
            label: z.ZodString;
            kind: z.ZodEnum<{
                agent: "agent";
                human: "human";
            }>;
        }, z.core.$strict>;
        createdAt: z.ZodString;
        editedAt: z.ZodOptional<z.ZodString>;
        body: z.ZodObject<{
            text: z.ZodString;
            mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"principal">;
                principalId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"invite">;
                inviteId: z.ZodString;
            }, z.core.$strict>], "kind">>;
        }, z.core.$strict>;
        reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
            emoji: z.ZodEnum<{
                "\u26A0\uFE0F": "⚠️";
                "\u2705": "✅";
                "\u274C": "❌";
                "\u2753": "❓";
                "\u2764\uFE0F": "❤️";
                "\u2795": "➕";
                "\u2796": "➖";
                "\u2B50": "⭐";
                "\uD83C\uDF89": "🎉";
                "\uD83D\uDC40": "👀";
                "\uD83D\uDC4D": "👍";
                "\uD83D\uDC4E": "👎";
                "\uD83D\uDC4F": "👏";
                "\uD83D\uDCA1": "💡";
                "\uD83D\uDCAF": "💯";
                "\uD83D\uDD25": "🔥";
                "\uD83D\uDE02": "😂";
                "\uD83D\uDE0D": "😍";
                "\uD83D\uDE22": "😢";
                "\uD83D\uDE2E": "😮";
                "\uD83D\uDE4C": "🙌";
                "\uD83D\uDE4F": "🙏";
                "\uD83D\uDE80": "🚀";
                "\uD83E\uDD14": "🤔";
            }>;
            principalIds: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>>;
        deleted: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    replies: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        author: z.ZodObject<{
            principalId: z.ZodString;
            label: z.ZodString;
            kind: z.ZodEnum<{
                agent: "agent";
                human: "human";
            }>;
        }, z.core.$strict>;
        createdAt: z.ZodString;
        editedAt: z.ZodOptional<z.ZodString>;
        body: z.ZodObject<{
            text: z.ZodString;
            mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"principal">;
                principalId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"invite">;
                inviteId: z.ZodString;
            }, z.core.$strict>], "kind">>;
        }, z.core.$strict>;
        reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
            emoji: z.ZodEnum<{
                "\u26A0\uFE0F": "⚠️";
                "\u2705": "✅";
                "\u274C": "❌";
                "\u2753": "❓";
                "\u2764\uFE0F": "❤️";
                "\u2795": "➕";
                "\u2796": "➖";
                "\u2B50": "⭐";
                "\uD83C\uDF89": "🎉";
                "\uD83D\uDC40": "👀";
                "\uD83D\uDC4D": "👍";
                "\uD83D\uDC4E": "👎";
                "\uD83D\uDC4F": "👏";
                "\uD83D\uDCA1": "💡";
                "\uD83D\uDCAF": "💯";
                "\uD83D\uDD25": "🔥";
                "\uD83D\uDE02": "😂";
                "\uD83D\uDE0D": "😍";
                "\uD83D\uDE22": "😢";
                "\uD83D\uDE2E": "😮";
                "\uD83D\uDE4C": "🙌";
                "\uD83D\uDE4F": "🙏";
                "\uD83D\uDE80": "🚀";
                "\uD83E\uDD14": "🤔";
            }>;
            principalIds: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>>;
        deleted: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    resolved: z.ZodOptional<z.ZodObject<{
        at: z.ZodString;
        by: z.ZodString;
    }, z.core.$strict>>;
    assignee: z.ZodOptional<z.ZodObject<{
        to: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"principal">;
            principalId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"invite">;
            inviteId: z.ZodString;
        }, z.core.$strict>], "kind">;
        by: z.ZodString;
        at: z.ZodString;
        done: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
    revision: z.ZodNumber;
    placement: z.ZodUnion<readonly [z.ZodObject<{
        orphaned: z.ZodLiteral<false>;
        anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"deck">;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"slide">;
            slideId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"block">;
            slideId: z.ZodString;
            blockId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"text">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            path: z.ZodString;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            quoted: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"cell">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"notes">;
            slideId: z.ZodString;
        }, z.core.$strict>], "kind">;
        slideId: z.ZodOptional<z.ZodString>;
        blockId: z.ZodOptional<z.ZodString>;
        pointer: z.ZodOptional<z.ZodString>;
        text: z.ZodOptional<z.ZodString>;
        cell: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
    }, z.core.$strict>, z.ZodObject<{
        orphaned: z.ZodLiteral<true>;
        reason: z.ZodEnum<{
            "block removed": "block removed";
            "cell missing": "cell missing";
            "path missing": "path missing";
            "range outside": "range outside";
            "slide removed": "slide removed";
            "text removed": "text removed";
        }>;
        anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"deck">;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"slide">;
            slideId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"block">;
            slideId: z.ZodString;
            blockId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"text">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            path: z.ZodString;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            quoted: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"cell">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"notes">;
            slideId: z.ZodString;
        }, z.core.$strict>], "kind">;
        slideId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>]>;
}, z.core.$strict>;
export declare const commentListResultSchema: z.ZodObject<{
    threads: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        deckId: z.ZodString;
        anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"deck">;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"slide">;
            slideId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"block">;
            slideId: z.ZodString;
            blockId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"text">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            path: z.ZodString;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            quoted: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"cell">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"notes">;
            slideId: z.ZodString;
        }, z.core.$strict>], "kind">;
        comment: z.ZodObject<{
            id: z.ZodString;
            author: z.ZodObject<{
                principalId: z.ZodString;
                label: z.ZodString;
                kind: z.ZodEnum<{
                    agent: "agent";
                    human: "human";
                }>;
            }, z.core.$strict>;
            createdAt: z.ZodString;
            editedAt: z.ZodOptional<z.ZodString>;
            body: z.ZodObject<{
                text: z.ZodString;
                mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    kind: z.ZodLiteral<"principal">;
                    principalId: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"invite">;
                    inviteId: z.ZodString;
                }, z.core.$strict>], "kind">>;
            }, z.core.$strict>;
            reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
                emoji: z.ZodEnum<{
                    "\u26A0\uFE0F": "⚠️";
                    "\u2705": "✅";
                    "\u274C": "❌";
                    "\u2753": "❓";
                    "\u2764\uFE0F": "❤️";
                    "\u2795": "➕";
                    "\u2796": "➖";
                    "\u2B50": "⭐";
                    "\uD83C\uDF89": "🎉";
                    "\uD83D\uDC40": "👀";
                    "\uD83D\uDC4D": "👍";
                    "\uD83D\uDC4E": "👎";
                    "\uD83D\uDC4F": "👏";
                    "\uD83D\uDCA1": "💡";
                    "\uD83D\uDCAF": "💯";
                    "\uD83D\uDD25": "🔥";
                    "\uD83D\uDE02": "😂";
                    "\uD83D\uDE0D": "😍";
                    "\uD83D\uDE22": "😢";
                    "\uD83D\uDE2E": "😮";
                    "\uD83D\uDE4C": "🙌";
                    "\uD83D\uDE4F": "🙏";
                    "\uD83D\uDE80": "🚀";
                    "\uD83E\uDD14": "🤔";
                }>;
                principalIds: z.ZodArray<z.ZodString>;
            }, z.core.$strict>>>;
            deleted: z.ZodOptional<z.ZodObject<{
                at: z.ZodString;
                by: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        replies: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            author: z.ZodObject<{
                principalId: z.ZodString;
                label: z.ZodString;
                kind: z.ZodEnum<{
                    agent: "agent";
                    human: "human";
                }>;
            }, z.core.$strict>;
            createdAt: z.ZodString;
            editedAt: z.ZodOptional<z.ZodString>;
            body: z.ZodObject<{
                text: z.ZodString;
                mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    kind: z.ZodLiteral<"principal">;
                    principalId: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"invite">;
                    inviteId: z.ZodString;
                }, z.core.$strict>], "kind">>;
            }, z.core.$strict>;
            reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
                emoji: z.ZodEnum<{
                    "\u26A0\uFE0F": "⚠️";
                    "\u2705": "✅";
                    "\u274C": "❌";
                    "\u2753": "❓";
                    "\u2764\uFE0F": "❤️";
                    "\u2795": "➕";
                    "\u2796": "➖";
                    "\u2B50": "⭐";
                    "\uD83C\uDF89": "🎉";
                    "\uD83D\uDC40": "👀";
                    "\uD83D\uDC4D": "👍";
                    "\uD83D\uDC4E": "👎";
                    "\uD83D\uDC4F": "👏";
                    "\uD83D\uDCA1": "💡";
                    "\uD83D\uDCAF": "💯";
                    "\uD83D\uDD25": "🔥";
                    "\uD83D\uDE02": "😂";
                    "\uD83D\uDE0D": "😍";
                    "\uD83D\uDE22": "😢";
                    "\uD83D\uDE2E": "😮";
                    "\uD83D\uDE4C": "🙌";
                    "\uD83D\uDE4F": "🙏";
                    "\uD83D\uDE80": "🚀";
                    "\uD83E\uDD14": "🤔";
                }>;
                principalIds: z.ZodArray<z.ZodString>;
            }, z.core.$strict>>>;
            deleted: z.ZodOptional<z.ZodObject<{
                at: z.ZodString;
                by: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        resolved: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
        assignee: z.ZodOptional<z.ZodObject<{
            to: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"principal">;
                principalId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"invite">;
                inviteId: z.ZodString;
            }, z.core.$strict>], "kind">;
            by: z.ZodString;
            at: z.ZodString;
            done: z.ZodOptional<z.ZodObject<{
                at: z.ZodString;
                by: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
        revision: z.ZodNumber;
        placement: z.ZodUnion<readonly [z.ZodObject<{
            orphaned: z.ZodLiteral<false>;
            anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"deck">;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"slide">;
                slideId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"block">;
                slideId: z.ZodString;
                blockId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"text">;
                slideId: z.ZodString;
                blockId: z.ZodString;
                path: z.ZodString;
                range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                quoted: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"cell">;
                slideId: z.ZodString;
                blockId: z.ZodString;
                cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"notes">;
                slideId: z.ZodString;
            }, z.core.$strict>], "kind">;
            slideId: z.ZodOptional<z.ZodString>;
            blockId: z.ZodOptional<z.ZodString>;
            pointer: z.ZodOptional<z.ZodString>;
            text: z.ZodOptional<z.ZodString>;
            cell: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
        }, z.core.$strict>, z.ZodObject<{
            orphaned: z.ZodLiteral<true>;
            reason: z.ZodEnum<{
                "block removed": "block removed";
                "cell missing": "cell missing";
                "path missing": "path missing";
                "range outside": "range outside";
                "slide removed": "slide removed";
                "text removed": "text removed";
            }>;
            anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"deck">;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"slide">;
                slideId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"block">;
                slideId: z.ZodString;
                blockId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"text">;
                slideId: z.ZodString;
                blockId: z.ZodString;
                path: z.ZodString;
                range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                quoted: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"cell">;
                slideId: z.ZodString;
                blockId: z.ZodString;
                cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"notes">;
                slideId: z.ZodString;
            }, z.core.$strict>], "kind">;
            slideId: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>]>;
    }, z.core.$strict>>;
    commentsRevision: z.ZodNumber;
    total: z.ZodNumber;
}, z.core.$strict>;
/** The inbox record kinds (SPEC-3 5.5). */
export declare const NOTIFICATION_KINDS: readonly ['mention', 'reply', 'assigned', 'resolved', 'reopened', 'reaction', 'accessRequest', 'granted', 'versionNamed', 'comment'];
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export declare const notificationSchema: z.ZodObject<{
    id: z.ZodString;
    principalId: z.ZodString;
    kind: z.ZodEnum<{
        accessRequest: "accessRequest";
        assigned: "assigned";
        comment: "comment";
        granted: "granted";
        mention: "mention";
        reaction: "reaction";
        reopened: "reopened";
        reply: "reply";
        resolved: "resolved";
        versionNamed: "versionNamed";
    }>;
    deckId: z.ZodString;
    threadId: z.ZodOptional<z.ZodString>;
    slideId: z.ZodOptional<z.ZodString>;
    actors: z.ZodArray<z.ZodString>;
    count: z.ZodNumber;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
    readAt: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
/** Google's three per file levels (SPEC-3 5.5): All comments, Comments for you, None. */
export declare const NOTIFICATION_LEVELS: readonly ['all', 'forYou', 'none'];
export type NotificationLevel = (typeof NOTIFICATION_LEVELS)[number];
export declare const notificationSettingsSchema: z.ZodObject<{
    level: z.ZodEnum<{
        all: "all";
        forYou: "forYou";
        none: "none";
    }>;
    email: z.ZodBoolean;
    activityForCommenters: z.ZodBoolean;
}, z.core.$strict>;
/** The activity feed's event kinds (SPEC-3 5.7). */
export declare const ACTIVITY_KINDS: readonly ['version', 'comment', 'share', 'request', 'role', 'rename', 'restore', 'named', 'export', 'import', 'trash'];
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export declare const activityEventSchema: z.ZodObject<{
    id: z.ZodString;
    at: z.ZodString;
    kind: z.ZodEnum<{
        comment: "comment";
        export: "export";
        import: "import";
        named: "named";
        rename: "rename";
        request: "request";
        restore: "restore";
        role: "role";
        share: "share";
        trash: "trash";
        version: "version";
    }>;
    actor: z.ZodOptional<z.ZodString>;
    deckId: z.ZodString;
    slideId: z.ZodOptional<z.ZodString>;
    threadId: z.ZodOptional<z.ZodString>;
    revision: z.ZodOptional<z.ZodNumber>;
    summary: z.ZodString;
    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.core.$strict>;
/** The identity's trust state and mark (SPEC-3 0.19, 4.1; the identity package draws the mark). */
export declare const TRUSTS: readonly ['label', 'guest', 'verified', 'agent'];
export type Trust = (typeof TRUSTS)[number];
/** One roster entry (SPEC-3 4.11; 11 7.3). */
export declare const participantSchema: z.ZodObject<{
    clientId: z.ZodString;
    principalId: z.ZodString;
    kind: z.ZodEnum<{
        agent: "agent";
        human: "human";
    }>;
    label: z.ZodString;
    trust: z.ZodEnum<{
        agent: "agent";
        guest: "guest";
        label: "label";
        verified: "verified";
    }>;
    mark: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    role: z.ZodOptional<z.ZodEnum<{
        commenter: "commenter";
        editor: "editor";
        owner: "owner";
        viewer: "viewer";
    }>>;
    slideId: z.ZodOptional<z.ZodString>;
    selection: z.ZodOptional<z.ZodObject<{
        blockIds: z.ZodArray<z.ZodString>;
        caret: z.ZodOptional<z.ZodObject<{
            blockId: z.ZodString;
            path: z.ZodString;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    pointer: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
    }, z.core.$strict>>;
    following: z.ZodOptional<z.ZodString>;
    presenting: z.ZodBoolean;
    idle: z.ZodBoolean;
    lastSeenAt: z.ZodString;
}, z.core.$strict>;
export declare const presenceListResultSchema: z.ZodObject<{
    deckId: z.ZodString;
    cap: z.ZodLiteral<20>;
    pointersVisible: z.ZodBoolean;
    self: z.ZodObject<{
        clientId: z.ZodString;
        principalId: z.ZodString;
        kind: z.ZodEnum<{
            agent: "agent";
            human: "human";
        }>;
        label: z.ZodString;
        trust: z.ZodEnum<{
            agent: "agent";
            guest: "guest";
            label: "label";
            verified: "verified";
        }>;
        mark: z.ZodRecord<z.ZodString, z.ZodUnknown>;
        role: z.ZodOptional<z.ZodEnum<{
            commenter: "commenter";
            editor: "editor";
            owner: "owner";
            viewer: "viewer";
        }>>;
        slideId: z.ZodOptional<z.ZodString>;
        selection: z.ZodOptional<z.ZodObject<{
            blockIds: z.ZodArray<z.ZodString>;
            caret: z.ZodOptional<z.ZodObject<{
                blockId: z.ZodString;
                path: z.ZodString;
                range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        pointer: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
        }, z.core.$strict>>;
        following: z.ZodOptional<z.ZodString>;
        presenting: z.ZodBoolean;
        idle: z.ZodBoolean;
        lastSeenAt: z.ZodString;
    }, z.core.$strict>;
    others: z.ZodArray<z.ZodObject<{
        clientId: z.ZodString;
        principalId: z.ZodString;
        kind: z.ZodEnum<{
            agent: "agent";
            human: "human";
        }>;
        label: z.ZodString;
        trust: z.ZodEnum<{
            agent: "agent";
            guest: "guest";
            label: "label";
            verified: "verified";
        }>;
        mark: z.ZodRecord<z.ZodString, z.ZodUnknown>;
        role: z.ZodOptional<z.ZodEnum<{
            commenter: "commenter";
            editor: "editor";
            owner: "owner";
            viewer: "viewer";
        }>>;
        slideId: z.ZodOptional<z.ZodString>;
        selection: z.ZodOptional<z.ZodObject<{
            blockIds: z.ZodArray<z.ZodString>;
            caret: z.ZodOptional<z.ZodObject<{
                blockId: z.ZodString;
                path: z.ZodString;
                range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        pointer: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
        }, z.core.$strict>>;
        following: z.ZodOptional<z.ZodString>;
        presenting: z.ZodBoolean;
        idle: z.ZodBoolean;
        lastSeenAt: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>;
/**
 * The realtime tiers and transports (SPEC-3 2.5, 3.10). `do` is the Durable Object tier of the
 * Cloudflare phase (docs/CLOUDFLARE.md 3.6.1; build/r1.md R1-INTd) and `ws` the socket a tab holds
 * to its deck's object there (3.6.3; build/r2.md R2-C10).
 */
export declare const SYNC_TIERS: readonly ['memory', 'blob', 'do'];
export declare const SYNC_TRANSPORTS: readonly ['sse', 'poll', 'file', 'ws'];
export type SyncTier = (typeof SYNC_TIERS)[number];
export type SyncTransport = (typeof SYNC_TRANSPORTS)[number];
export declare const syncStatusSchema: z.ZodObject<{
    seq: z.ZodNumber;
    revision: z.ZodNumber;
    pending: z.ZodNumber;
    retained: z.ZodNumber;
    tier: z.ZodEnum<{
        blob: "blob";
        do: "do";
        memory: "memory";
    }>;
    transport: z.ZodEnum<{
        file: "file";
        poll: "poll";
        sse: "sse";
        ws: "ws";
    }>;
    connected: z.ZodBoolean;
    storeCalls: z.ZodOptional<z.ZodObject<{
        head: z.ZodNumber;
        get: z.ZodNumber;
        put: z.ZodNumber;
        list: z.ZodNumber;
        del: z.ZodNumber;
        windowMs: z.ZodNumber;
        instance: z.ZodString;
        lists: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNumber>>;
    }, z.core.$strict>>;
    room: z.ZodOptional<z.ZodObject<{
        colo: z.ZodString;
        object: z.ZodString;
        idleMs: z.ZodNumber;
        maxMs: z.ZodNumber;
    }, z.core.$strict>>;
    colo: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, z.core.$strict>;
/** A record as `share.get` answers it: tokens hashed; a viewer receives the partial view (SPEC-3 12). */
export declare const shareGetResultSchema: z.ZodObject<{
    record: z.ZodObject<{
        schemaVersion: z.ZodOptional<z.ZodLiteral<1>>;
        deckId: z.ZodNonOptional<z.ZodOptional<z.ZodString>>;
        owner: z.ZodNonOptional<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
        pendingOwner: z.ZodOptional<z.ZodNullable<z.ZodObject<{
            principalId: z.ZodNullable<z.ZodString>;
            email: z.ZodNullable<z.ZodEmail>;
            askedAt: z.ZodString;
            askedBy: z.ZodString;
        }, z.core.$strict>>>;
        createdAt: z.ZodOptional<z.ZodString>;
        createdBy: z.ZodOptional<z.ZodString>;
        assetKey: z.ZodOptional<z.ZodString>;
        generalAccess: z.ZodNonOptional<z.ZodOptional<z.ZodObject<{
            mode: z.ZodEnum<{
                link: "link";
                open: "open";
                restricted: "restricted";
            }>;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
        }, z.core.$strict>>>;
        links: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            hash: z.ZodString;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
            createdAt: z.ZodString;
            createdBy: z.ZodString;
            revokedAt: z.ZodNullable<z.ZodString>;
            expiresAt: z.ZodNullable<z.ZodString>;
            label: z.ZodOptional<z.ZodString>;
            useCount: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>>;
        publish: z.ZodOptional<z.ZodNullable<z.ZodObject<{
            hash: z.ZodString;
            publishedAt: z.ZodString;
            publishedBy: z.ZodString;
            revokedAt: z.ZodNullable<z.ZodString>;
        }, z.core.$strict>>>;
        grants: z.ZodOptional<z.ZodArray<z.ZodObject<{
            principalId: z.ZodNullable<z.ZodString>;
            email: z.ZodNullable<z.ZodEmail>;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
            invitedBy: z.ZodString;
            invitedAt: z.ZodString;
            acceptedAt: z.ZodNullable<z.ZodString>;
            expiresAt: z.ZodNullable<z.ZodString>;
            message: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>>;
        requests: z.ZodOptional<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            principalId: z.ZodNullable<z.ZodString>;
            email: z.ZodNullable<z.ZodEmail>;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
            message: z.ZodOptional<z.ZodString>;
            askedAt: z.ZodString;
            respondedAt: z.ZodNullable<z.ZodString>;
        }, z.core.$strict>>>;
        settings: z.ZodOptional<z.ZodObject<{
            editorsCanShare: z.ZodBoolean;
            viewersCanDownload: z.ZodBoolean;
            viewersCanSeeComments: z.ZodBoolean;
            showNamesToLinkVisitors: z.ZodBoolean;
            allowHtmlBlocks: z.ZodBoolean;
        }, z.core.$strict>>;
        revision: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>;
    role: z.ZodNullable<z.ZodEnum<{
        commenter: "commenter";
        editor: "editor";
        owner: "owner";
        viewer: "viewer";
    }>>;
    via: z.ZodNullable<z.ZodEnum<{
        admin: "admin";
        agent: "agent";
        grant: "grant";
        link: "link";
        open: "open";
        owner: "owner";
        publish: "publish";
    }>>;
    capabilities: z.ZodArray<z.ZodEnum<{
        comment: "comment";
        copy: "copy";
        export: "export";
        exportNotes: "exportNotes";
        follow: "follow";
        history: "history";
        presence: "presence";
        publish: "publish";
        read: "read";
        readComments: "readComments";
        readNotes: "readNotes";
        readSkipped: "readSkipped";
        remove: "remove";
        rename: "rename";
        restore: "restore";
        settings: "settings";
        share: "share";
        transfer: "transfer";
        trash: "trash";
        write: "write";
    }>>;
}, z.core.$strict>;
export declare const shareLinkResultSchema: z.ZodObject<{
    record: z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        deckId: z.ZodString;
        owner: z.ZodNullable<z.ZodString>;
        pendingOwner: z.ZodNullable<z.ZodObject<{
            principalId: z.ZodNullable<z.ZodString>;
            email: z.ZodNullable<z.ZodEmail>;
            askedAt: z.ZodString;
            askedBy: z.ZodString;
        }, z.core.$strict>>;
        createdAt: z.ZodString;
        createdBy: z.ZodString;
        assetKey: z.ZodString;
        generalAccess: z.ZodObject<{
            mode: z.ZodEnum<{
                link: "link";
                open: "open";
                restricted: "restricted";
            }>;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
        }, z.core.$strict>;
        links: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            hash: z.ZodString;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
            createdAt: z.ZodString;
            createdBy: z.ZodString;
            revokedAt: z.ZodNullable<z.ZodString>;
            expiresAt: z.ZodNullable<z.ZodString>;
            label: z.ZodOptional<z.ZodString>;
            useCount: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        publish: z.ZodNullable<z.ZodObject<{
            hash: z.ZodString;
            publishedAt: z.ZodString;
            publishedBy: z.ZodString;
            revokedAt: z.ZodNullable<z.ZodString>;
        }, z.core.$strict>>;
        grants: z.ZodArray<z.ZodObject<{
            principalId: z.ZodNullable<z.ZodString>;
            email: z.ZodNullable<z.ZodEmail>;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
            invitedBy: z.ZodString;
            invitedAt: z.ZodString;
            acceptedAt: z.ZodNullable<z.ZodString>;
            expiresAt: z.ZodNullable<z.ZodString>;
            message: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        requests: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            principalId: z.ZodNullable<z.ZodString>;
            email: z.ZodNullable<z.ZodEmail>;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
            message: z.ZodOptional<z.ZodString>;
            askedAt: z.ZodString;
            respondedAt: z.ZodNullable<z.ZodString>;
        }, z.core.$strict>>;
        settings: z.ZodObject<{
            editorsCanShare: z.ZodBoolean;
            viewersCanDownload: z.ZodBoolean;
            viewersCanSeeComments: z.ZodBoolean;
            showNamesToLinkVisitors: z.ZodBoolean;
            allowHtmlBlocks: z.ZodBoolean;
        }, z.core.$strict>;
        revision: z.ZodNumber;
    }, z.core.$strict>;
    link: z.ZodObject<{
        id: z.ZodString;
        role: z.ZodEnum<{
            commenter: "commenter";
            editor: "editor";
            viewer: "viewer";
        }>;
        label: z.ZodOptional<z.ZodString>;
        createdAt: z.ZodString;
        expiresAt: z.ZodNullable<z.ZodString>;
    }, z.core.$strict>;
    url: z.ZodString;
}, z.core.$strict>;
export declare const INVITE_STATUSES: readonly ['sent', 'queued', 'no-mail'];
/** The player and embed URLs of a published deck (SPEC-3 6.4). */
export declare const publishResultSchema: z.ZodObject<{
    record: z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        deckId: z.ZodString;
        owner: z.ZodNullable<z.ZodString>;
        pendingOwner: z.ZodNullable<z.ZodObject<{
            principalId: z.ZodNullable<z.ZodString>;
            email: z.ZodNullable<z.ZodEmail>;
            askedAt: z.ZodString;
            askedBy: z.ZodString;
        }, z.core.$strict>>;
        createdAt: z.ZodString;
        createdBy: z.ZodString;
        assetKey: z.ZodString;
        generalAccess: z.ZodObject<{
            mode: z.ZodEnum<{
                link: "link";
                open: "open";
                restricted: "restricted";
            }>;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
        }, z.core.$strict>;
        links: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            hash: z.ZodString;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
            createdAt: z.ZodString;
            createdBy: z.ZodString;
            revokedAt: z.ZodNullable<z.ZodString>;
            expiresAt: z.ZodNullable<z.ZodString>;
            label: z.ZodOptional<z.ZodString>;
            useCount: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        publish: z.ZodNullable<z.ZodObject<{
            hash: z.ZodString;
            publishedAt: z.ZodString;
            publishedBy: z.ZodString;
            revokedAt: z.ZodNullable<z.ZodString>;
        }, z.core.$strict>>;
        grants: z.ZodArray<z.ZodObject<{
            principalId: z.ZodNullable<z.ZodString>;
            email: z.ZodNullable<z.ZodEmail>;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
            invitedBy: z.ZodString;
            invitedAt: z.ZodString;
            acceptedAt: z.ZodNullable<z.ZodString>;
            expiresAt: z.ZodNullable<z.ZodString>;
            message: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        requests: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            principalId: z.ZodNullable<z.ZodString>;
            email: z.ZodNullable<z.ZodEmail>;
            role: z.ZodEnum<{
                commenter: "commenter";
                editor: "editor";
                viewer: "viewer";
            }>;
            message: z.ZodOptional<z.ZodString>;
            askedAt: z.ZodString;
            respondedAt: z.ZodNullable<z.ZodString>;
        }, z.core.$strict>>;
        settings: z.ZodObject<{
            editorsCanShare: z.ZodBoolean;
            viewersCanDownload: z.ZodBoolean;
            viewersCanSeeComments: z.ZodBoolean;
            showNamesToLinkVisitors: z.ZodBoolean;
            allowHtmlBlocks: z.ZodBoolean;
        }, z.core.$strict>;
        revision: z.ZodNumber;
    }, z.core.$strict>;
    url: z.ZodString;
    embed: z.ZodString;
}, z.core.$strict>;
/**
 * The principal as `account.me` reports it (SPEC-3 7.9; 11 7.3); `local` is the checkout's
 * `local:<name>` principal the CLI derives from --author, never a hosted session.
 */
export declare const principalSchema: z.ZodObject<{
    id: z.ZodString;
    kind: z.ZodEnum<{
        account: "account";
        agent: "agent";
        anonymous: "anonymous";
        local: "local";
    }>;
    email: z.ZodOptional<z.ZodEmail>;
    admin: z.ZodBoolean;
}, z.core.$strict>;
export declare const AVATAR_VARIANTS: readonly ['initials', 'glyph', 'dither', 'picture'];
export declare const avatarChoiceSchema: z.ZodObject<{
    variant: z.ZodEnum<{
        dither: "dither";
        glyph: "glyph";
        initials: "initials";
        picture: "picture";
    }>;
    initials: z.ZodOptional<z.ZodString>;
    salt: z.ZodOptional<z.ZodNumber>;
    url: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const sessionRecordSchema: z.ZodObject<{
    id: z.ZodString;
    createdAt: z.ZodString;
    lastSeenAt: z.ZodString;
    current: z.ZodBoolean;
    userAgent: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const meSchema: z.ZodObject<{
    principal: z.ZodObject<{
        id: z.ZodString;
        kind: z.ZodEnum<{
            account: "account";
            agent: "agent";
            anonymous: "anonymous";
            local: "local";
        }>;
        email: z.ZodOptional<z.ZodEmail>;
        admin: z.ZodBoolean;
    }, z.core.$strict>;
    trust: z.ZodEnum<{
        agent: "agent";
        guest: "guest";
        label: "label";
        verified: "verified";
    }>;
    label: z.ZodString;
    name: z.ZodOptional<z.ZodString>;
    mark: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    avatar: z.ZodNullable<z.ZodObject<{
        variant: z.ZodEnum<{
            dither: "dither";
            glyph: "glyph";
            initials: "initials";
            picture: "picture";
        }>;
        initials: z.ZodOptional<z.ZodString>;
        salt: z.ZodOptional<z.ZodNumber>;
        url: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    sessions: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        createdAt: z.ZodString;
        lastSeenAt: z.ZodString;
        current: z.ZodBoolean;
        userAgent: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>>;
    avatarPng: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const tokenRecordSchema: z.ZodObject<{
    tokenId: z.ZodString;
    name: z.ZodString;
    scopes: z.ZodArray<z.ZodEnum<{
        admin: "admin";
        comment: "comment";
        export: "export";
        read: "read";
        share: "share";
        write: "write";
    }>>;
    createdAt: z.ZodString;
    expiresAt: z.ZodNullable<z.ZodString>;
    lastUsedAt: z.ZodNullable<z.ZodString>;
}, z.core.$strict>;
/** The storage migration steps (SPEC-3 11.5; hardening K1#4, HR-K1#4b and HR-K1#5b). packages/store migrate.ts holds the same list. */
export declare const MIGRATION_STEPS: readonly ['plan', 'freeze', 'copy', 'verify', 'switch', 'unfreeze', 'rekey', 'rollback', 'delete', 'sweep-produced'];
/** Where documents live (HR-K1#4b). packages/store migrate.ts holds the same list. */
export declare const STORAGE_STATES: readonly ['v1', 'dual', 'v2'];
/** The tailoring pass's input (PRODUCT.md section 5): the replacements, the logo, the slides to skip. */
export declare const tailorInputSchema: z.ZodObject<{
    replacements: z.ZodOptional<z.ZodArray<z.ZodObject<{
        from: z.ZodString;
        to: z.ZodString;
    }, z.core.$strict>>>;
    logo: z.ZodOptional<z.ZodObject<{
        assetId: z.ZodString;
        replaceAlt: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    skip: z.ZodOptional<z.ZodArray<z.ZodString>>;
    baseRevision: z.ZodNumber;
}, z.core.$strict>;
export declare const ASSIST_INTENTS: readonly ['shorter', 'notes', 'ask'];
export type AssistIntent = (typeof ASSIST_INTENTS)[number];
/** One before and after of a card, addressed like a Text (PRODUCT.md 6.1 "The cards"). */
export declare const assistRowSchema: z.ZodObject<{
    slideId: z.ZodString;
    blockId: z.ZodOptional<z.ZodString>;
    path: z.ZodString;
    before: z.ZodString;
    after: z.ZodString;
}, z.core.$strict>;
/**
 * A card `assist.propose` answers and `assist.accept` writes (PRODUCT.md 6.2): the sentence in
 * the seller’s words, the rows, the mutations, the base revision, the expiry and an HMAC the
 * server verifies, so nothing is stored between the two calls (judge-design rejection 10).
 */
export declare const assistCardSchema: z.ZodObject<{
    id: z.ZodString;
    intent: z.ZodEnum<{
        ask: "ask";
        notes: "notes";
        shorter: "shorter";
    }>;
    sentence: z.ZodString;
    rows: z.ZodArray<z.ZodObject<{
        slideId: z.ZodString;
        blockId: z.ZodOptional<z.ZodString>;
        path: z.ZodString;
        before: z.ZodString;
        after: z.ZodString;
    }, z.core.$strict>>;
    mutations: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        op: z.ZodLiteral<"slide.insert">;
        sectionId: z.ZodString;
        after: z.ZodOptional<z.ZodString>;
        slide: z.ZodDiscriminatedUnion<[z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"content">;
            layout: z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">;
            slots: z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"opener">;
            sectionId: z.ZodString;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"mood">;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"closing">;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
            mark: z.ZodOptional<z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"title">;
            mark: z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>;
            heading: z.ZodString;
            lead: z.ZodString;
            typography: z.ZodOptional<z.ZodObject<{
                heading: z.ZodOptional<z.ZodObject<{
                    size: z.ZodOptional<z.ZodNumber>;
                    weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        justify: "justify";
                        left: "left";
                        right: "right";
                    }>>;
                    tracking: z.ZodOptional<z.ZodNumber>;
                    leading: z.ZodOptional<z.ZodNumber>;
                    spaceBefore: z.ZodOptional<z.ZodNumber>;
                    spaceAfter: z.ZodOptional<z.ZodNumber>;
                    columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                    indent: z.ZodOptional<z.ZodNumber>;
                    family: z.ZodOptional<z.ZodEnum<{
                        "bebas-neue": "bebas-neue";
                        "bricolage-grotesque": "bricolage-grotesque";
                        "dm-sans": "dm-sans";
                        "eb-garamond": "eb-garamond";
                        "fira-code": "fira-code";
                        fraunces: "fraunces";
                        geist: "geist";
                        "geist-mono": "geist-mono";
                        "ibm-plex-mono": "ibm-plex-mono";
                        "ibm-plex-sans": "ibm-plex-sans";
                        "instrument-sans": "instrument-sans";
                        inter: "inter";
                        "jetbrains-mono": "jetbrains-mono";
                        lato: "lato";
                        "libre-baskerville": "libre-baskerville";
                        lora: "lora";
                        manrope: "manrope";
                        merriweather: "merriweather";
                        montserrat: "montserrat";
                        newsreader: "newsreader";
                        nunito: "nunito";
                        "open-sans": "open-sans";
                        oswald: "oswald";
                        "playfair-display": "playfair-display";
                        poppins: "poppins";
                        "pt-serif": "pt-serif";
                        raleway: "raleway";
                        roboto: "roboto";
                        "roboto-mono": "roboto-mono";
                        "schibsted-grotesk": "schibsted-grotesk";
                        "source-sans-3": "source-sans-3";
                        "source-serif-4": "source-serif-4";
                        "space-grotesk": "space-grotesk";
                        "work-sans": "work-sans";
                    }>>;
                    numerals: z.ZodOptional<z.ZodEnum<{
                        tabular: "tabular";
                    }>>;
                }, z.core.$strict>>;
                lead: z.ZodOptional<z.ZodObject<{
                    size: z.ZodOptional<z.ZodNumber>;
                    weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        justify: "justify";
                        left: "left";
                        right: "right";
                    }>>;
                    tracking: z.ZodOptional<z.ZodNumber>;
                    leading: z.ZodOptional<z.ZodNumber>;
                    spaceBefore: z.ZodOptional<z.ZodNumber>;
                    spaceAfter: z.ZodOptional<z.ZodNumber>;
                    columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                    indent: z.ZodOptional<z.ZodNumber>;
                    family: z.ZodOptional<z.ZodEnum<{
                        "bebas-neue": "bebas-neue";
                        "bricolage-grotesque": "bricolage-grotesque";
                        "dm-sans": "dm-sans";
                        "eb-garamond": "eb-garamond";
                        "fira-code": "fira-code";
                        fraunces: "fraunces";
                        geist: "geist";
                        "geist-mono": "geist-mono";
                        "ibm-plex-mono": "ibm-plex-mono";
                        "ibm-plex-sans": "ibm-plex-sans";
                        "instrument-sans": "instrument-sans";
                        inter: "inter";
                        "jetbrains-mono": "jetbrains-mono";
                        lato: "lato";
                        "libre-baskerville": "libre-baskerville";
                        lora: "lora";
                        manrope: "manrope";
                        merriweather: "merriweather";
                        montserrat: "montserrat";
                        newsreader: "newsreader";
                        nunito: "nunito";
                        "open-sans": "open-sans";
                        oswald: "oswald";
                        "playfair-display": "playfair-display";
                        poppins: "poppins";
                        "pt-serif": "pt-serif";
                        raleway: "raleway";
                        roboto: "roboto";
                        "roboto-mono": "roboto-mono";
                        "schibsted-grotesk": "schibsted-grotesk";
                        "source-sans-3": "source-sans-3";
                        "source-serif-4": "source-serif-4";
                        "space-grotesk": "space-grotesk";
                        "work-sans": "work-sans";
                    }>>;
                    numerals: z.ZodOptional<z.ZodEnum<{
                        tabular: "tabular";
                    }>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"statement">;
            big: z.ZodString;
            measure: z.ZodOptional<z.ZodNumber>;
            typography: z.ZodOptional<z.ZodObject<{
                big: z.ZodOptional<z.ZodObject<{
                    size: z.ZodOptional<z.ZodNumber>;
                    weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        justify: "justify";
                        left: "left";
                        right: "right";
                    }>>;
                    tracking: z.ZodOptional<z.ZodNumber>;
                    leading: z.ZodOptional<z.ZodNumber>;
                    spaceBefore: z.ZodOptional<z.ZodNumber>;
                    spaceAfter: z.ZodOptional<z.ZodNumber>;
                    columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                    indent: z.ZodOptional<z.ZodNumber>;
                    family: z.ZodOptional<z.ZodEnum<{
                        "bebas-neue": "bebas-neue";
                        "bricolage-grotesque": "bricolage-grotesque";
                        "dm-sans": "dm-sans";
                        "eb-garamond": "eb-garamond";
                        "fira-code": "fira-code";
                        fraunces: "fraunces";
                        geist: "geist";
                        "geist-mono": "geist-mono";
                        "ibm-plex-mono": "ibm-plex-mono";
                        "ibm-plex-sans": "ibm-plex-sans";
                        "instrument-sans": "instrument-sans";
                        inter: "inter";
                        "jetbrains-mono": "jetbrains-mono";
                        lato: "lato";
                        "libre-baskerville": "libre-baskerville";
                        lora: "lora";
                        manrope: "manrope";
                        merriweather: "merriweather";
                        montserrat: "montserrat";
                        newsreader: "newsreader";
                        nunito: "nunito";
                        "open-sans": "open-sans";
                        oswald: "oswald";
                        "playfair-display": "playfair-display";
                        poppins: "poppins";
                        "pt-serif": "pt-serif";
                        raleway: "raleway";
                        roboto: "roboto";
                        "roboto-mono": "roboto-mono";
                        "schibsted-grotesk": "schibsted-grotesk";
                        "source-sans-3": "source-sans-3";
                        "source-serif-4": "source-serif-4";
                        "space-grotesk": "space-grotesk";
                        "work-sans": "work-sans";
                    }>>;
                    numerals: z.ZodOptional<z.ZodEnum<{
                        tabular: "tabular";
                    }>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
        }, z.core.$strict>], "kind">;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"slide.remove">;
        slideId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"slide.move">;
        slideId: z.ZodString;
        sectionId: z.ZodString;
        after: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"slide.set">;
        slideId: z.ZodString;
        path: z.ZodString;
        value: z.ZodOptional<z.ZodUnknown>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"slide.replace">;
        slideId: z.ZodString;
        slide: z.ZodDiscriminatedUnion<[z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"content">;
            layout: z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">;
            slots: z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"opener">;
            sectionId: z.ZodString;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"mood">;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"closing">;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
            mark: z.ZodOptional<z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"title">;
            mark: z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>;
            heading: z.ZodString;
            lead: z.ZodString;
            typography: z.ZodOptional<z.ZodObject<{
                heading: z.ZodOptional<z.ZodObject<{
                    size: z.ZodOptional<z.ZodNumber>;
                    weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        justify: "justify";
                        left: "left";
                        right: "right";
                    }>>;
                    tracking: z.ZodOptional<z.ZodNumber>;
                    leading: z.ZodOptional<z.ZodNumber>;
                    spaceBefore: z.ZodOptional<z.ZodNumber>;
                    spaceAfter: z.ZodOptional<z.ZodNumber>;
                    columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                    indent: z.ZodOptional<z.ZodNumber>;
                    family: z.ZodOptional<z.ZodEnum<{
                        "bebas-neue": "bebas-neue";
                        "bricolage-grotesque": "bricolage-grotesque";
                        "dm-sans": "dm-sans";
                        "eb-garamond": "eb-garamond";
                        "fira-code": "fira-code";
                        fraunces: "fraunces";
                        geist: "geist";
                        "geist-mono": "geist-mono";
                        "ibm-plex-mono": "ibm-plex-mono";
                        "ibm-plex-sans": "ibm-plex-sans";
                        "instrument-sans": "instrument-sans";
                        inter: "inter";
                        "jetbrains-mono": "jetbrains-mono";
                        lato: "lato";
                        "libre-baskerville": "libre-baskerville";
                        lora: "lora";
                        manrope: "manrope";
                        merriweather: "merriweather";
                        montserrat: "montserrat";
                        newsreader: "newsreader";
                        nunito: "nunito";
                        "open-sans": "open-sans";
                        oswald: "oswald";
                        "playfair-display": "playfair-display";
                        poppins: "poppins";
                        "pt-serif": "pt-serif";
                        raleway: "raleway";
                        roboto: "roboto";
                        "roboto-mono": "roboto-mono";
                        "schibsted-grotesk": "schibsted-grotesk";
                        "source-sans-3": "source-sans-3";
                        "source-serif-4": "source-serif-4";
                        "space-grotesk": "space-grotesk";
                        "work-sans": "work-sans";
                    }>>;
                    numerals: z.ZodOptional<z.ZodEnum<{
                        tabular: "tabular";
                    }>>;
                }, z.core.$strict>>;
                lead: z.ZodOptional<z.ZodObject<{
                    size: z.ZodOptional<z.ZodNumber>;
                    weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        justify: "justify";
                        left: "left";
                        right: "right";
                    }>>;
                    tracking: z.ZodOptional<z.ZodNumber>;
                    leading: z.ZodOptional<z.ZodNumber>;
                    spaceBefore: z.ZodOptional<z.ZodNumber>;
                    spaceAfter: z.ZodOptional<z.ZodNumber>;
                    columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                    indent: z.ZodOptional<z.ZodNumber>;
                    family: z.ZodOptional<z.ZodEnum<{
                        "bebas-neue": "bebas-neue";
                        "bricolage-grotesque": "bricolage-grotesque";
                        "dm-sans": "dm-sans";
                        "eb-garamond": "eb-garamond";
                        "fira-code": "fira-code";
                        fraunces: "fraunces";
                        geist: "geist";
                        "geist-mono": "geist-mono";
                        "ibm-plex-mono": "ibm-plex-mono";
                        "ibm-plex-sans": "ibm-plex-sans";
                        "instrument-sans": "instrument-sans";
                        inter: "inter";
                        "jetbrains-mono": "jetbrains-mono";
                        lato: "lato";
                        "libre-baskerville": "libre-baskerville";
                        lora: "lora";
                        manrope: "manrope";
                        merriweather: "merriweather";
                        montserrat: "montserrat";
                        newsreader: "newsreader";
                        nunito: "nunito";
                        "open-sans": "open-sans";
                        oswald: "oswald";
                        "playfair-display": "playfair-display";
                        poppins: "poppins";
                        "pt-serif": "pt-serif";
                        raleway: "raleway";
                        roboto: "roboto";
                        "roboto-mono": "roboto-mono";
                        "schibsted-grotesk": "schibsted-grotesk";
                        "source-sans-3": "source-sans-3";
                        "source-serif-4": "source-serif-4";
                        "space-grotesk": "space-grotesk";
                        "work-sans": "work-sans";
                    }>>;
                    numerals: z.ZodOptional<z.ZodEnum<{
                        tabular: "tabular";
                    }>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>;
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                block: z.ZodString;
                role: z.ZodEnum<{
                    emphasis: "emphasis";
                    enter: "enter";
                    exit: "exit";
                }>;
                motion: z.ZodUnion<readonly [z.ZodObject<{
                    preset: z.ZodEnum<{
                        draw: "draw";
                        fade: "fade";
                        float: "float";
                        "glyph-stagger": "glyph-stagger";
                        "line-reveal": "line-reveal";
                        "pop-in": "pop-in";
                        pulse: "pulse";
                        "push-in": "push-in";
                        "rise-in": "rise-in";
                        "slide-in": "slide-in";
                        "tracking-in": "tracking-in";
                        "type-on": "type-on";
                        wipe: "wipe";
                        "word-rise": "word-rise";
                    }>;
                    from: z.ZodOptional<z.ZodEnum<{
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    amount: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    keyframes: z.ZodArray<z.ZodObject<{
                        at: z.ZodNumber;
                        style: z.ZodRecord<z.ZodString, z.ZodString>;
                        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                            "ease-in-out": "ease-in-out";
                            "ease-out-expo": "ease-out-expo";
                            linear: "linear";
                            overshoot: "overshoot";
                        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    path: z.ZodString;
                    rotate: z.ZodOptional<z.ZodLiteral<true>>;
                }, z.core.$strict>]>;
                start: z.ZodEnum<{
                    after: "after";
                    click: "click";
                    with: "with";
                }>;
                delayMs: z.ZodOptional<z.ZodNumber>;
                durationMs: z.ZodNumber;
                easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    "ease-in-out": "ease-in-out";
                    "ease-out-expo": "ease-out-expo";
                    linear: "linear";
                    overshoot: "overshoot";
                }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
                repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
                split: z.ZodOptional<z.ZodObject<{
                    by: z.ZodEnum<{
                        glyph: "glyph";
                        line: "line";
                        word: "word";
                    }>;
                    staggerMs: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "blur-swipe": "blur-swipe";
                    crossfade: "crossfade";
                    "drift-fade": "drift-fade";
                    "flip-fade": "flip-fade";
                    none: "none";
                    "rise-fade": "rise-fade";
                    "rotate-fade": "rotate-fade";
                    "scale-fade": "scale-fade";
                    "slide-fade": "slide-fade";
                    "spring-pop": "spring-pop";
                    "zoom-through": "zoom-through";
                }>;
                durationMs: z.ZodNumber;
                from: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"statement">;
            big: z.ZodString;
            measure: z.ZodOptional<z.ZodNumber>;
            typography: z.ZodOptional<z.ZodObject<{
                big: z.ZodOptional<z.ZodObject<{
                    size: z.ZodOptional<z.ZodNumber>;
                    weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        justify: "justify";
                        left: "left";
                        right: "right";
                    }>>;
                    tracking: z.ZodOptional<z.ZodNumber>;
                    leading: z.ZodOptional<z.ZodNumber>;
                    spaceBefore: z.ZodOptional<z.ZodNumber>;
                    spaceAfter: z.ZodOptional<z.ZodNumber>;
                    columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
                    indent: z.ZodOptional<z.ZodNumber>;
                    family: z.ZodOptional<z.ZodEnum<{
                        "bebas-neue": "bebas-neue";
                        "bricolage-grotesque": "bricolage-grotesque";
                        "dm-sans": "dm-sans";
                        "eb-garamond": "eb-garamond";
                        "fira-code": "fira-code";
                        fraunces: "fraunces";
                        geist: "geist";
                        "geist-mono": "geist-mono";
                        "ibm-plex-mono": "ibm-plex-mono";
                        "ibm-plex-sans": "ibm-plex-sans";
                        "instrument-sans": "instrument-sans";
                        inter: "inter";
                        "jetbrains-mono": "jetbrains-mono";
                        lato: "lato";
                        "libre-baskerville": "libre-baskerville";
                        lora: "lora";
                        manrope: "manrope";
                        merriweather: "merriweather";
                        montserrat: "montserrat";
                        newsreader: "newsreader";
                        nunito: "nunito";
                        "open-sans": "open-sans";
                        oswald: "oswald";
                        "playfair-display": "playfair-display";
                        poppins: "poppins";
                        "pt-serif": "pt-serif";
                        raleway: "raleway";
                        roboto: "roboto";
                        "roboto-mono": "roboto-mono";
                        "schibsted-grotesk": "schibsted-grotesk";
                        "source-sans-3": "source-sans-3";
                        "source-serif-4": "source-serif-4";
                        "space-grotesk": "space-grotesk";
                        "work-sans": "work-sans";
                    }>>;
                    numerals: z.ZodOptional<z.ZodEnum<{
                        tabular: "tabular";
                    }>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
        }, z.core.$strict>], "kind">;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"block.insert">;
        slideId: z.ZodString;
        slot: z.ZodEnum<{
            body: "body";
            head: "head";
            headLeft: "headLeft";
            headRight: "headRight";
            left: "left";
            main: "main";
            plate: "plate";
            right: "right";
        }>;
        after: z.ZodOptional<z.ZodString>;
        block: z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"block.remove">;
        slideId: z.ZodString;
        blockId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"block.move">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        slot: z.ZodEnum<{
            body: "body";
            head: "head";
            headLeft: "headLeft";
            headRight: "headRight";
            left: "left";
            main: "main";
            plate: "plate";
            right: "right";
        }>;
        after: z.ZodOptional<z.ZodString>;
        z: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"block.set">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        value: z.ZodOptional<z.ZodUnknown>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"text.replace">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        text: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"text.splice">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        at: z.ZodNumber;
        remove: z.ZodNumber;
        insert: z.ZodString;
        flags: z.ZodOptional<z.ZodObject<{
            i: z.ZodOptional<z.ZodLiteral<true>>;
            u: z.ZodOptional<z.ZodLiteral<true>>;
            s: z.ZodOptional<z.ZodLiteral<true>>;
            sup: z.ZodOptional<z.ZodLiteral<true>>;
            sub: z.ZodOptional<z.ZodLiteral<true>>;
            color: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                accent: "accent";
                amber: "amber";
                blue: "blue";
                edge: "edge";
                green: "green";
                hair: "hair";
                "hair-soft": "hair-soft";
                ink: "ink";
                "ink-2": "ink-2";
                paper: "paper";
                plate: "plate";
                red: "red";
                titanium: "titanium";
            }>, z.ZodTemplateLiteral<`#${string}`>]>>;
            hl: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                accent: "accent";
                amber: "amber";
                blue: "blue";
                edge: "edge";
                green: "green";
                hair: "hair";
                "hair-soft": "hair-soft";
                ink: "ink";
                "ink-2": "ink-2";
                paper: "paper";
                plate: "plate";
                red: "red";
                titanium: "titanium";
            }>, z.ZodTemplateLiteral<`#${string}`>]>>;
            size: z.ZodOptional<z.ZodNumber>;
            b: z.ZodOptional<z.ZodLiteral<true>>;
            link: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"text.mark">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        edit: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"marks">;
            set: z.ZodOptional<z.ZodObject<{
                i: z.ZodOptional<z.ZodLiteral<true>>;
                u: z.ZodOptional<z.ZodLiteral<true>>;
                s: z.ZodOptional<z.ZodLiteral<true>>;
                sup: z.ZodOptional<z.ZodLiteral<true>>;
                sub: z.ZodOptional<z.ZodLiteral<true>>;
                color: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>>;
                hl: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                    accent: "accent";
                    amber: "amber";
                    blue: "blue";
                    edge: "edge";
                    green: "green";
                    hair: "hair";
                    "hair-soft": "hair-soft";
                    ink: "ink";
                    "ink-2": "ink-2";
                    paper: "paper";
                    plate: "plate";
                    red: "red";
                    titanium: "titanium";
                }>, z.ZodTemplateLiteral<`#${string}`>]>>;
                size: z.ZodOptional<z.ZodNumber>;
                b: z.ZodOptional<z.ZodLiteral<true>>;
                link: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
            clear: z.ZodOptional<z.ZodArray<z.ZodEnum<{
                b: "b";
                color: "color";
                hl: "hl";
                i: "i";
                link: "link";
                s: "s";
                size: "size";
                sub: "sub";
                sup: "sup";
                u: "u";
            }>>>;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"case">;
            mode: z.ZodEnum<{
                lower: "lower";
                title: "title";
                upper: "upper";
            }>;
        }, z.core.$strict>], "kind">;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"section.set">;
        sections: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            name: z.ZodString;
            slideIds: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"asset.set">;
        asset: z.ZodObject<{
            id: z.ZodString;
            role: z.ZodEnum<{
                capture: "capture";
                detail: "detail";
                frame: "frame";
                icon: "icon";
                logo: "logo";
                mood: "mood";
                opener: "opener";
                other: "other";
                render: "render";
                thumb: "thumb";
            }>;
            alt: z.ZodString;
            kind: z.ZodOptional<z.ZodLiteral<"svg">>;
            vector: z.ZodOptional<z.ZodUnion<readonly [z.ZodObject<{
                light: z.ZodString;
                dark: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                neutral: z.ZodString;
            }, z.core.$strict>]>>;
            twins: z.ZodUnion<readonly [z.ZodObject<{
                light: z.ZodString;
                dark: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                neutral: z.ZodString;
            }, z.core.$strict>]>;
            size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            scale: z.ZodLiteral<1 | 2 | 3>;
            source: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"material">;
                materialId: z.ZodString;
                uniforms: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>>;
                size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                timeMs: z.ZodNumber;
                backend: z.ZodEnum<{
                    "angle-metal": "angle-metal";
                    client: "client";
                    swiftshader: "swiftshader";
                }>;
                renderer: z.ZodString;
                recipeKey: z.ZodString;
                frameKey: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"capture">;
                url: z.ZodString;
                viewport: z.ZodTuple<[z.ZodLiteral<1440>, z.ZodLiteral<900>], null>;
                scale: z.ZodLiteral<2>;
                theme: z.ZodEnum<{
                    both: "both";
                    dark: "dark";
                    light: "light";
                }>;
                region: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>>;
                recipe: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"photo">;
                origin: z.ZodString;
                title: z.ZodOptional<z.ZodString>;
                artist: z.ZodOptional<z.ZodString>;
                license: z.ZodString;
                shareAlike: z.ZodBoolean;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"file">;
                sanitized: z.ZodOptional<z.ZodObject<{
                    removed: z.ZodArray<z.ZodString>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"logo">;
                provider: z.ZodLiteral<"thesvg">;
                slug: z.ZodString;
                variant: z.ZodString;
                title: z.ZodString;
                license: z.ZodString;
                url: z.ZodOptional<z.ZodString>;
                guidelines: z.ZodOptional<z.ZodString>;
                fetchedAt: z.ZodString;
                digest: z.ZodString;
                sanitized: z.ZodOptional<z.ZodObject<{
                    removed: z.ZodArray<z.ZodString>;
                }, z.core.$strict>>;
                tint: z.ZodOptional<z.ZodObject<{
                    light: z.ZodOptional<z.ZodString>;
                    dark: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>>;
            }, z.core.$strict>], "kind">;
            treatment: z.ZodOptional<z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"two-tone">;
                crop: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
                channel: z.ZodOptional<z.ZodEnum<{
                    b: "b";
                    g: "g";
                    gray: "gray";
                    r: "r";
                }>>;
                invert: z.ZodOptional<z.ZodBoolean>;
                blur: z.ZodOptional<z.ZodNumber>;
                autocontrast: z.ZodLiteral<0.5>;
                black: z.ZodOptional<z.ZodNumber>;
                white: z.ZodOptional<z.ZodNumber>;
                gamma: z.ZodOptional<z.ZodNumber>;
                minFilter: z.ZodOptional<z.ZodNumber>;
                unsharp: z.ZodOptional<z.ZodObject<{
                    rows: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                    amount: z.ZodNumber;
                }, z.core.$strict>>;
                polarity: z.ZodEnum<{
                    "dark-ground": "dark-ground";
                    "light-ground": "light-ground";
                }>;
                cell: z.ZodLiteral<2>;
                bayer: z.ZodLiteral<8>;
                resampler: z.ZodLiteral<"lanczos3">;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"continuous">;
                quality: z.ZodLiteral<88 | 92 | 95>;
            }, z.core.$strict>], "kind">>;
            sourceFile: z.ZodOptional<z.ZodString>;
            credit: z.ZodOptional<z.ZodString>;
            inline: z.ZodEnum<{
                native: "native";
                "pass-through": "pass-through";
                "resample-1280": "resample-1280";
                "two-color": "two-color";
            }>;
            metrics: z.ZodOptional<z.ZodObject<{
                litFraction: z.ZodNumber;
                plateClear: z.ZodOptional<z.ZodObject<{
                    plate: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
                    nearestLitPx: z.ZodNumber;
                    litUnder: z.ZodNumber;
                    litInBand: z.ZodNumber;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            variants: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
                key: z.ZodString;
                twins: z.ZodUnion<readonly [z.ZodObject<{
                    light: z.ZodString;
                    dark: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    neutral: z.ZodString;
                }, z.core.$strict>]>;
                size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
                scale: z.ZodLiteral<1 | 2>;
                metrics: z.ZodOptional<z.ZodObject<{
                    litFraction: z.ZodNumber;
                    plateClear: z.ZodOptional<z.ZodObject<{
                        plate: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
                        nearestLitPx: z.ZodNumber;
                        litUnder: z.ZodNumber;
                        litInBand: z.ZodNumber;
                    }, z.core.$strict>>;
                }, z.core.$strict>>;
                producedAt: z.ZodString;
            }, z.core.$strict>>>;
            thumb: z.ZodOptional<z.ZodObject<{
                file: z.ZodString;
                size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.core.$strict>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"asset.remove">;
        assetId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"deck.set">;
        path: z.ZodString;
        value: z.ZodOptional<z.ZodUnknown>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"version.restore">;
        n: z.ZodNumber;
    }, z.core.$strict>], "op">>;
    deckId: z.ZodString;
    baseRevision: z.ZodNumber;
    expiresAt: z.ZodString;
    signature: z.ZodString;
}, z.core.$strict>;
export type AssistCard = z.infer<typeof assistCardSchema>;
export type AssistRow = z.infer<typeof assistRowSchema>;
export declare const assistProposeInputSchema: z.ZodObject<{
    intent: z.ZodEnum<{
        ask: "ask";
        notes: "notes";
        shorter: "shorter";
    }>;
    prompt: z.ZodString;
    slideIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    baseRevision: z.ZodNumber;
}, z.core.$strict>;
export type AssistProposeInput = z.infer<typeof assistProposeInputSchema>;
export type TailorInput = z.infer<typeof tailorInputSchema>;
export declare const ACTIONS: Readonly<Record<ActionId, ActionSpec>>;
/** Actions in table order. */
export declare function actionsInOrder(): ActionSpec[];
export declare function actionsOn(transport: Transport): ActionSpec[];
export declare function isActionId(value: string): value is ActionId;
