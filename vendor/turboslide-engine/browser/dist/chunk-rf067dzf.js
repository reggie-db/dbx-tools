import{fe,Qe,Ot,V,jt,xn,xe,Z}from"./chunk-sgb61xy3.js";var $t=35,Nt=`
/* ---- the sheet's inherited text rules. head.html sets these on body (head:183) and on .slide a
   (head:196-199), outside the 11-176 range the theme ports, so the renderer carries them until
   the theme does; the values are identical, so a duplicate is harmless ---- */
.ts-sheet { color: var(--ink); background: var(--paper); font-family: var(--text); font-optical-sizing: auto; -webkit-font-smoothing: antialiased; }
.ts-sheet .slide a { color: inherit; text-decoration: underline; text-decoration-thickness: 1px; text-decoration-color: var(--hair); text-underline-offset: 5px; }
.ts-sheet .slide a:hover { text-decoration-color: var(--ink); }
.ts-sheet .rows.links span { color: var(--ink-2); }

/* ---- full-picture kinds: opener, mood, closing (s01:3-11, s06:3-12, s85:3-13) ---- */
.ts-sheet .slide.opener .opener-img, .ts-sheet .slide.mood .mood-img { position: absolute; inset: -57px; z-index: -1; width: 1600px; height: 900px; object-fit: cover; display: block; }
/* the two paper chips under the wordmark and the counter, emitted only with chrome (OPENERS.md:47); a chip
   draws only under a seat the frame draws on the slide (slide.ts chipsHtml: is-left under the band's logo at
   the bottom left, is-right under the counter or a logo at the bottom right), so a slide whose footer logo is
   off or whose Slide numbers are off carries no blank plate (the polish round's fix round 3, B4) */
.ts-sheet .ts-chips { position: absolute; inset: -57px; z-index: -1; pointer-events: none; background-repeat: no-repeat; }
.ts-sheet .ts-chips.is-left { background-image: linear-gradient(var(--paper), var(--paper)); background-position: 66px 858px; background-size: 40px 30px; }
.ts-sheet .ts-chips.is-right { background-image: linear-gradient(var(--paper), var(--paper)); background-position: 1474px 856px; background-size: 60px 28px; }
.ts-sheet .ts-chips.is-left.is-right { background-image: linear-gradient(var(--paper), var(--paper)), linear-gradient(var(--paper), var(--paper)); background-position: 66px 858px, 1474px 856px; background-size: 40px 30px, 60px 28px; }
/* a clone (the filmstrip cards, the grid tiles, the book pages; viewer LiveClone.tsx) draws the edge grid without
   the wordmark and the counter, so it draws no chips either (SPEC 5.2: thumbnails and book pages get no chips) */
.ts-sheet.is-clone .ts-chips { display: none; }
.ts-sheet .opener-plate { position: absolute; left: 0; bottom: 0; width: fit-content; max-width: 740px; padding: 22px 26px 20px; background: var(--paper); color: var(--ink); }
.ts-sheet .opener-plate .big { color: var(--ink); }
.ts-sheet .opener-plate p { margin-top: 14px; max-width: 56ch; color: var(--ink); }
.ts-sheet .opener-plate .credit, .ts-sheet .mood-plate .credit { margin-top: 12px; font-size: 15px; line-height: 1.45; letter-spacing: 0.01em; color: var(--titanium); }
.ts-sheet .mood-plate { position: absolute; right: 0; bottom: 0; width: fit-content; max-width: 560px; padding: 22px 26px 20px; background: var(--paper); color: var(--ink); }
.ts-sheet .mood-plate .title { font-size: 44px; line-height: 1.08; color: var(--ink); }
.ts-sheet .mood-plate p { margin-top: 12px; color: var(--ink); }
.ts-sheet .s-closing .opener-plate { top: 0; bottom: auto; max-width: 720px; }
.ts-sheet .s-closing .opener-plate .mark { display: block; width: 138px; height: 88px; fill: currentColor; margin-bottom: 24px; }
/* the GT logo is square (Prototemplate a45c5ac5: 88 by 88); a kit's picture keeps the 138 by 88 slot */
.ts-sheet .s-closing .opener-plate svg.mark { width: 88px; }

/* ---- layouts ---- */
/* the head of a split as two columns (s21:4, s34:3-5, s38:3-5, s61:4-5, s80:4-6) */
.ts-sheet .split > .head.head-cols { display: grid; gap: 72px; align-items: start; }
.ts-sheet .split > .head.head-5-7 { grid-template-columns: 5fr 7fr; }
.ts-sheet .split > .head.head-4-8 { grid-template-columns: 4fr 8fr; }
.ts-sheet .split > .head.head-baseline { align-items: first baseline; }
.ts-sheet .split > .head.head-cols h2 { margin-bottom: 0; }
.ts-sheet .split > .head.head-cols p { margin-top: 0; }
.ts-sheet .split > .body.start { align-content: start; }
/* a stack that holds a preformatted panel must not widen its column (s78:3-4) */
.ts-sheet .cols > .stack.has-pre { min-width: 0; }
.ts-sheet .composite { display: grid; }

/* ---- rows and lists ---- */
/* a key without an icon in a table where other keys carry one takes the icon's indent (s14:8) */
.ts-sheet .rows > div > b.no-ic { padding-left: 30px; }
.ts-sheet .rows.links .lk { white-space: nowrap; }
.ts-sheet .plain.plain-22 { font-size: 22px; line-height: 1.4; }
.ts-sheet .plain.plain-20 { font-size: 20px; line-height: 1.45; }
.ts-sheet .plain.plain-20 > span { padding: 8px 0; }
.ts-sheet .plain.plain-20 > span > .ic { width: 20px; height: 20px; vertical-align: -4px; margin-right: 10px; }
.ts-sheet .plain.plain-20 > span:has(> .ic) { padding-left: 30px; text-indent: -30px; }
/* say: two registers as ruled rows, the form of s12:3-8 */
.ts-sheet .rows.ex { --key: 190px; }
.ts-sheet .rows.ex > div { padding: 20px 0; gap: 28px; align-items: baseline; }
.ts-sheet .rows.ex > div > b { font-size: 18px; color: var(--titanium); font-weight: 500; padding-top: 4px; }
.ts-sheet .rows.ex .q { font-family: var(--display); font-weight: 500; font-size: 27px; line-height: 1.25; letter-spacing: -0.015em; color: var(--ink); }
.ts-sheet .rows.ex .q.no { color: var(--ink-2); text-decoration: line-through; text-decoration-thickness: 1.5px; text-decoration-color: var(--titanium); }

/* ---- scales: the center tick (s11:3) ---- */
.ts-sheet .scales.center-tick .scale .bar::after { content: ''; position: absolute; left: 50%; top: -4px; width: 1px; height: 9px; background: var(--ink-2); transform: translateX(-50%); }

/* ---- specimen blocks ---- */
.ts-sheet .spec .w small { font-weight: 400; } /* s19:2 */
.ts-sheet .lang div small { font-size: 15px; } /* s20:4 */
.ts-sheet .lang .ja, .ts-sheet .lang .zh, .ts-sheet .lang .ko { font-weight: 400; } /* s20:5 */
.ts-sheet .ladder > div { padding: 7px 0; } /* s21:6 */
.ts-sheet .ladder > div > small { font-size: 15px; } /* s21:7 */
.ts-sheet .ladder.wide-value > div { grid-template-columns: 1fr 320px; } /* s21:6 */

/* ---- figures ---- */
/* every image the renderer writes carries width and height from the asset's size, so a rule below that fixes one dimension leaves the other auto and the
   attribute ratio reserves the box before the file decodes */
.ts-sheet .shot-fig { margin: 0; width: 100%; display: grid; gap: 12px; } /* s33:3 */
.ts-sheet .shot-fig figcaption { font-size: 16px; line-height: 1.45; color: var(--ink-2); } /* s33:4 */
.ts-sheet .shot-fig.cap-15 figcaption { font-size: 15px; } /* s38:11 */
/* material (M5): a shader frame as a figure in the shot figure's form; the box keeps 16:9 at the
   slot's width unless the block sets a height; the editor's live mount prepends a canvas that covers
   the frozen frame; before a capture the plate ground carries a 15 px titanium label */
.ts-sheet .material-fig { margin: 0; width: 100%; display: grid; gap: 12px; }
.ts-sheet .material-fig figcaption { font-size: 16px; line-height: 1.45; color: var(--ink-2); }
.ts-sheet .material-fig.cap-15 figcaption { font-size: 15px; }
.ts-sheet .material { position: relative; width: 100%; aspect-ratio: 16 / 9; overflow: hidden; background: var(--plate); }
.ts-sheet .material > img { display: block; width: 100%; height: 100%; object-fit: cover; }
.ts-sheet .material > canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.ts-sheet .pair.gap-40 { gap: 40px; } /* s76:5 */
.ts-sheet .pair.cap-15 figcaption { font-size: 15px; } /* s63:5 */
/* tiles: the reference and direction grids (s13:3-7, s69:3-7) and the engine grid (s72:6-10) */
.ts-sheet .tiles { display: grid; gap: 18px 16px; }
.ts-sheet .tiles.cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.ts-sheet .tiles.cols-5 { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.ts-sheet .tiles.cols-6 { grid-template-columns: repeat(6, minmax(0, 1fr)); }
.ts-sheet .tiles img { display: block; width: 100%; height: auto; object-fit: cover; object-position: center; border: 1px solid var(--hair); background: var(--plate); }
.ts-sheet .tiles.aspect-16-9 img { aspect-ratio: 16 / 9; }
.ts-sheet .tiles.aspect-16-10 img { aspect-ratio: 16 / 10; object-position: top; }
.ts-sheet .tiles.aspect-1-1 img { aspect-ratio: 1 / 1; }
.ts-sheet .tiles.tiles-thumb .tile span { display: block; margin-top: 8px; font-size: 15px; line-height: 1.4; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ts-sheet .tiles .tile.more { border-top: 1px solid var(--hair); padding-top: 10px; font-size: 15px; line-height: 1.45; color: var(--ink-2); }
.ts-sheet .tiles.tiles-marked .tile span { display: flex; align-items: baseline; gap: 8px; margin-top: 7px; font-family: var(--display); font-weight: 500; font-size: 15px; line-height: 1.3; color: var(--ink); white-space: normal; overflow: visible; }
.ts-sheet .tiles.tiles-marked .tile.site img { border-color: var(--ink); }
.ts-sheet .tiles.tiles-marked .tile.site span::before { content: ''; width: 9px; height: 9px; background: var(--ink); flex: 0 0 auto; transform: translateY(-1px); }
.ts-sheet .tiles.tiles-eng { gap: 8px 20px; }
.ts-sheet .tiles.tiles-eng figure { margin: 0; display: grid; gap: 4px; }
.ts-sheet .tiles.tiles-eng img { aspect-ratio: auto; height: auto; object-position: center; }
.ts-sheet .tiles.tiles-eng b { display: block; font-family: var(--display); font-weight: 500; font-size: 20px; line-height: 1.2; letter-spacing: -0.01em; color: var(--ink); }
.ts-sheet .tiles.tiles-eng span { display: block; font-size: 15px; line-height: 1.35; color: var(--ink-2); white-space: nowrap; }
/* details: three 425 px columns of 2x crops (s38:6-11, s65:5-8) */
.ts-sheet .details { display: grid; grid-template-columns: repeat(3, 425px); justify-content: space-between; row-gap: 24px; align-items: start; }
.ts-sheet .details.one-row { row-gap: 0; }
.ts-sheet .details figure { margin: 0; display: grid; gap: 10px; }
.ts-sheet .details figure img { display: block; width: 425px; height: auto; border: 1px solid var(--hair); background: var(--plate); object-fit: cover; object-position: center; }
.ts-sheet .details figcaption { font-size: 15px; line-height: 1.45; color: var(--ink-2); }
/* board: one ruled row per surface (s80:7-15) */
.ts-sheet .board { display: flex; flex-direction: column; border-top: 1px solid var(--hair); }
.ts-sheet .board > div { display: grid; grid-template-columns: 128px 250px 200px 1fr; gap: 22px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--hair); font-size: 20px; line-height: 1.45; }
.ts-sheet .board img { display: block; width: 128px; height: 72px; object-fit: cover; object-position: top; border: 1px solid var(--hair); background: var(--plate); }
.ts-sheet .board b { font-family: var(--display); font-weight: 500; letter-spacing: -0.01em; }
.ts-sheet .board .who b { display: block; }
.ts-sheet .board .who small { display: block; font-size: 16px; line-height: 1.3; color: var(--ink-2); margin-top: 2px; }
.ts-sheet .board .state { white-space: nowrap; }
.ts-sheet .board .state .ic { margin-right: 10px; }
/* logoPlates: external logos on fixed-white plates (s14:3-7; the one sanctioned fixed color) */
.ts-sheet .lineage { display: grid; grid-template-columns: repeat(3, 150px); gap: 20px; margin-top: 6px; }
.ts-sheet .lineage figure { margin: 0; }
.ts-sheet .lineage .plate { display: grid; place-items: center; height: 90px; background: #ffffff; border: 1px solid var(--hair); }
.ts-sheet .lineage img { display: block; height: 56px; width: auto; }
.ts-sheet .lineage svg { display: block; height: 52px; width: 52px; color: #070707; }
.ts-sheet .lineage figcaption { margin-top: 8px; font-size: 15px; line-height: 1.4; color: var(--ink-2); }

/* ---- panel variants ---- */
.ts-sheet .panel.panel-15 { font-size: 15px; }
.ts-sheet .panel.pre { white-space: pre; overflow: hidden; padding: 20px 18px; } /* s78:5 */
.ts-sheet .panel.term { display: flex; align-items: center; gap: 28px; padding: 14px 26px; } /* s84:24 */
.ts-sheet .panel.term svg { display: block; fill: currentColor; flex: 0 0 auto; }
.ts-sheet .panel.term span { font-size: 20px; line-height: 1; }

/* ---- markSizes and matrix ---- */
.ts-sheet .sizes { display: grid; grid-template-columns: repeat(5, 1fr); } /* s17:3-6 */
.ts-sheet .sizes > div { display: grid; grid-template-rows: 1fr auto; }
.ts-sheet .sizes svg { display: block; align-self: end; justify-self: start; }
.ts-sheet .sizes .step { display: block; border-top: 1px solid var(--hair); padding-top: 14px; font-size: 16px; }
.ts-sheet .matrix { display: grid; border: 1px solid var(--hair); font-family: var(--display); font-size: 22px; font-variant-numeric: tabular-nums; text-align: center; } /* s26:10 */
.ts-sheet .matrix > span { padding: 14px 0; }
.ts-sheet .matrix > span.r { border-right: 1px solid var(--hair-soft); }
.ts-sheet .matrix > span.b { border-bottom: 1px solid var(--hair-soft); }

/* ---- the freeform layout and the primitives (docs/freeform.md) ---- */
/* the layer over the content box and the layer at the sheet origin; a .free wrapper is one block's box */
.ts-sheet .freeform { position: absolute; inset: 0; }
.ts-sheet .freeform-sheet { position: absolute; width: 1600px; height: 900px; pointer-events: none; }
.ts-sheet .freeform-sheet > .free { pointer-events: auto; }
.ts-sheet .free { position: absolute; }
.ts-sheet .free > .box, .ts-sheet .free > svg.shape { width: 100%; height: 100%; }
.ts-sheet .free > .rule-h { width: 100%; }
.ts-sheet .free > .rule-v { height: 100%; }
.ts-sheet .free > h1, .ts-sheet .free > h2, .ts-sheet .free > .big, .ts-sheet .free > p { margin: 0; }
/* a linked block sits in its .link wrapper, which takes the box the block would have */
.ts-sheet .free > .link { display: block; width: 100%; height: 100%; }
.ts-sheet .free > .link > .box, .ts-sheet .free > .link > svg.shape { width: 100%; height: 100%; }
.ts-sheet .free > .link > .rule-h { width: 100%; }
.ts-sheet .free > .link > .rule-v { height: 100%; }
.ts-sheet .free > .link > h1, .ts-sheet .free > .link > h2, .ts-sheet .free > .link > .big, .ts-sheet .free > .link > p { margin: 0; }
/* box: a hairline rectangle with its text at the body size (head:62); the border color and width are inline */
.ts-sheet .box { display: block; box-sizing: border-box; font-size: 22px; line-height: 1.5; color: var(--ink); }
.ts-sheet .box .box-text { margin: 0; }
/* shape: inline SVG on the tokens; a flow-layout shape is as wide as its slot */
.ts-sheet svg.shape { display: block; overflow: visible; max-width: 100%; }
/* rule: the sheet hairline as a block (DECK-GRAMMAR.md:15) */
.ts-sheet .rule { display: block; flex: 0 0 auto; }
/* text: the body step unless typography says otherwise */
.ts-sheet p.text { font-size: 22px; line-height: 1.5; color: var(--ink); }
/* icon: one glyph at its stated size; .ic keeps the sprite fill */
.ts-sheet svg.icon-block { display: block; vertical-align: baseline; }

/* ---- the canvas: every object in its .free wrapper ---- */
/* an object's box is its wrapper: the block's own flow margins (a paragraph's margin-top, an
   imported residual margin) do not move it inside the box, whatever the inline style says */
.ts-sheet .free > *, .ts-sheet .free > .link > * { margin: 0 !important; }
/* a rotated or flipped object turns about its centre; .ts-measure on the sheet root drops the
   transform for the exporter's measurement pass (1.5) */
.ts-sheet .free[data-rotate], .ts-sheet .free[data-flip] { transform-origin: center; }
.ts-sheet.ts-measure .free[data-rotate], .ts-sheet.ts-measure .free[data-flip], .ts-measure .free[data-rotate], .ts-measure .free[data-flip] { transform: none !important; }
/* the picture object (2.6.4): a frame at the object's box, the image covering it with the twins */
.ts-sheet .picture { position: relative; display: block; box-sizing: border-box; overflow: hidden; }
.ts-sheet .free > .picture, .ts-sheet .free > .link > .picture { width: 100%; height: 100%; }
.ts-sheet .picture > img.picture-img { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.ts-sheet .picture > .ts-material-live { position: absolute; inset: 0; }
/* the dither overlay: absolute inside the picture's box, drawn at the
   screen size and scaled by CSS with pixelated cells so a 2x device shows exact cells; hidden until
   the runtime draws it, so a toggle or a state change moves nothing (9.2) */
.ts-sheet .picture > canvas.picture-dither, .ts-sheet .shot-crop > canvas.picture-dither { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; image-rendering: pixelated; pointer-events: none; }
.ts-sheet canvas.picture-dither[hidden] { display: none; }
/* the sandboxed frame of an html block (SPEC-3 8.4): the host is the block's box, the frame fills it */
.ts-sheet .ts-x-host { position: relative; display: block; overflow: hidden; }
.ts-sheet .free > .ts-x-host, .ts-sheet .free > .link > .ts-x-host { width: 100%; height: 100%; }
.ts-sheet .ts-x-host > iframe.ts-x-frame { display: block; width: 100%; height: 100%; border: 0; background: transparent; }
/* the two paper chips inside a covering picture object's wrapper paint over the photograph and
   nothing else (0.75, 0.98); the slot form's inset -57px is relative to .slide */
.ts-sheet .free > .ts-chips { inset: 0; z-index: 1; }
/* a material object and a picture object over a material take the object's box, not 16:9 (0.105) */
.ts-sheet .free > .material-fig, .ts-sheet .free > .material { width: 100%; height: 100%; aspect-ratio: auto; }
/* the caption's track and its 12 px gap only with a caption: a grid's gutter stands between two
   explicit tracks whether or not the second holds anything, so a free figure with no caption drew
   its frame 12 px short of the box (the ship step's third attempt, B5's R27: the PDF's image
   3200 by 544 for a 1326 by 237 box, the frame cropped to the shorter box) */
.ts-sheet .free > .material-fig { grid-template-rows: 1fr; gap: 0; }
.ts-sheet .free > .material-fig.has-caption { grid-template-rows: 1fr auto; gap: 12px; }
.ts-sheet .free > .material-fig > .material { aspect-ratio: auto; height: 100%; min-height: 0; }
/* the plate scoped declarations of the picture kinds repeated on a converted plate's children
   (block-css.ts .opener-plate and .mood-plate above), so a plate child renders the same as an
   object: the members keep the plate group tag the conversion wrote (schema/canvas.ts CANVAS_GROUP);
   the credit's 15 px titanium and the mood title's 44 px are the block's own look on any canvas */
.ts-sheet .free[data-group="plate"] > .big { color: var(--ink); }
.ts-sheet .free[data-group="plate"] > p { max-width: 56ch; color: var(--ink); }
.ts-sheet .free > .credit { font-size: 15px; line-height: 1.45; letter-spacing: 0.01em; color: var(--titanium); }
.ts-sheet .free > .big.title { font-size: 44px; line-height: 1.08; }
/* the objects whose content scales with the box under a resize handle (hotfix-3 causes R4, R5;
   SPEC-5-amendments A4): an icon object's glyph fills its box (renderIcon writes no size for a
   positioned icon), a diagram object fills its box in both axes (renderDia adds
   preserveAspectRatio none for a positioned dia), a table object's rows share the box's height
   (the auto row tracks of both forms stretch over their floors, sheet.css .ts-sheet .table;
   docs/archive/rounds/OBJECTS.md 3.3 item 3); at the box the conversion measured nothing changes, so the
   fidelity gate holds.
   hotfix-4 causes W2 and W8 add the mark object (renderMark writes no size for a positioned mark
   and the class mark-block; the square logo takes the box's height, or its width when that is
   smaller, at the box's left edge, as a kit picture sits at left center and as the sized form
   does in context.ts markSvg) and the panel object: the
   panel fills its box and the two marks of its term form take half and the whole of the content
   height (16 and 32 at the measured box) with their width from the symbol's ratio (panel.ts
   MARK_VIEW_BOX). The mark rule keys on the class, never on data-type: a surface rendered without
   block attributes (the deck build, the present surface, a flatten sheet) writes no data-type, and
   an unsized svg no rule reaches draws at 300 by 150 (hotfix-4 section 3) */
.ts-sheet .free > svg.mark-block, .ts-sheet .free > .link > svg.mark-block { display: block; fill: currentColor; width: auto; max-width: 100%; height: 100%; aspect-ratio: 1; }
.ts-sheet .free > img.mark-block, .ts-sheet .free > .link > img.mark-block { display: block; width: 100%; height: 100%; object-fit: contain; object-position: left center; }
.ts-sheet .free > .panel, .ts-sheet .free > .link > .panel { box-sizing: border-box; height: 100%; }
.ts-sheet .free > .panel.term > svg.mark-s, .ts-sheet .free > .link > .panel.term > svg.mark-s { height: 50%; width: auto; }
.ts-sheet .free > .panel.term > svg.mark-l, .ts-sheet .free > .link > .panel.term > svg.mark-l { height: 100%; width: auto; }
.ts-sheet .free > svg.icon-block, .ts-sheet .free > .link > svg.icon-block { width: 100%; height: 100%; }
.ts-sheet .free > svg.dia, .ts-sheet .free > .link > svg.dia { width: 100%; height: 100%; }
.ts-sheet .free > .table, .ts-sheet .free > .link > .table { height: 100%; align-content: stretch; }
/* the slide background colour layer (2.6.1): under .in at the sheet box */
.ts-sheet .slide-bg { position: absolute; inset: -57px; pointer-events: none; }
/* an HtmlLayer's markup (docs/html-layers.md): the sheet box like .slide-bg, under .in (is-under,
   before it) or over it (is-over, after it), never taking a pointer; the frame form fills it */
.ts-sheet .slide-html, .ts-sheet .slide-html.ts-x-host { position: absolute; inset: -57px; overflow: hidden; pointer-events: none; }
/* a positioned text box with an alignment or a padding fills its box (2.2.18, 2.2.19) */
.ts-sheet .free > p.text, .ts-sheet .free > .link > p.text { box-sizing: border-box; }
/* a shape with text: the svg and the .shape-text layer at the preset's text rectangle (2.2.17) */
.ts-sheet .shape-block { position: relative; display: block; }
.ts-sheet .free > .shape-block, .ts-sheet .free > .link > .shape-block { width: 100%; height: 100%; }
.ts-sheet .shape-block > svg.shape { display: block; width: 100%; height: 100%; }
/* a shape's label is centred and middle unless the block sets an alignment (docs/archive/rounds/FEATURES.md 2.2
   rank 3, audit-objects 4: a label typed into a drawn rectangle sat in its top left corner);
   the inline text-align of typography.align and the flex of valign override this default, and
   the exporter reads the computed style either way */
.ts-sheet .shape-text { position: absolute; box-sizing: border-box; display: flex; flex-direction: column; justify-content: center; font-size: 22px; line-height: 1.5; color: var(--ink); text-align: center; overflow-wrap: anywhere; }
.ts-sheet .shape-text .para { margin: 0; }
/* a shape whose text is empty (a fresh shape, docs/FOCUS.md section 4): the layer keeps its run
   for Enter and a double click but takes no pointer until the session gives it the focus, so a
   click selects the shape and a drag moves it */
.ts-sheet .shape-text.is-empty:not(:focus) { pointer-events: none; }
/* the click model on the editor stage (docs/gslides-parity/focus/AMENDMENTS.md A1): outside a
   session a run is a plain surface, so a pointer down inside a selected text object and a move
   drag the object and paint no native selection over the words, and a picture drags as an object
   rather than as the browser's image ghost; the session's editable (.ts-editing) keeps its own
   selection. The viewer's sheet is untouched: the rules bind to the editor root alone */
.ts-sheet.ts-editor .pt-slide [data-run]:not(.ts-editing) { user-select: none; -webkit-user-select: none; }
.ts-sheet.ts-editor .pt-slide img { -webkit-user-drag: none; }
/* word art (2.2.16): the outline behind the fill */
.ts-sheet p.text.word-art { paint-order: stroke fill; }
/* the picture tools on a shot (2.5): the clipping frame at the picture's aspect */
.ts-sheet .shot-crop { position: relative; display: block; width: 100%; overflow: hidden; box-sizing: border-box; background: var(--plate); }
.ts-sheet .shot-crop > img.shot { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; border: 0; }
/* a picture object drawn as a shot (docs/FOCUS.md rank 18, the deferred W7 of hotfix 4): on the
   canvas the figure takes its box, the image row takes what the caption row leaves and the image
   takes the whole row in both axes (its border box, since the sheet sizes it border-box; the fit
   form's auto width and its two caps are off), so a drag of one edge stretches the picture while
   a corner drag keeps the aspect through the resize model. At the box the
   conversion measured (the figure's own rect: the image's border box, the gap and the caption) a
   converted shot therefore renders the pixels it rendered in the flow, which the fidelity gate
   measures. A trimmed, masked or dithered shot's frame takes the row the same way, its inline
   aspect ratio ignored, and its image stretches inside the frame. */
.ts-sheet .free > .shot-fig, .ts-sheet .free > .link > .shot-fig { height: 100%; min-height: 0; grid-template-rows: minmax(0, 1fr); grid-auto-rows: auto; align-content: start; }
.ts-sheet .free > .shot-fig > img.shot, .ts-sheet .free > .link > .shot-fig > img.shot { width: 100%; height: 100%; max-width: none; max-height: none; min-height: 0; object-fit: fill; }
.ts-sheet .free > .shot-fig > .shot-crop, .ts-sheet .free > .link > .shot-fig > .shot-crop { height: 100%; min-height: 0; aspect-ratio: auto !important; }
.ts-sheet .free > .shot-fig > .shot-crop > img.shot, .ts-sheet .free > .link > .shot-fig > .shot-crop > img.shot { object-fit: fill; }
/* a free picture shows the slide through its transparent parts (docs/archive/rounds/POLISH.md item 38;
   audit-media item 5, audit-objects item 20: every logo and every uploaded svg sat on a grey plate):
   no plate under a free object's image or its crop frame. The flow figure keeps sheet.css's plate
   and hairline (the brand deck's screenshot block), and a converted screenshot covers its box with
   an opaque raster, so the conversion fidelity gate reads the same pixels. The hairline is the
   block's own: the editor inserts a seller's picture with border false, which figures.ts writes
   as border 0 inline, and a border the seller sets is the inline frame declaration. */
.ts-sheet .free > .shot-fig > img.shot, .ts-sheet .free > .link > .shot-fig > img.shot, .ts-sheet .free > .shot-fig > .shot-crop, .ts-sheet .free > .link > .shot-fig > .shot-crop { background: transparent; }
/* the chart block (2.8.1): the diagram grammar's sizes */
.ts-sheet svg.chart { display: block; overflow: visible; }
.ts-sheet .free > svg.chart, .ts-sheet .free > .link > svg.chart { width: 100%; height: 100%; }
.ts-sheet svg.chart text { font-family: var(--text); font-size: 18px; fill: var(--ink-2); }
.ts-sheet svg.chart .title { font-family: var(--display); font-size: 20px; font-weight: 500; letter-spacing: -0.01em; fill: var(--ink); }
.ts-sheet svg.chart .legend text { font-size: 15px; }
.ts-sheet svg.chart .value { font-size: 15px; fill: var(--ink); }
.ts-sheet svg.chart .ink { stroke: var(--ink); }
.ts-sheet svg.chart .hair { stroke: var(--hair-soft); }
/* the bulleted and numbered list (2.2.12): the glyph or numeral in the 36 px key position,
   the item indented 36 px per level below the first */
.ts-sheet .plain.marked > .item { display: grid; grid-template-columns: 36px minmax(0, 1fr); padding: 12px 0; border-bottom: 1px solid var(--hair-soft); }
.ts-sheet .plain.marked > .item:last-child { border-bottom-color: var(--hair); }
.ts-sheet .plain.marked > .item > span { display: block; padding: 0; border-bottom: 0; }
.ts-sheet .plain.marked > .item > .num { font-variant-numeric: tabular-nums; }
.ts-sheet .plain.marked > .item > .glyph { font-size: 0.8em; line-height: 1.75; }
/* an empty table cell keeps its line box with no prompt in the markup (docs/archive/rounds/FEATURES.md 2.3 item
   9): a zero width space before the empty paragraph, so the rows of an empty table stand at the
   text's height and the editor's hovered prompt draws on that line */
.ts-sheet .table .td > .para:empty::before { content: '\\200B'; }
/* the table's grid form (2.7.1, 2.7.2): merged cells and per cell rules */
.ts-sheet .table.grid { display: grid; grid-template-columns: var(--table-cols); }
.ts-sheet .table.grid > .tr { display: contents; }
/* a cell fills its track in both forms (the theme's .ts-sheet .table .td rule, sheet.css): its rule
   sits on the row's bottom edge and its fill covers the row, as in the a:tbl the export writes; the vertical alignment moves to the content */
/* the header's display weight draws with the ink rule, under a header row that holds text (docs/archive/rounds/POLISH.md item 3; B2's R8): the renderer writes has-text on such a row, and the editor's open session counts as text while its paragraph holds any */
.ts-sheet .table.grid > .tr.header.has-text .td, .ts-sheet.ts-editor .table.grid > .tr.header:has(.td.ts-editing .para:not(:empty)) .td { font-family: var(--display); font-weight: 500; letter-spacing: -0.01em; }

/* ---- the render surface: one visible slide, the sheet filling the viewport in present mode ---- */
.ts-render-surface { margin: 0; background: var(--paper); overflow: hidden; }
.ts-render-surface .ts-sheet.ts-present { position: absolute; left: -1px; top: -1px; border-color: transparent; box-shadow: none; }
`;var f="[data-dither][data-dither-key]",k="picture-dither",v="ts-dither-frame";function y(e){if(e===null||e===void 0||e==="")return;let t=e.split(",").map((o)=>Number(o));if(t.length!==4||t.some((o)=>!Number.isFinite(o)))return;let[s,a,i,n]=t;return{left:s,right:a,top:i,bottom:n}}function S(e){if(!e)return;let s=/object-position:\s*([^;]+)/.exec(e)?.[1]?.trim();return s===void 0||s===""||s==="center"?void 0:s}function A(e){if(!e)return;let t={},s=/brightness\(([-\d.]+)\)/.exec(e),a=/contrast\(([-\d.]+)\)/.exec(e);if(s)t.brightness=Math.round((Number(s[1])-1)*1000)/1000;if(a)t.contrast=Math.round((Number(a[1])-1)*1000)/1000;return Object.keys(t).length===0?void 0:t}function E(e,t){let s=(h)=>{let l=Number.parseFloat(h.style.width),r=Number.parseFloat(h.style.height);return Number.isFinite(l)&&Number.isFinite(r)&&l>0&&r>0?[l,r]:null},a=s(e);if(a)return a;let i=e.parentElement;if(i){let h=s(i);if(h)return h}let n=Number(t.getAttribute("width")),o=Number(t.getAttribute("height"));if(n>0&&o>0)return[n,o];return[1600,900]}function D(e){if(!(e instanceof HTMLElement))return null;let t=Ot({dither:T(e.getAttribute("data-dither"))}),s=e.getAttribute("data-dither-key"),a=e.getAttribute("data-dither-state");if(t===void 0||s===null||a!=="variant"&&a!=="live")return null;let i=e.querySelector("img.picture-img, img.shot");if(i===null)return null;let n=i.parentElement??e,o=n.querySelector(`:scope > canvas.${k}`),h=e.getAttribute("data-dither-source")??i.getAttribute("data-light")??i.src,l=y(e.getAttribute("data-trim")??n.getAttribute("data-trim")),r=S(i.getAttribute("style")),d=A(i.getAttribute("style")),u=E(e,i);return{root:e,blockId:j(e),img:i,frame:n,canvas:o,dither:t,key:s,state:a,source:h,...l!==void 0?{trim:l}:{},...r!==void 0?{position:r}:{},...d!==void 0?{adjust:d}:{},box:u}}function T(e){if(e===null)return;try{return JSON.parse(e)}catch{return}}function z(e,t){let s=Qe(t),a=[Math.max(1,Math.round(e.box[0]/s.cell)),Math.max(1,Math.round(e.box[1]/s.cell))],i=s.tone==="original"||s.strength<1;return{key:JSON.stringify([e.source,a,e.trim??null,e.position??"center",s.channel,s.invert,s.minFilter,s.blur,i]),source:e.img.currentSrc===e.source||e.img.src===e.source?e.img:e.source,screen:a,...e.trim!==void 0?{trim:e.trim}:{},...e.position!==void 0?{position:e.position}:{},channel:s.channel,invert:s.invert,minFilter:s.minFilter,blur:s.blur,color:i}}function R(e){if(e.canvas!==null)return e.canvas;let t=e.root.ownerDocument.createElement("canvas");return t.className=k,t.hidden=!0,t.setAttribute("aria-hidden","true"),e.frame.appendChild(t),e.canvas=t,t}var b=new WeakMap,M=new WeakMap,C=new WeakSet;function H(e){let t=b.get(e);if(t===void 0)t={baseKey:null,prepared:null,lastId:0,drawn:null,inFlight:!1,queued:null},b.set(e,t);return t}function I(e,t){if(e.width!==t.width)e.width=t.width;if(e.height!==t.height)e.height=t.height;let s=e.getContext("2d");if(s===null)return!1;if(s.clearRect(0,0,e.width,e.height),typeof ImageData<"u"&&t.image instanceof ImageData)s.putImageData(t.image,0,0);else if(s.drawImage(t.image,0,0),"close"in t.image&&typeof t.image.close==="function")t.image.close();return!0}async function w(e,t,s,a={}){let i=D(e);if(i===null)return;if(a.blockIds!==void 0&&(i.blockId===null||!a.blockIds.has(i.blockId)))return;let n=M.get(i.root),o=n??i.dither;if(!(n!==void 0||i.state==="live")||C.has(i.root)){if(i.canvas!==null)i.canvas.hidden=!0;return}let l=R(i),r=H(l),d=async()=>{let u=x(),p=z(i,o);if(r.baseKey!==p.key||r.prepared===null){if(r.baseKey!==null&&r.baseKey!==p.key)t.release(r.baseKey);r.baseKey=p.key,r.prepared=t.prepare(p)}try{await r.prepared}catch{r.prepared=null;return}r.lastId+=1;let g=r.lastId,c=await t.frame({key:p.key,id:g,dither:o,theme:s,...i.adjust!==void 0?{adjust:i.adjust}:{}});if(c===null||g!==r.lastId)return;if(!I(l,c))return;l.hidden=!1,r.drawn=`${p.key}|${JSON.stringify(o)}|${s}`,a.onFrame?.(i,c);let m=x();i.root.dispatchEvent(new CustomEvent(v,{bubbles:!0,detail:{blockId:i.blockId,requestedAt:u,drawnAt:m,ms:m-u,hostMs:c.ms,litFraction:c.litFraction,preview:n!==void 0}}))};if(r.inFlight){r.queued=()=>void w(e,t,s,a);return}r.inFlight=!0;try{await d()}finally{r.inFlight=!1;let u=r.queued;r.queued=null,u?.()}}function yn(e,t,s,a={}){let i=[];if(e instanceof Element&&e.matches(f))i.push(e);return i.push(...e.querySelectorAll(f)),Promise.all(i.map((n)=>w(n,t,s,a))).then(()=>{return})}function j(e){return e.getAttribute("data-block")??e.closest(".free[data-free]")?.getAttribute("data-free")??null}function x(){return typeof performance<"u"?performance.now():Date.now()}var kn=`(function () {

var B4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
var Q = [0, 2, 3, 1];
function bayer8(r, c) { r = r % 8; c = c % 8; return B4[r % 4][c % 4] * 4 + Q[Math.floor(r / 4) * 2 + Math.floor(c / 4)]; }
function drawDither(canvas, dark) {
  var W = Math.max(8, Math.round(canvas.clientWidth / 2)), H = Math.max(8, Math.round(canvas.clientHeight / 2));
  if (!canvas.clientWidth) { W = 505; H = 110; }
  canvas.width = W; canvas.height = H;
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#070707' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = dark ? '#f2f2f0' : '#070707';
  for (var y = 0; y < H; y += 1) for (var x = 0; x < W; x += 1) { if (bayer8(y, x) / 64 < 1 - x / W) ctx.fillRect(x, y, 1, 1); }
}
function drawAllDither(root, dark) {
  Array.prototype.forEach.call(root.querySelectorAll('canvas.dither'), function (c) { drawDither(c, dark); });
}

  var root = document.documentElement;
  var sheet = document.querySelector('.ts-sheet');
  var stage = document.querySelector('.ts-stage');
  var slides = Array.prototype.slice.call(stage.querySelectorAll('.slide'));
  var counter = stage.querySelector('.counter');
  var wrap = document.getElementById('ts-stagewrap');
  var i = 0, digits = '', digitTimer = null;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function storedTheme() { var t = load('gt-theme'); if (t === 'dark' || t === 'light') return t; t = load('gt-deck-theme'); if (t === 'dark' || t === 'light') return t; return 'dark'; }
  function isDark() { return root.getAttribute('data-theme') === 'dark'; }
  function applyTheme() {
    var dark = isDark();
    sheet.setAttribute('data-theme', dark ? 'dark' : 'light');
    Array.prototype.forEach.call(document.querySelectorAll('img[data-light], img[data-dark]'), function (img) {
      if (!img.getAttribute('data-light')) img.setAttribute('data-light', img.getAttribute('src'));
      if (!img.getAttribute('data-dark')) img.setAttribute('data-dark', img.getAttribute('src'));
      var want = dark ? img.getAttribute('data-dark') : img.getAttribute('data-light');
      if (want && img.getAttribute('src') !== want) img.setAttribute('src', want);
    });
    drawAllDither(stage, dark);
  }
  function setTheme(t, persist) { root.setAttribute('data-theme', t); if (persist) { store('gt-theme', t); store('gt-deck-theme', t); } applyTheme(); }
  function fit() {
    if (!wrap) return;
    var pad2 = window.innerWidth <= 900 ? 12 : 28;
    var s = Math.max(0.05, Math.min((wrap.clientWidth - pad2 * 2) / 1600, (wrap.clientHeight - pad2 * 2) / 900));
    var W = Math.round(1600 * s), H = Math.round(900 * s);
    sheet.style.width = W + 'px'; sheet.style.height = H + 'px';
    sheet.style.left = Math.round((wrap.clientWidth - W) / 2) - 1 + 'px'; sheet.style.top = Math.round((wrap.clientHeight - H) / 2) - 1 + 'px';
    stage.style.transform = 'scale(' + (W / 1600) + ')';
  }
  function show(n, opts) {
    opts = opts || {};
    n = Math.max(0, Math.min(slides.length - 1, n));
    slides.forEach(function (s, k) { s.classList.toggle('is-on', k === n); });
    stage.classList.toggle('is-title-slide', !!slides[n] && slides[n].getAttribute('data-kind') === 'title');
    i = n;
    if (counter) { var own = slides[n] ? slides[n].getAttribute('data-counter') : null; counter.textContent = own !== null ? own : pad(n + 1) + ' / ' + pad(slides.length); }
    document.title = 'GT Brand deck, ' + (n + 1) + ' of ' + slides.length;
    if (opts.hash !== false) {
      try { history.replaceState(null, '', '#' + (n + 1)); } catch (e) {}
      if (window.parent !== window) { try { window.parent.postMessage({ type: 'gt-deck-slide', n: n + 1 }, location.origin); } catch (e) {} }
    }
    drawAllDither(slides[n], isDark());
  }
  function keywordIndex(h) {
    if (h === 'next') return Math.min(slides.length - 1, i + 1);
    if (h === 'previous') return Math.max(0, i - 1);
    if (h === 'first') return 0;
    if (h === 'last') return slides.length - 1;
    return -1;
  }
  function fromHash() {
    var h = location.hash.replace(/^#/, '');
    if (h.indexOf('s/') === 0) { var id = decodeURIComponent(h.slice(2)); for (var k = 0; k < slides.length; k += 1) if (slides[k].getAttribute('data-slide') === id) return k; return 0; }
    var kw = keywordIndex(h); if (kw >= 0) return kw;
    var n = parseInt(h, 10); return isNaN(n) ? 0 : n - 1;
  }
  function isKeyword(h) { return h === 'next' || h === 'previous' || h === 'first' || h === 'last'; }
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (k >= '0' && k <= '9') { digits += k; clearTimeout(digitTimer); digitTimer = setTimeout(function () { digits = ''; }, 1500); return; }
    if (k === 'Enter' && digits) { var n = parseInt(digits, 10); digits = ''; show(n - 1); return; }
    if (k === 'ArrowRight' || k === ' ' || k === 'PageDown' || k === 'j' || k === 'l') { e.preventDefault(); show(i + 1); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'k' || k === 'h' || k === 'Backspace') { e.preventDefault(); show(i - 1); }
    else if (k === 'Home') show(0);
    else if (k === 'End') show(slides.length - 1);
    else if (k === 'd') setTheme(isDark() ? 'light' : 'dark', true);
  });
  if (wrap) wrap.addEventListener('click', function (e) { if (e.target.closest('a, button, input')) return; var r = sheet.getBoundingClientRect(); show(i + (e.clientX > r.left + r.width / 2 ? 1 : -1)); });
  window.addEventListener('storage', function (e) { if (e.key === 'gt-theme' && (e.newValue === 'dark' || e.newValue === 'light')) setTheme(e.newValue, false); });
  window.addEventListener('message', function (e) {
    var d = e && e.data;
    if (!d || d.type !== 'gt-theme' || (d.theme !== 'dark' && d.theme !== 'light') || e.origin !== location.origin) return;
    if (root.getAttribute('data-theme') !== d.theme) { root.setAttribute('data-theme', d.theme); store('gt-deck-theme', d.theme); applyTheme(); }
  });
  // a slide link (#s/<id>, #next, #previous, #first, #last):
  // a keyword resolves against the current slide and is rewritten to the numeric hash so the
  // same link fires again on the next click
  window.addEventListener('hashchange', function () { var h = location.hash.replace(/^#/, ''); show(fromHash(), { hash: isKeyword(h) }); });
  window.addEventListener('resize', fit);
  setTheme(storedTheme(), false);
  fit();
  show(fromHash(), { hash: false });
  window.addEventListener('load', function () { fit(); drawAllDither(stage, isDark()); });
})();`;function be(e,t,s,a){if(s<1||a<1||!jt(e,t))return"";return V(s,a,fe(e))}function wn(e,t,s,a,i){let n=xn(t),o=xe(e),h=i??o,l=a?new Set(a):void 0,r=[];return o.forEach((d,u)=>{if(l&&!l.has(d))return;let p=n.get(d),g=h.indexOf(d),c=g>=0?g+1:u+1;if(!p){r.push({slideId:d,n:c,rendered:{html:"",slots:{},rasters:[],warnings:[`${d}: listed in deck.json but no slide file`]}});return}r.push({slideId:d,n:c,rendered:Z(e,p,{...s,counter:be(e,p,g>=0?c:0,h.length),active:!1})})}),r}
export{$t,Nt,yn,kn,be,wn};
