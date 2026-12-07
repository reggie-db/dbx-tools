import{J,ot}from"./chunk-gdedc50a.js";import{ShaderMount as It,getShaderNoiseTexture as Bt}from"@paper-design/shaders";var Ue="MIT, Copyright 2026 Kevin Liu (Glyphfield; THIRD_PARTY_NOTICES.md)",ge={back:"u_colorA",mid:"u_colorB",front:"u_colorC"},Ie={strength:0.3,detail:3.2,frequency:5.5,amplitude:3.2,density:0.8,brightness:0.8,grain:32,rotation:70,speed:0.3};function Be(e){if(!Number.isFinite(e)||e<=0)return 0;return Math.min(3,Math.sqrt(Math.min(1.5,e))*2.1)}function A(e,t,i,a,r,n,u){return{name:e,label:t,kind:"float",default:i,min:a,max:r,step:n,help:u}}function Oe(e,t){return[{name:"u_colorA",label:"Ground",kind:"color",default:"#070707"},{name:"u_colorB",label:"Middle",kind:"color",default:"#8a8f98"},{name:"u_colorC",label:"Highlight",kind:"color",default:"#f2f2f0"},A("u_strength","Strength",e.strength,0,2,0.01,"How strong the effect is."),A("u_detail","Detail",e.detail,0.5,8,0.1,"How fine the pattern is."),A("u_frequency","Frequency",e.frequency,0.2,10,0.1,"Repeats across the box."),A("u_amplitude","Amplitude",e.amplitude,0,8,0.1,"How far the form moves."),A("u_density","Density",e.density,0.1,2,0.05,"How much of the box it fills."),A("u_brightness","Brightness",e.brightness,0.1,2,0.05,"How light it is."),A("u_grain","Grain",e.grain,0,100,1,"Film grain, 0 to 100."),...t?[A("u_rotation","Rotation",e.rotation,0,360,1,"Degrees.")]:[],A("u_scale","Scale",1,0.1,4,0.01,"Zoom of the pattern.")]}function De(e){let t={...Ie,...e.tuning},i=`glyph:${e.slug}`,a=e.slug==="glyph-field";return{id:i,engine:"glyph",family:"glyph",shader:e.slug,timeScale:Be(t.speed),label:e.label,doc:e.doc,available:!0,credit:`Material: ${e.label.toLowerCase()}, Glyphfield`,license:Ue,uniforms:Oe(t,!a),presets:ot(i,ge),sizing:"pattern",noiseTexture:!1,imageMask:!1,imageSource:!1,palette:ge,category:e.category,still:!1,featuredPreset:e.featuredPreset}}var Ne=[{slug:"liquid-glass",label:"Liquid glass",doc:"Glass bodies that merge and bend the colours behind them, with coloured edges and soft contact shadows.",category:"metal",featuredPreset:"brand-blue"},{slug:"caustics",label:"Caustics",doc:"Shifting underwater light: a web of bright lines over a deep pool of colour.",category:"light",featuredPreset:"brand-blue"},{slug:"iridescent-foil",label:"Iridescent foil",doc:"Crumpled foil whose colour shifts with the angle of each crease, lit from the centre.",category:"metal",featuredPreset:"ink-paper"},{slug:"nebula",label:"Nebula",doc:"Glowing gas clouds, bright filaments, dark dust lanes and a sparse field of stars.",category:"light",featuredPreset:"brand-blue"},{slug:"silk-ribbons",label:"Silk ribbons",doc:"Overlapping satin ribbons with soft folds, a sliding sheen and cast shadows.",category:"gradient",featuredPreset:"ink-paper"},{slug:"spectral-bloom",label:"Spectral bloom",doc:"Soft currents of light that converge into one glowing field, with coloured fringes.",category:"light",featuredPreset:"brand-blue",tuning:{brightness:1.04,detail:3.2,frequency:4.2,grain:12,speed:0.26,strength:0.82}},{slug:"architectural-chrome",label:"Architectural chrome",doc:"Polished chrome shaped by dark reflection cards, narrow strip lights and slow movement.",category:"metal",featuredPreset:"ink-paper",tuning:{brightness:0.82,detail:4.8,frequency:4.2,grain:8,rotation:8,speed:0.12,strength:0.46}},{slug:"radiant-void",label:"Radiant void",doc:"A dark centre ringed by a glowing corona, with fine grain in the light.",category:"light",featuredPreset:"ink-paper"},{slug:"galactic-rings",label:"Galactic rings",doc:"Concentric rings that ripple outward with split colour edges and a few stars.",category:"light",featuredPreset:"brand-blue"},{slug:"chrome-glares",label:"Chrome glares",doc:"Folded chrome that catches moving light cards and long glares.",category:"metal",featuredPreset:"ink-paper"},{slug:"relief-gradient",label:"Relief gradient",doc:"A gradient pressed into soft ridges and lit from one side, like embossed paper.",category:"gradient",featuredPreset:"brand-blue"},{slug:"orbit-gradient",label:"Orbit gradient",doc:"Soft bodies of colour that orbit the centre and blend like tinted glass.",category:"gradient",featuredPreset:"brand-blue"},{slug:"soft-register",label:"Soft register",doc:"A two ink print on paper: halftone dots that drift slightly out of register.",category:"graphic",featuredPreset:"ink-paper"},{slug:"mesh-gradient",label:"Mesh gradient",doc:"Three colours as moving bodies with smooth seams, mixed in a perceptual colour space.",category:"gradient",featuredPreset:"brand-blue",tuning:{amplitude:1.8,brightness:0.86,density:0.72,detail:2.2,frequency:3.4,grain:14,speed:0.18,strength:0.28}},{slug:"grain-gradient",label:"Grain gradient",doc:"A slow gradient whose edges are broken by fine grain, like pigment on paper.",category:"gradient",featuredPreset:"brand-blue",tuning:{amplitude:2.6,brightness:0.92,density:0.9,detail:2.8,frequency:3.2,grain:42,speed:0.16,strength:0.34}},{slug:"dither-gradient",label:"Dither gradient",doc:"A three colour flow resolved through an 8 by 8 ordered dither.",category:"graphic",featuredPreset:"ink-paper",tuning:{amplitude:3.4,brightness:0.9,density:1.1,detail:3.6,frequency:5.8,grain:56,rotation:18,speed:0.24,strength:0.62}},{slug:"holo-cloth",label:"Holo cloth",doc:"A woven holographic textile with moving folds, thread highlights and foil colour.",category:"light",featuredPreset:"ink-paper",tuning:{amplitude:5.2,brightness:0.94,density:1.05,detail:6.2,frequency:7.2,grain:24,rotation:12,speed:0.22,strength:0.76}},{slug:"glyph-field",label:"Glyph field",doc:"A letter built from hundreds of small letters in Inter, turning in depth with a soft glow.",category:"graphic",featuredPreset:"ink-paper",tuning:{amplitude:4.8,brightness:0.88,density:1.28,detail:5.2,frequency:4.8,grain:22,speed:0.2,strength:0.58}}],he=Object.fromEntries(Ne.map((e)=>{let t=De(e);return[t.id,t]}));function D(e,t,i,a){return{id:e,family:"proto",label:t,doc:`${i} ${a} ${"Not ported: SPEC open question 9 (import Paper Shaders directly and port the Prototemplate direction engines as proto:* materials, or proxy Glyphfield) is Kevin’s decision."}`,available:!1,credit:`Material: ${t}, a Prototemplate direction`,license:"Kevin Liu’s own code (Prototemplate/src/lib/directions.ts)",uniforms:[],presets:[]}}var be=[D("proto:event-horizon","Event Horizon","The careers page horizon field shader: a ring with a glow and orbiting locale labels.","The Brand opener is its top arc, dithered (OPENERS.md)."),D("proto:chroma-flow","Chroma Flow","Doubled flow lines bending toward a central ellipse.","The Design system opener, dithered from the light render."),D("proto:glyph-rain","Glyph Rain","The production homepage hero engine: a falling character field.","The Website opener is its right half, dithered."),D("proto:lens-gate","Lens Gate","A wireframe sphere over horizontal rules.","The Documentation opener is the upper half of the sphere, dithered."),D("proto:singularity","Singularity","The horizon ring of the singularity dossier, label free on the 404 route.","The Status and plan opener is the ring’s left arc, dithered.")];var _e=["paper:liquid-metal","paper:gem-smoke","paper:god-rays","paper:mesh-gradient","paper:smoke-ring","paper:grain-gradient"],He="Material: {label}, Paper Shaders",$e="Apache-2.0, Copyright 2026 Paper (THIRD_PARTY_NOTICES.md)";function o(e,t,i,a,r,n=0.01,u){return{name:e,label:t,kind:"float",default:i,min:a,max:r,step:n,...u?{help:u}:{}}}function L(e,t,i,a,r,n){return{name:e,label:t,kind:"int",default:i,min:a,max:r,step:1,...n?{help:n}:{}}}function d(e,t,i,a){return{name:e,label:t,kind:"color",default:i,...a?{help:a}:{}}}function M(e,t,i,a){return{name:e,label:t,kind:"colors",default:i,maxCount:a,help:`Up to ${a} colors as a comma list of hex values.`}}function je(e,t,i,a){return{name:e,label:t,kind:"bool",default:i,...a?{help:a}:{}}}function F(e,t,i,a,r){return{name:e,label:t,kind:"enum",default:i,options:Object.entries(a).map(([n,u])=>({name:n,value:u})),...r?{help:r}:{}}}var ye={none:0,circle:1,daisy:2,diamond:3,metaballs:4},Ve={none:0,contain:1,cover:2};function y(e,t=1){return[F("u_fit","Fit",e==="object"?"contain":"none",Ve,"How the graphic fits the canvas."),o("u_scale","Scale",t,0.01,4,0.01,"Zoom of the graphic (0.01 to 4)."),o("u_rotation","Rotation",0,0,360,1,"Degrees."),o("u_offsetX","Offset X",0,-1,1,0.01),o("u_offsetY","Offset Y",0,-1,1,0.01),o("u_originX","Origin X",0.5,0,1,0.01),o("u_originY","Origin Y",0.5,0,1,0.01),o("u_worldWidth","World width",0,0,8192,1,"0 takes the canvas width."),o("u_worldHeight","World height",0,0,8192,1,"0 takes the canvas height.")]}function v(e){return{...e,still:e.still??!1,imageSource:e.imageSource??!1,engine:"paper",family:"paper",available:!0,credit:He.replace("{label}",e.label.toLowerCase()),license:$e,presets:ot(e.id,e.palette)}}var We={"paper:liquid-metal":v({id:"paper:liquid-metal",label:"Liquid metal",doc:"Chrome that flows over a shape or the whole box, with stripes that bend at the edges.",shader:"liquidMetal",sizing:"object",noiseTexture:!1,imageMask:!0,palette:{back:"u_colorBack",front:"u_colorTint"},category:"metal",featuredPreset:"diamond",uniforms:[d("u_colorBack","Ground","#aaaaac"),d("u_colorTint","Tint","#ffffff","Color burn over the metal."),o("u_repetition","Repetition",2,1,10,0.1,"Density of the stripes (1 to 10)."),o("u_softness","Softness",0.1,0,1,0.01,"0 a hard edge, 1 a smooth gradient."),o("u_shiftRed","Shift red",0.3,-1,1,0.01,"Red channel dispersion."),o("u_shiftBlue","Shift blue",0.3,-1,1,0.01,"Blue channel dispersion."),o("u_distortion","Distortion",0.07,0,1,0.01,"Noise over the stripes."),o("u_contour","Contour",0.4,0,1,0.01,"Distortion along the shape edge."),o("u_angle","Angle",70,0,360,1,"Direction of the stripe motion in degrees."),F("u_shape","Shape","diamond",ye,"The form the metal fills when no image is given."),...y("object",0.6)]}),"paper:gem-smoke":v({id:"paper:gem-smoke",label:"Gem smoke",doc:"Coloured smoke inside and around a glass shape, with its own glow and distortion.",shader:"gemSmoke",sizing:"object",noiseTexture:!1,imageMask:!0,palette:{back:"u_colorBack",colors:"u_colors",inner:"u_colorInner"},category:"fluid",featuredPreset:"brand-blue",uniforms:[d("u_colorBack","Ground","#f0efea"),M("u_colors","Smoke colors","#333333,#e7e6df",6),d("u_colorInner","Inner fill","#fafaf5","Mixed with the smoke inside the shape; #00000000 is none."),o("u_innerDistortion","Inner distortion",0.8,0,1),o("u_outerDistortion","Outer distortion",0.6,0,1),o("u_outerGlow","Outer glow",0.55,0,1),o("u_innerGlow","Inner glow",1,0,1),o("u_offset","Offset",0,-1,1,0.01,"Vertical offset of the smoke inside the shape."),o("u_angle","Angle",0,0,360,1,"Smoke direction in degrees."),o("u_size","Size",0.8,0,1,0.01,"Size of the smoke relative to the shape box."),F("u_shape","Shape","diamond",ye),...y("object",0.6)]}),"paper:smoke-ring":v({id:"paper:smoke-ring",label:"Smoke ring",doc:"A smoky ring of several colours, shaped by layers of noise.",shader:"smokeRing",sizing:"object",noiseTexture:!0,imageMask:!1,palette:{back:"u_colorBack",colors:"u_colors"},category:"fluid",uniforms:[d("u_colorBack","Ground","#000000"),M("u_colors","Ring colors","#ffffff",10),o("u_noiseScale","Noise scale",3,0.01,5,0.01),o("u_thickness","Thickness",0.65,0,1),o("u_radius","Radius",0.25,0,1),o("u_innerShape","Inner shape",0.7,0,4,0.01),L("u_noiseIterations","Noise iterations",8,1,8,"More layers, more detail (1 to 8)."),...y("object",0.8)]}),"paper:god-rays":v({id:"paper:god-rays",label:"God rays",doc:"A fan of light rays from one point, with a soft bloom.",shader:"godRays",sizing:"object",noiseTexture:!0,imageMask:!1,palette:{back:"u_colorBack",colors:"u_colors",front:"u_colorBloom"},category:"light",uniforms:[d("u_colorBack","Ground","#000000"),d("u_colorBloom","Bloom","#0000ff"),M("u_colors","Ray colors","#a600ff6e,#6200fff0,#ffffff,#33fff5",10),o("u_spotty","Spotty",0.3,0,1),o("u_midSize","Mid size",0.2,0,1),o("u_midIntensity","Mid intensity",0.4,0,1),o("u_density","Density",0.3,0,1),o("u_intensity","Intensity",0.8,0,1),o("u_bloom","Bloom amount",0.4,0,1),...y("object",1)]}),"paper:mesh-gradient":v({id:"paper:mesh-gradient",label:"Mesh gradient",doc:"Colour spots that drift along their own paths and warp into each other.",shader:"meshGradient",sizing:"object",noiseTexture:!1,imageMask:!1,palette:{colors:"u_colors"},category:"gradient",uniforms:[M("u_colors","Colors","#e0eaff,#241d9a,#f75092,#9f50d3",10),o("u_distortion","Distortion",0.8,0,1),o("u_swirl","Swirl",0.1,0,1),o("u_grainMixer","Grain mixer",0,0,1),o("u_grainOverlay","Grain overlay",0,0,1),...y("object",1)]}),"paper:simplex-noise":v({id:"paper:simplex-noise",label:"Simplex noise",doc:"A gradient of several colours bent into smooth moving curves, stepped or soft.",shader:"simplexNoise",sizing:"pattern",noiseTexture:!1,imageMask:!1,palette:{colors:"u_colors"},category:"gradient",uniforms:[M("u_colors","Colors","#4449cf,#ffd1e0,#f94446,#ffd36b,#ffffff",10),L("u_stepsPerColor","Steps per color",2,1,10),o("u_softness","Softness",0,0,1),...y("pattern",0.6)]}),"paper:swirl":v({id:"paper:swirl",label:"Swirl",doc:"Bands of colour twisted around a centre, with noise over the twist.",shader:"swirl",sizing:"object",noiseTexture:!1,imageMask:!1,palette:{back:"u_colorBack",colors:"u_colors"},category:"fluid",uniforms:[d("u_colorBack","Ground","#330000"),M("u_colors","Band colors","#ffd1d1,#ff8a8a,#660000",10),o("u_bandCount","Band count",4,0,15,1,"0 gives concentric ripples."),o("u_twist","Twist",0.1,0,1),o("u_center","Center",0.2,0,1),o("u_proportion","Proportion",0.5,0,1),o("u_softness","Softness",0,0,1),o("u_noiseFrequency","Noise frequency",0.4,0,1),o("u_noise","Noise",0.2,0,1),...y("object",1)]}),"paper:spiral":v({id:"paper:spiral",label:"Spiral",doc:"One spiral stroke on a ground, with a taper, a cap and noise.",shader:"spiral",sizing:"pattern",noiseTexture:!1,imageMask:!1,palette:{back:"u_colorBack",front:"u_colorFront"},category:"graphic",uniforms:[d("u_colorBack","Ground","#001429"),d("u_colorFront","Stroke","#79d1ff"),o("u_density","Density",1,0,1),o("u_distortion","Distortion",0,0,1),o("u_strokeWidth","Stroke width",0.5,0,1),o("u_strokeTaper","Stroke taper",0,0,1),o("u_strokeCap","Stroke cap",0,0,1),o("u_noise","Noise",0,0,1),o("u_noiseFrequency","Noise frequency",0,0,1),o("u_softness","Softness",0,0,1),...y("pattern",1)]}),"paper:grain-gradient":v({id:"paper:grain-gradient",label:"Grain gradient",doc:"A grainy gradient shaped as a wave, dots, tiles, corners, a ripple, a blob or a sphere.",shader:"grainGradient",sizing:"pattern",noiseTexture:!0,imageMask:!1,palette:{back:"u_colorBack",colors:"u_colors"},category:"gradient",uniforms:[d("u_colorBack","Ground","#000000"),M("u_colors","Colors","#7300ff,#eba8ff,#00bfff,#2a00ff",10),o("u_softness","Softness",0.5,0,1),o("u_intensity","Intensity",0.5,0,1),o("u_noise","Noise",0.25,0,1),F("u_shape","Shape","corners",{wave:1,dots:2,truchet:3,corners:4,ripple:5,blob:6,sphere:7}),...y("pattern",1)]}),"paper:dithering":v({id:"paper:dithering",label:"Dithering",doc:"An ordered dither over a shape in two colours, at 2 by 2, 4 by 4 or 8 by 8.",shader:"dithering",sizing:"pattern",noiseTexture:!1,imageMask:!1,palette:{back:"u_colorBack",front:"u_colorFront"},category:"graphic",uniforms:[d("u_colorBack","Ground","#000000"),d("u_colorFront","Front","#00b2ff"),F("u_shape","Shape","sphere",{simplex:1,warp:2,dots:3,wave:4,ripple:5,swirl:6,sphere:7}),F("u_type","Type","4x4",{random:1,"2x2":2,"4x4":3,"8x8":4}),o("u_pxSize","Pixel size",2,1,20,1),...y("pattern",0.6)]}),"paper:static-radial-gradient":v({id:"paper:static-radial-gradient",label:"Static radial gradient",doc:"A still radial gradient with a movable centre, falloff, mixing and distortion.",shader:"staticRadialGradient",sizing:"object",noiseTexture:!1,imageMask:!1,palette:{back:"u_colorBack",colors:"u_colors"},category:"gradient",still:!0,uniforms:[d("u_colorBack","Ground","#000000"),M("u_colors","Colors","#00bbff,#00ffe1,#ffffff",10),o("u_radius","Radius",0.8,0,2),o("u_focalDistance","Focal distance",0.99,0,1),o("u_focalAngle","Focal angle",0,0,360,1),o("u_falloff","Falloff",0.24,-1,1),o("u_mixing","Mixing",0.5,0,1),o("u_distortion","Distortion",0,0,1),o("u_distortionShift","Distortion shift",0,-1,1),o("u_distortionFreq","Distortion frequency",12,0,20,0.1),o("u_grainMixer","Grain mixer",0,0,1),o("u_grainOverlay","Grain overlay",0,0,1),...y("object",1)]}),"paper:neuro-noise":v({id:"paper:neuro-noise",label:"Neuro noise",doc:"A glowing web of fluid lines and soft crossings in three colours.",shader:"neuroNoise",sizing:"pattern",noiseTexture:!1,imageMask:!1,palette:{back:"u_colorBack",front:"u_colorFront"},category:"light",uniforms:[d("u_colorFront","Front","#ffffff"),d("u_colorMid","Mid","#47a6ff"),d("u_colorBack","Ground","#000000"),o("u_brightness","Brightness",0.05,0,1),o("u_contrast","Contrast",0.3,0,1),...y("pattern",1)]}),"paper:metaballs":v({id:"paper:metaballs",label:"Metaballs",doc:"Up to twenty soft blobs that move around the centre and merge.",shader:"metaballs",sizing:"object",noiseTexture:!0,imageMask:!1,palette:{back:"u_colorBack",colors:"u_colors"},category:"fluid",uniforms:[d("u_colorBack","Ground","#000000"),M("u_colors","Colors","#6e33cc,#ff5500,#ffc105,#ffc800,#f585ff",8),L("u_count","Count",10,1,20),o("u_size","Size",0.83,0,1),...y("object",1)]}),"paper:waves":v({id:"paper:waves",label:"Waves",doc:"A still pattern of lines, from sharp zigzags to smooth waves, in two colours.",shader:"waves",sizing:"pattern",noiseTexture:!1,imageMask:!1,palette:{back:"u_colorBack",front:"u_colorFront"},category:"graphic",still:!0,uniforms:[d("u_colorFront","Front","#ffbb00"),d("u_colorBack","Ground","#000000"),o("u_shape","Shape",0,0,3,0.01,"0 zigzag, 1 sine, 2 to 3 irregular; fractions morph."),o("u_frequency","Frequency",0.5,0,2),o("u_amplitude","Amplitude",0.5,0,1),o("u_spacing","Spacing",1.2,0,2),o("u_proportion","Proportion",0.1,0,1),o("u_softness","Softness",0,0,1),...y("pattern",0.6)]}),"paper:dot-grid":v({id:"paper:dot-grid",label:"Dot grid",doc:"A still grid of circles, diamonds, squares or triangles with a fill and a stroke.",shader:"dotGrid",sizing:"pattern",noiseTexture:!1,imageMask:!1,palette:{back:"u_colorBack",front:"u_colorFill"},category:"graphic",still:!0,uniforms:[d("u_colorBack","Ground","#000000"),d("u_colorFill","Fill","#ffffff"),d("u_colorStroke","Stroke","#ffaa00"),o("u_dotSize","Dot size",2,0,100,0.5),o("u_gapX","Gap X",32,2,500,1),o("u_gapY","Gap Y",32,2,500,1),o("u_strokeWidth","Stroke width",0,0,50,0.5),o("u_sizeRange","Size range",0,0,1),o("u_opacityRange","Opacity range",0,0,1),F("u_shape","Shape","circle",{circle:0,diamond:1,square:2,triangle:3}),...y("pattern",1)]}),"paper:perlin-noise":v({id:"paper:perlin-noise",label:"Perlin noise",doc:"Moving noise in two colours, with controls for its detail and roughness.",shader:"perlinNoise",sizing:"pattern",noiseTexture:!1,imageMask:!1,palette:{back:"u_colorBack",front:"u_colorFront"},category:"fluid",uniforms:[d("u_colorFront","Front","#fccff7"),d("u_colorBack","Ground","#632ad5"),o("u_proportion","Proportion",0.35,0,1),o("u_softness","Softness",0.1,0,1),L("u_octaveCount","Octaves",1,1,8),o("u_persistence","Persistence",1,0.3,1),o("u_lacunarity","Lacunarity",1.5,1.5,10,0.1),...y("pattern",1)]}),"paper:static-mesh-gradient":v({id:"paper:static-mesh-gradient",label:"Static mesh gradient",doc:"A still mesh gradient: colour spots placed by a seed and warped by two waves.",shader:"staticMeshGradient",sizing:"object",noiseTexture:!1,imageMask:!1,palette:{colors:"u_colors"},category:"gradient",still:!0,uniforms:[M("u_colors","Colors","#ffad0a,#6200ff,#e2a3ff,#ff99fd",10),o("u_positions","Positions seed",2,0,100,1),o("u_waveX","Wave X",1,0,1),o("u_waveXShift","Wave X shift",0.6,0,1),o("u_waveY","Wave Y",1,0,1),o("u_waveYShift","Wave Y shift",0.21,0,1),o("u_mixing","Mixing",0.93,0,1),o("u_grainMixer","Grain mixer",0,0,1),o("u_grainOverlay","Grain overlay",0,0,1),...y("object",1)]}),"paper:warp":v({id:"paper:warp",label:"Warp",doc:"Colour bands warped by noise and swirls over checks, stripes or an edge.",shader:"warp",sizing:"pattern",noiseTexture:!0,imageMask:!1,palette:{ramp:"u_colors"},category:"fluid",uniforms:[M("u_colors","Colors","#121212,#9470ff,#121212,#8838ff",10),o("u_proportion","Proportion",0.45,0,1,0.01,"Where the colors meet; 0.5 shares the box."),o("u_softness","Softness",1,0,2,0.01,"0 a hard edge, 1 a smooth blend."),F("u_shape","Shape","checks",{checks:0,stripes:1,edge:2}),o("u_shapeScale","Shape scale",0.1,0,1),o("u_distortion","Distortion",0.25,0,1,0.01,"Noise over the bands."),o("u_swirl","Swirl",0.8,0,1),L("u_swirlIterations","Swirl passes",10,0,20,"Layers of swirl when Swirl is over 0."),...y("pattern",1)]}),"paper:water":v({id:"paper:water",label:"Water",doc:"Caustic light over a ground in one or two layers, with slow waves under it.",shader:"water",sizing:"object",noiseTexture:!1,imageMask:!1,imageSource:!0,palette:{back:"u_colorBack",front:"u_colorHighlight"},category:"fluid",uniforms:[d("u_colorBack","Ground","#909090"),d("u_colorHighlight","Highlight","#ffffff"),o("u_highlights","Highlights",0.4,0,1,0.01,"Light drawn along the caustics."),o("u_layering","Layering",0.5,0,1,0.01,"A second layer of caustics."),o("u_edges","Edges",0.8,0,1,0.01,"Caustics near the edges of the box."),o("u_waves","Waves",0.3,0,1,0.01,"Slow waves under the caustics."),o("u_caustic","Caustic",0.1,0,1,0.01,"How far the caustics bend the ground."),o("u_size","Size",1,0.01,7,0.01,"Size of the pattern."),...y("object",0.8)]}),"paper:voronoi":v({id:"paper:voronoi",label:"Voronoi",doc:"Cells that drift and divide, with gaps between them and a glow inside each.",shader:"voronoi",sizing:"pattern",noiseTexture:!0,imageMask:!1,palette:{back:"u_colorGap",colors:"u_colors",front:"u_colorGlow"},category:"graphic",uniforms:[M("u_colors","Cell colors","#ff8247,#ffe53d",5),L("u_stepsPerColor","Steps per color",3,1,3),d("u_colorGlow","Glow","#ffffff"),d("u_colorGap","Gap","#2e0000"),o("u_distortion","Distortion",0.4,0,0.5,0.01,"How far the cell centres move."),o("u_gap","Gap width",0.04,0,0.1,0.001),o("u_glow","Glow amount",0,0,1,0.01,"The shadow inside each cell."),...y("pattern",0.5)]}),"paper:color-panels":v({id:"paper:color-panels",label:"Color panels",doc:"See-through panels of colour that turn around a central axis.",shader:"colorPanels",sizing:"object",noiseTexture:!1,imageMask:!1,palette:{back:"u_colorBack",colors:"u_colors"},category:"gradient",uniforms:[d("u_colorBack","Ground","#000000"),M("u_colors","Panel colors","#ff9d00,#fd4f30,#809bff,#6d2eff,#333aff,#f15cff,#ffd557",7),o("u_density","Density",3,0.25,7,0.01,"The angle between two panels."),o("u_angle1","Skew 1",0,-1,1),o("u_angle2","Skew 2",0,-1,1),o("u_length","Length",1.1,0,3,0.01,"Panel length against the box height."),je("u_edges","Edges",0,"Light along the panel edges."),o("u_blur","Blur",0,0,0.5,0.01,"Side blur; 0 keeps the edges sharp."),o("u_fadeIn","Fade in",1,0,1,0.01,"Transparency near the axis."),o("u_fadeOut","Fade out",0.3,0,1,0.01,"Transparency near the viewer."),o("u_gradient","Gradient",0,0,1,0.01,"0 a solid panel, 1 a gradient across it."),...y("object",0.8)]}),"paper:pulsing-border":v({id:"paper:pulsing-border",label:"Pulsing border",doc:"Glowing spots of colour that run along the edge of the box and pulse.",shader:"pulsingBorder",sizing:"object",noiseTexture:!0,imageMask:!1,palette:{back:"u_colorBack",colors:"u_colors"},category:"light",uniforms:[d("u_colorBack","Ground","#000000"),M("u_colors","Colors","#0dc1fd,#d915ef,#ff3f2ecc",5),o("u_roundness","Roundness",0.25,0,1,0.01,"The corner radius of the border."),o("u_thickness","Thickness",0.1,0,1),o("u_softness","Softness",0.75,0,1,0.01,"0 a hard edge, 1 a smooth glow."),o("u_marginLeft","Margin left",0,0,1),o("u_marginRight","Margin right",0,0,1),o("u_marginTop","Margin top",0,0,1),o("u_marginBottom","Margin bottom",0,0,1),F("u_aspectRatio","Aspect ratio","auto",{auto:0,square:1}),o("u_intensity","Intensity",0.2,0,1,0.01,"The thickness of each spot."),o("u_bloom","Bloom",0.25,0,1,0.01,"0 plain blending, 1 added light."),L("u_spots","Spots",5,1,20,"Spots per color."),o("u_spotSize","Spot size",0.5,0,1),o("u_pulse","Pulse",0.25,0,1),o("u_smoke","Smoke",0.3,0,1,0.01,"A noisy glow past the border."),o("u_smokeSize","Smoke size",0.6,0,1),...y("object",0.6)]}),"paper:dot-orbit":v({id:"paper:dot-orbit",label:"Dot orbit",doc:"A grid of dots, each circling its own cell, in steps between up to ten colours.",shader:"dotOrbit",sizing:"pattern",noiseTexture:!0,imageMask:!1,palette:{back:"u_colorBack",colors:"u_colors"},category:"gradient",uniforms:[d("u_colorBack","Ground","#000000"),M("u_colors","Colors","#ffc96b,#ff6200,#ff2f00,#421100,#1a0000",10),L("u_stepsPerColor","Steps per color",4,1,4),o("u_size","Size",1,0,1,0.01,"Dot radius against its cell."),o("u_sizeRange","Size range",0,0,1,0.01,"0 every dot one size; higher varies them."),o("u_spreading","Spreading",1,0,1,0.01,"How far each dot moves from its cell centre."),...y("pattern",1)]})},W={...We,...he},ee=Object.keys(W),Ye=["paper:perlin-noise","paper:simplex-noise","paper:waves"],ve=["paper:spiral","paper:dot-grid"],Jt=[..._e.filter((e)=>(e in W)),...ee.filter((e)=>!_e.includes(e)&&!Ye.includes(e)&&!ve.includes(e)),...ve.filter((e)=>(e in W))];function xe(e,t){if(t===J)return e;return{...e,presets:ot(e.id,e.palette,t)}}function te(e){let t=W[e];if(t===void 0){if(be.find((a)=>a.id===e)!==void 0)throw RangeError(`${e} is a Prototemplate direction engine and is not ported (SPEC open question 9); available: ${ee.join(", ")}`);throw RangeError(`Unknown material "${e}"; available: ${ee.join(", ")}`)}return t}function oe(e){let t=Number.parseInt(e.replace("#","").slice(0,6),16);return[(t>>16&255)/255,(t>>8&255)/255,(t&255)/255]}function re(e){return e<=0.04045?e/12.92:((e+0.055)/1.055)**2.4}function Xe([e,t,i]){return[re(e),re(t),re(i)]}function Je([e,t,i]){let a=Math.cbrt(0.4122214708*e+0.5363325363*t+0.0514459929*i),r=Math.cbrt(0.2119034982*e+0.6806995451*t+0.1073969566*i),n=Math.cbrt(0.0883024619*e+0.2817188376*t+0.6299787005*i);return[0.2104542553*a+0.793617785*r-0.0040720468*n,1.9779984951*a-2.428592205*r+0.4505937099*n,0.0259040371*a+0.7827717662*r-0.808675766*n]}function we(e){let t=Xe(oe(e));return{lab:Je(t),linear:t}}function Se(e,t,i){let a=(s,w)=>{if(e.width!==s)e.width=s;if(e.height!==w)e.height=w};if(t.kind==="canvas2d"){let s=e.getContext("2d",{alpha:!1});if(s===null)throw Error("Canvas 2D is unavailable");let w=(c,x)=>`rgb(${Math.round(c[0]*255)} ${Math.round(c[1]*255)} ${Math.round(c[2]*255)} / ${Math.max(0,Math.min(1,x))})`,h=(c,x,k)=>{let S=Math.max(0,Math.min(1,k));return[c[0]+(x[0]-c[0])*S,c[1]+(x[1]-c[1])*S,c[2]+(x[2]-c[2])*S]},T=(c,x)=>{let k=Math.hypot(c,x),S=k>0.45&&k<0.88,U=c>0.18&&Math.abs(x)<0.32,p=c>0.08&&c<0.82&&x>-0.08&&x<0.18;return S&&!U||p},B=32,N="filter"in s;return{draw:(c)=>{a(c.width,c.height);let x=c.height/900,k=c.width/x,S=900,[U,p,E]=[c.colors[0].srgb,c.colors[1].srgb,c.colors[2].srgb],R=c.time;if(s.setTransform(x,0,0,x,0,0),s.globalCompositeOperation="source-over",s.globalAlpha=1,N)s.filter="none";let q=s.createRadialGradient(k*0.5,S*0.5,0,k*0.5,S*0.5,Math.hypot(k,S)*0.55);q.addColorStop(0,w(h(U,p,0.14),1)),q.addColorStop(1,w(h(U,[0,0,0],0.35),1)),s.fillStyle=q,s.fillRect(0,0,k,S);let le=Math.min(7,c.detail),H=Math.round(34+le*3.2),ce=Math.round(22+le*2.2),j=Math.min(k,S)*(0.72+c.amplitude*0.025)*c.scale,ue=Math.sin(R*0.46)*(0.18+c.strength*0.09),de=Math.cos(ue),fe=Math.sin(ue),K=[];for(let b=0;b<ce;b+=1)for(let C=0;C<H;C+=1){let G=C/(H-1)*2-1,z=b/(ce-1)*2-1,I=(b*83+C*37)%101,qe=I/100<=Math.min(1,0.42+c.density*0.68);if(!T(G,z)||!qe)continue;let me=Math.sin(G*c.frequency+R*1.2)*Math.cos(z*(c.frequency*0.7)-R*0.82)*(0.12+c.strength*0.18)+Math.sin((G+z)*c.detail+I)*0.035,ze=G*de+me*fe,Z=-G*fe+me*de,Q=1/(1.8-Z*0.42),V=Math.max(0,Math.min(1,0.5+Z*0.75)),Le=h(p,E,V*V);K.push({color:h(U,Le,0.78+V*0.22),glyph:t.glyphs[(b*3+C)%t.glyphs.length]??"G",opacity:Math.min(1,(0.4+V*0.6)*c.brightness*1.3),size:Math.max(5.5,Math.min(14,j/H*1.05))*(0.78+Q*0.55),x:k*0.5+ze*j*Q,y:S*0.5+z*j*Q,z:Z})}K.sort((b,C)=>b.z-C.z),s.textAlign="center",s.textBaseline="middle",s.font=`500 ${B}px ${t.font}`;let pe=(b,C,G,z)=>{let I=x*z/B;s.setTransform(I,0,0,I,C*x,G*x),s.fillText(b,0,0)};for(let b of K)s.fillStyle=w(b.color,b.opacity),pe(b.glyph,b.x,b.y,b.size);if(N)s.save(),s.setTransform(1,0,0,1,0,0),s.globalCompositeOperation="lighter",s.globalAlpha=Math.min(0.85,0.35+c.strength*0.4),s.filter=`blur(${Math.round(Math.max(4,j/H*0.9)*x)}px)`,s.drawImage(e,0,0),s.restore();let Fe=Math.round(28+c.grain*0.72);for(let b=0;b<Fe;b+=1){let C=b*29.17,G=(Math.sin(C*12.9898)*43758.5453%1+1)%1,z=(Math.sin(C*78.233)*15731.743%1+1)%1,I=Math.sin(R*0.3+C)*18;s.fillStyle=w(h(p,E,b%5/4),0.1+b%7*0.018),pe(t.glyphs[b%t.glyphs.length]??"G",G*k+I,z*S,5+b%4)}s.setTransform(1,0,0,1,0,0)},dispose:()=>{a(1,1)}}}let r=e.getContext("webgl2",{alpha:!1,antialias:!1,preserveDrawingBuffer:i});if(r===null)throw Error("WebGL2 is unavailable");let n=(s,w)=>{let h=r.createShader(s);if(h===null)throw Error("shader allocation failed");if(r.shaderSource(h,w),r.compileShader(h),!r.getShaderParameter(h,r.COMPILE_STATUS)){let T=r.getShaderInfoLog(h)?.trim()??"shader compilation failed";throw r.deleteShader(h),Error(T)}return h},u=n(r.VERTEX_SHADER,t.vertex),f=n(r.FRAGMENT_SHADER,t.fragment),l=r.createProgram();if(r.attachShader(l,u),r.attachShader(l,f),r.linkProgram(l),!r.getProgramParameter(l,r.LINK_STATUS)){let s=r.getProgramInfoLog(l)?.trim()??"program link failed";throw r.deleteProgram(l),r.deleteShader(u),r.deleteShader(f),Error(s)}let _=r.createBuffer();r.bindBuffer(r.ARRAY_BUFFER,_),r.bufferData(r.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),r.STATIC_DRAW),r.useProgram(l);let P=r.getAttribLocation(l,"a_position");r.enableVertexAttribArray(P),r.vertexAttribPointer(P,2,r.FLOAT,!1,0,0);let g=(s)=>r.getUniformLocation(l,s),m={resolution:g("u_resolution"),pointer:g("u_pointer"),time:g("u_time"),colorA:g("u_color_a"),colorB:g("u_color_b"),colorC:g("u_color_c"),labA:g("u_lab_a"),labB:g("u_lab_b"),labC:g("u_lab_c"),strength:g("u_strength"),detail:g("u_detail"),frequency:g("u_frequency"),grain:g("u_grain"),amplitude:g("u_amplitude"),density:g("u_density"),brightness:g("u_brightness"),rotation:g("u_rotation"),scale:g("u_scale")};return{draw:(s)=>{if(r.isContextLost())return;a(s.width,s.height),r.viewport(0,0,s.width,s.height),r.uniform2f(m.resolution,s.width,s.height),r.uniform2f(m.pointer,0.5,0.5),r.uniform1f(m.time,s.time);let[w,h,T]=s.colors;r.uniform3fv(m.colorA,w.linear),r.uniform3fv(m.colorB,h.linear),r.uniform3fv(m.colorC,T.linear),r.uniform3fv(m.labA,w.lab),r.uniform3fv(m.labB,h.lab),r.uniform3fv(m.labC,T.lab),r.uniform1f(m.strength,s.strength),r.uniform1f(m.detail,s.detail),r.uniform1f(m.frequency,s.frequency),r.uniform1f(m.grain,s.grain),r.uniform1f(m.amplitude,s.amplitude),r.uniform1f(m.density,s.density),r.uniform1f(m.brightness,s.brightness),r.uniform1f(m.rotation,s.rotation),r.uniform1f(m.scale,s.scale),r.drawArrays(r.TRIANGLES,0,6)},dispose:()=>{r.deleteBuffer(_),r.deleteProgram(l),r.deleteShader(u),r.deleteShader(f),r.getExtension("WEBGL_lose_context")?.loseContext()}}}var ke=`#version 300 es
in vec2 a_position;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;var Ke={"mesh-gradient":`
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.22;
  vec2 q = warp(p * 0.55, time * 0.6, 0.45 + u_strength * 1.0, 3) / 0.55;
  vec3 labs[6] = vec3[6](
    u_lab_a,
    u_lab_b,
    u_lab_c,
    mix(u_lab_a, u_lab_b, 0.6),
    u_lab_a,
    mix(u_lab_b, u_lab_c, 0.45)
  );
  // Soft-max of moving color bodies: distinct regions, smooth seams.
  float radius = 0.4 + u_amplitude * 0.05;
  float sharpness = 0.45 + u_frequency * 0.06;
  vec3 lab = vec3(0.0);
  float total = 0.0;
  for (int index = 0; index < 6; index++) {
    float seed = float(index);
    vec2 center = vec2(
      cos(time * (0.7 + seed * 0.13) + seed * 2.1),
      sin(time * (0.6 + seed * 0.11) + seed * 1.3)
    ) * vec2(1.2, 0.85);
    vec2 delta = q - center;
    float weight = exp(-dot(delta, delta) / (radius * radius) * sharpness);
    lab += labs[index] * weight;
    total += weight;
  }
  lab /= max(total, 1e-4);
  // Slight chroma lift keeps blended regions vivid instead of grey.
  lab.yz *= 1.18;
  writeColor(oklabToLinear(lab));
}`,"grain-gradient":`
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.2;
  vec2 q = warp(p * (0.4 + u_detail * 0.05), time, 0.6 + u_strength * 1.2, 4);
  float field = fbm(vec3(q * 0.8, time * 0.7), 4) * 1.9 + 0.5;
  field += sin((p.x * 0.6 + p.y) * (0.5 + u_frequency * 0.1) + time * 1.4) * 0.22;
  // Grain dithers the gradient position itself, giving speckled, tactile transitions.
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, u_resolution.y / 1000.0));
  float jitter = (hash12(cell) + hash12(cell + 71.3) - 1.0) * (0.05 + u_grain / 100.0 * 0.34);
  vec3 color = ramp(smoothstep(0.04, 0.96, field + jitter));
  writeColorWithGrain(color, u_grain * 0.45);
}`,"dither-gradient":`
void main() {
  float cellSize = mix(2.0, 9.0, clamp(u_grain / 100.0, 0.0, 1.0));
  vec2 cell = floor(referenceCoord() / cellSize);
  vec2 p = studioUvAt(referenceToFrag((cell + 0.5) * cellSize));
  float time = u_time * 0.3;
  vec2 q = warp(p * max(0.45, u_detail * 0.2), time, 0.4 + u_strength * 1.1, 3);
  float flow = 0.5 + 0.5 * sin((q.x + q.y * 0.38) * (0.6 + u_frequency * 0.22) + time);
  flow = mix(flow, fbm(vec3(q * 1.2, time * 0.5), 4) * 1.8 + 0.5, 0.4);
  float level = clamp(smoothstep(0.18, 0.95, flow), 0.0, 0.999) * 2.0;
  float index = floor(level) + step(bayer8(cell), fract(level));
  vec3 color = index < 0.5 ? u_color_a : index < 1.5 ? u_color_b : u_color_c;
  writeColorWithGrain(color, 0.0);
}`,"liquid-glass":`
float smoothUnion(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float glassField(vec2 p, float time) {
  float field = 10.0;
  for (int index = 0; index < 5; index++) {
    float seed = float(index);
    vec2 center = vec2(
      sin(time * (0.31 + seed * 0.07) + seed * 1.9) * (0.75 + seed * 0.12),
      cos(time * (0.27 + seed * 0.05) + seed * 2.7) * (0.45 + seed * 0.06)
    );
    float radius = 0.26 + 0.1 * sin(seed * 3.1) + u_amplitude * 0.02;
    field = smoothUnion(field, length(p - center) - radius, 0.32 + u_strength * 0.3);
  }
  return field;
}

vec3 backdrop(vec2 p) {
  float diagonal = 0.5 + 0.5 * sin(dot(p, vec2(0.55, 0.85)) * (0.9 + u_frequency * 0.1));
  vec3 color = ramp(diagonal * 0.8 + 0.1);
  vec2 grid = abs(fract(p * (2.5 + u_density)) - 0.5);
  float lines = 1.0 - smoothstep(0.0, 0.02, min(grid.x, grid.y));
  return color + lines * u_color_c * 0.18;
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.35;
  float distance0 = glassField(p, time);
  float epsilon = 0.004;
  vec2 gradient = vec2(glassField(p + vec2(epsilon, 0.0), time) - distance0, glassField(p + vec2(0.0, epsilon), time) - distance0) / epsilon;
  float inside = 1.0 - aastep(0.0, distance0);
  float depth = clamp(-distance0 * 3.0, 0.0, 1.0);
  vec3 normal = normalize(vec3(-gradient * (1.0 - depth * 0.85), 0.35 + depth));
  // Refraction bends the backdrop through the glass; each channel bends a little differently.
  vec2 bend = normal.xy * (0.18 + u_strength * 0.12);
  vec3 refracted = vec3(backdrop(p + bend * 1.06).r, backdrop(p + bend).g, backdrop(p + bend * 0.94).b);
  float fresnel = pow(1.0 - normal.z, 3.0);
  vec3 light = normalize(vec3(-0.5, 0.7, 0.6));
  float specular = pow(max(dot(reflect(-light, normal), vec3(0.0, 0.0, 1.0)), 0.0), 60.0);
  vec3 glass = refracted * 1.05 + fresnel * mix(vec3(1.0), u_color_c, 0.3) * 0.55 + specular * 1.6;
  float shadow = exp(-max(glassField(p + vec2(0.05, 0.07), time), 0.0) * 9.0) * (1.0 - inside) * 0.35;
  vec3 color = mix(backdrop(p) * (1.0 - shadow), glass, inside);
  writeColor(color);
}`,caustics:`
float causticLayer(vec2 p, float time) {
  vec2 q = warp(p, time, 0.55 + u_strength * 0.5, 3);
  float n = gnoise(vec3(q * 1.6, time * 0.6));
  return pow(1.0 - abs(n), 7.0 + u_density * 3.0);
}

void main() {
  vec2 p = studioUv() * (0.9 + u_detail * 0.08);
  float time = u_time * 0.35;
  float spread = 0.012 + u_amplitude * 0.002;
  vec3 caustic = vec3(
    causticLayer(p + vec2(spread, 0.0), time),
    causticLayer(p, time),
    causticLayer(p - vec2(spread, 0.0), time)
  );
  caustic += vec3(causticLayer(p * 1.9 + 7.0, time * 1.3)) * 0.45;
  float depth = 0.5 + 0.5 * sin(dot(p, vec2(0.3, 0.9)) * 0.8 + fbm(vec3(p * 0.4, time * 0.3), 3) * 1.6);
  vec3 water = mixLab(u_lab_a, u_lab_b, 0.25 + depth * 0.55);
  vec3 color = water + caustic * mix(u_color_c, vec3(1.0), 0.35) * (0.9 + u_strength * 0.6);
  writeColor(color);
}`,"iridescent-foil":`
float creases(vec2 p, float time) {
  float height = 0.0;
  float amplitude = 0.6;
  for (int index = 0; index < 3; index++) {
    height += amplitude * (1.0 - abs(gnoise(vec3(p, time * 0.15 + float(index) * 3.1))));
    p = OCTAVE * p * 1.05 + 4.7;
    amplitude *= 0.45;
  }
  return height;
}

void main() {
  vec2 p = studioUv() * (0.42 + u_detail * 0.04);
  float time = u_time * 0.4;
  float epsilon = 0.003;
  float height = creases(p, time);
  vec2 slope = vec2(creases(p + vec2(epsilon, 0.0), time) - height, creases(p + vec2(0.0, epsilon), time) - height) / epsilon;
  vec3 normal = normalize(vec3(-slope * (0.16 + u_amplitude * 0.025), 1.0));
  vec2 pointer = (u_pointer * 2.0 - 1.0) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec3 light = normalize(vec3(pointer * 0.6 + vec2(-0.3, 0.4), 1.0));
  float facing = max(normal.z, 0.0);
  // Thin-film interference: hue follows viewing angle and local film thickness.
  float thickness = height * (0.6 + u_strength * 0.8) + (1.0 - facing) * (1.6 + u_frequency * 0.12);
  vec3 film = mix(ramp(fract(thickness * 0.8)), spectrum(thickness * 1.5 + time * 0.04), 0.28 + u_strength * 0.25);
  float diffuse = max(dot(normal, light), 0.0);
  float specular = pow(max(dot(reflect(-light, normal), vec3(0.0, 0.0, 1.0)), 0.0), 48.0);
  vec3 color = film * (0.06 + diffuse * diffuse * 1.15) + specular * mix(vec3(1.0), u_color_c, 0.2) * 1.8;
  writeColor(color);
}`,nebula:`
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.08;
  vec2 q = warp(p * 0.45, time, 1.0 + u_strength * 0.9, 5);
  float gas = fbm(vec3(q * 1.1, time * 0.5), 5) * 1.7 + 0.5;
  float cloud = smoothstep(0.42, 1.05, gas);
  float filaments = pow(1.0 - abs(fbm(vec3(q * 2.6 + 3.0, time * 0.7), 4)), 9.0);
  float dust = smoothstep(0.42, 0.8, fbm(vec3(q * 1.9 - 5.0, time * 0.4), 4) * 1.7 + 0.5);
  vec3 emission = ramp(clamp(0.2 + gas * 0.75, 0.0, 1.0)) * cloud * cloud * (1.1 + u_density * 0.6);
  emission += mix(u_color_c, vec3(1.0), 0.3) * filaments * cloud * (0.8 + u_strength * 0.8);
  emission *= 1.0 - dust * 0.85;
  vec3 color = u_color_a * 0.25 + emission;
  vec2 star = floor(referenceCoord() / 1.6);
  float brightness = hash12(star);
  float twinkle = 0.65 + 0.35 * sin(u_time * 2.0 + brightness * 40.0);
  color += step(0.9975, brightness) * twinkle * mix(vec3(1.0), u_color_c, 0.3) * (1.0 - dust * 0.8);
  writeColor(color);
}`,"silk-ribbons":`
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.25;
  vec3 color = u_color_a * 0.55;
  for (int index = 0; index < 4; index++) {
    float seed = float(index);
    float phase = p.x * (0.7 + seed * 0.14 + u_frequency * 0.04) + time * (0.6 + seed * 0.15) + seed * 1.7;
    float center = sin(phase) * (0.32 + u_amplitude * 0.04) + (seed - 1.5) * 0.38 + sin(phase * 0.47 + seed) * 0.22;
    float width = 0.22 + 0.08 * sin(phase * 0.8 + seed * 2.0) + u_density * 0.06;
    float across = (p.y - center) / width;
    float coverage = 1.0 - aastep(1.0, abs(across));
    // Satin: a broad soft fold plus a narrow sheen that slides as the ribbon twists.
    float twist = sin(phase * 1.3 + seed * 2.3);
    float fold = 0.55 + 0.45 * cos((across - twist * 0.4) * 1.6);
    float sheen = exp(-pow((across - twist * 0.6) * (3.5 - u_strength), 2.0));
    vec3 fabric = ramp(0.3 + seed * 0.17);
    vec3 ribbon = fabric * (0.3 + fold * 0.7) + mix(u_color_c, vec3(1.0), 0.35) * sheen * (0.35 + u_strength * 0.6);
    float shadow = exp(-max(0.0, abs(across) - 1.0) * 4.0) * 0.4;
    color *= 1.0 - shadow * (1.0 - coverage);
    color = mix(color, ribbon, coverage * 0.94);
  }
  writeColor(color);
}`,"spectral-bloom":`
float currents(vec2 p, float time) {
  vec2 q = p;
  for (int index = 0; index < 3; index++) {
    float seed = float(index);
    q += vec2(
      sin(q.y * (1.1 + seed * 0.35) + time * (0.5 + seed * 0.15) + seed),
      cos(q.x * (1.3 + seed * 0.3) - time * (0.4 + seed * 0.1) + seed * 2.0)
    ) * (0.22 + u_strength * 0.18) / (1.0 + seed);
  }
  float drift = fbm(vec3(q * (0.55 + u_detail * 0.07), time * 0.25), 4);
  return sin((q.x * 0.8 + q.y) * (0.9 + u_frequency * 0.12) + drift * 2.6);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.5;
  float dispersion = 0.016 + u_amplitude * 0.004;
  vec3 ribbons = vec3(currents(p + vec2(dispersion, 0.0), time), currents(p, time), currents(p - vec2(dispersion, 0.0), time));
  float width = 5.0 + u_density * 7.0;
  vec3 channelCore = exp(-ribbons * ribbons * width);
  float core = channelCore.g;
  float body = exp(-abs(ribbons.g) * 2.1);

  vec3 color = u_color_a * (0.55 + 0.45 * exp(-dot(p, p) * 0.18));
  color += u_color_b * (body * 0.5 + core * 0.85) * (0.75 + u_strength * 0.5);
  color += u_color_c * core * core * core * 1.8;
  // Channel-separated cores leave spectral fringes on either side of each current.
  color += (channelCore - vec3(core)) * mix(u_color_c, vec3(1.0), 0.5) * 1.1;
  color *= 1.0 - smoothstep(0.9, 2.1, length(p)) * 0.55;
  writeColor(color);
}`,"architectural-chrome":`
vec3 studioEnvironment(vec3 direction, vec2 p) {
  float y = direction.y + p.y * 0.28;
  float x = direction.x + p.x * 0.12;
  vec3 floorTone = mix(vec3(0.003), u_color_a, 0.3);
  vec3 skyTone = mix(vec3(0.42), u_color_b, 0.3);
  vec3 environment = mix(floorTone, skyTone, smoothstep(-0.45, 0.85, y));
  float card = exp(-pow((y + 0.04) / 0.16, 2.0));
  environment *= 1.0 - card * 0.92;
  float stripA = exp(-pow((y - 0.24 + x * 0.12) / 0.03, 2.0));
  float stripB = exp(-pow((y + 0.46 - x * 0.08) / 0.018, 2.0));
  float stripC = exp(-pow((x - 0.62) / 0.05, 2.0)) * smoothstep(-0.7, 0.3, y);
  environment += (stripA * 3.6 + stripB * 2.2 + stripC * 2.4) * mix(vec3(1.0), u_color_c, 0.12);
  return environment;
}

float chromeSurface(vec2 p, float time) {
  vec2 q = warp(p * (0.32 + u_detail * 0.03), time, 0.3 + u_strength * 0.6, 2);
  return fbm(vec3(q * 0.75, time * 0.6), 3) * (0.3 + u_amplitude * 0.035);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.12;
  float epsilon = 0.008;
  float height = chromeSurface(p, time);
  vec2 slope = vec2(chromeSurface(p + vec2(epsilon, 0.0), time) - height, chromeSurface(p + vec2(0.0, epsilon), time) - height) / epsilon;
  vec3 normal = normalize(vec3(-slope * 1.1, 1.0));
  vec3 reflected = reflect(vec3(0.0, 0.0, -1.0), normal);
  float fresnel = 0.6 + 0.4 * pow(1.0 - max(normal.z, 0.0), 5.0);
  vec3 color = studioEnvironment(reflected, p) * fresnel * mix(vec3(1.0), u_color_b, 0.18);
  // Fine brushed grain in reference units.
  vec2 reference = referenceCoord();
  color *= 1.0 + (hash12(vec2(floor(reference.y * 0.9), floor(reference.x * 0.02))) - 0.5) * 0.05;
  writeColor(color);
}`,"radiant-void":`
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.2;
  float radius = length(p);
  vec2 direction = p / max(radius, 1e-4);
  float rim = 0.5 + u_amplitude * 0.018;
  // Sampling noise on the unit circle keeps the corona seamless around the angle.
  float streaks = fbm(vec3(direction * (1.4 + u_frequency * 0.22), time * 0.5), 4) * 0.9 + 0.5;
  float fine = gnoise(vec3(direction * 9.0, time * 0.3 - radius * 0.6)) * 0.5 + 0.5;
  float rays = clamp(streaks * 0.75 + fine * 0.35, 0.0, 1.4);
  float outside = max(radius - rim, 0.0);
  float corona = exp(-outside * (3.4 - u_strength * 1.3) / (0.35 + rays * 0.9)) * smoothstep(rim - 0.015, rim + 0.01, radius);
  float ring = exp(-pow((radius - rim) / (0.012 + rays * 0.012), 2.0));
  float aperture = 1.0 - smoothstep(rim - 0.08, rim, radius);
  vec3 color = u_color_a * (0.55 + 0.45 * exp(-outside * 1.6)) * (1.0 - aperture * 0.92);
  color += u_color_b * corona * (0.45 + rays * 0.9);
  color += u_color_c * ring * (1.6 + rays * 1.4);
  // Spectral grain: per-channel speckle in the glowing region only.
  vec2 reference = floor(referenceCoord());
  vec3 speckle = hash33(vec3(reference, mod(floor(u_time * 24.0), 61.0))) - 0.5;
  color += speckle * corona * (u_grain / 100.0) * 0.18;
  writeColor(color);
}`,"galactic-rings":`
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.2;
  vec2 q = warp(p * 0.7, time, 0.18 + u_strength * 0.35, 4) / 0.7;
  float radius = length(q);
  float angle = atan(q.y, q.x);
  float frequency = 3.0 + u_frequency * 0.5;
  float swirl = seamlessAngularWarp(angle, time * 0.5) * 0.08;
  vec3 radii = radius + swirl + vec3(-1.0, 0.0, 1.0) * (0.01 + u_amplitude * 0.0025);
  vec3 rings = 0.5 + 0.5 * cos(radii * frequency * PI - time * 2.0);
  vec3 crest = pow(rings, vec3(9.0));
  vec3 color = ramp(0.1 + rings.g * 0.65) * (0.45 + 0.4 * rings.g);
  color += crest * mix(vec3(1.0), u_color_c, 0.45) * 1.1;
  color += u_color_b * exp(-radius * 2.4) * 0.25;
  color *= 1.0 - smoothstep(1.0, 1.95, radius) * 0.6;
  vec2 star = floor(referenceCoord() / 1.5);
  float twinkle = 0.6 + 0.4 * sin(u_time * 3.0 + hash12(star) * TAU);
  color += step(0.9984, hash12(star)) * twinkle * mix(vec3(1.0), u_color_c, 0.3) * 0.9;
  writeColor(color);
}`,"chrome-glares":`
vec3 glareEnvironment(vec3 direction, vec2 p, float time) {
  float y = direction.y + p.y * 0.22;
  float x = direction.x;
  vec3 environment = mix(mix(vec3(0.002), u_color_a, 0.3), mix(vec3(0.22), u_color_b, 0.35), smoothstep(-0.7, 0.8, y));
  float sweep = sin(time * 0.6) * 0.35;
  float cardA = exp(-pow((y - 0.32 - sweep) / 0.06, 2.0));
  float cardB = exp(-pow((y + 0.2 - sweep * 0.6) / 0.035, 2.0));
  float cardC = exp(-pow((y + 0.55 + sweep * 0.4) / 0.08, 2.0)) * 0.6;
  float glare = exp(-pow((x + y * 0.4 - 0.3 + sweep) / 0.08, 2.0));
  float dark = exp(-pow((y - 0.05) / 0.1, 2.0));
  environment *= 1.0 - dark * 0.85;
  float cardD = exp(-pow((x * 0.8 - y * 0.3 + 0.45 - sweep * 0.5) / 0.03, 2.0));
  environment += (cardA * 3.0 + cardB * 2.6 + cardC + cardD * 2.2) * mix(vec3(1.0), u_color_c, 0.18);
  environment += glare * mix(vec3(1.0), u_color_b, 0.35) * 2.2;
  return environment;
}

float ribbons(vec2 p, float time) {
  float folds = sin(p.x * (0.7 + u_frequency * 0.08) + sin(p.y * 0.6 + time) * 0.9 + time * 0.5) * 0.5;
  folds += sin(p.y * 1.1 - p.x * 0.35 - time * 0.4) * 0.3;
  folds += fbm(vec3(p * (0.35 + u_detail * 0.03), time * 0.5), 2) * (0.25 + u_strength * 0.35);
  return folds * (0.16 + u_amplitude * 0.02);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.12;
  float epsilon = 0.008;
  float height = ribbons(p, time);
  vec2 slope = vec2(ribbons(p + vec2(epsilon, 0.0), time) - height, ribbons(p + vec2(0.0, epsilon), time) - height) / epsilon;
  vec3 normal = normalize(vec3(-slope * 1.6, 1.0));
  vec3 reflected = reflect(vec3(0.0, 0.0, -1.0), normal);
  float fresnel = 0.62 + 0.38 * pow(1.0 - max(normal.z, 0.0), 5.0);
  vec3 color = glareEnvironment(reflected, p, u_time * 0.12) * fresnel * mix(vec3(1.0), u_color_b, 0.15);
  writeColor(color);
}`,"relief-gradient":`
float relief(vec2 p, float time) {
  vec2 q = warp(p * (0.4 + u_detail * 0.04), time, 0.35 + u_strength * 0.6, 2);
  float phase = (q.x * 0.7 + q.y * 0.42) * (1.4 + u_frequency * 0.28) + fbm(vec3(q, time * 0.7), 3) * 2.4;
  // Rounded ridges with soft valleys, like pressed paper.
  return 1.0 - pow(abs(sin(phase)), 0.7);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.18;
  float epsilon = 0.003;
  float height = relief(p, time);
  vec2 slope = vec2(relief(p + vec2(epsilon, 0.0), time) - height, relief(p + vec2(0.0, epsilon), time) - height) / epsilon;
  vec3 normal = normalize(vec3(-slope * (0.05 + u_amplitude * 0.012), 1.0));
  vec3 light = normalize(vec3(-0.65, 0.7, 0.42));
  float diffuse = max(dot(normal, light), 0.0);
  float specular = pow(max(dot(reflect(-light, normal), vec3(0.0, 0.0, 1.0)), 0.0), 28.0);
  float tint = fbm(vec3(p * 0.35, time * 0.4), 3) * 1.6 + 0.5;
  vec3 albedo = ramp(clamp(tint * 0.7 + height * 0.3, 0.0, 1.0));
  float occlusion = 0.55 + 0.45 * height;
  vec3 color = albedo * (0.1 + 1.15 * diffuse) * occlusion;
  color += specular * mix(vec3(1.0), u_color_c, 0.5) * 0.4 * height;
  writeColor(color);
}`,"orbit-gradient":`
void main() {
  vec2 p = studioUv();
  float time = u_time * 0.25;
  vec2 q = warp(p * 0.7, time * 0.5, 0.22 + u_strength * 0.35, 3) / 0.7;
  float orbit = 0.42 + u_amplitude * 0.04;
  vec3 labs[4] = vec3[4](u_lab_b, u_lab_c, mix(u_lab_b, u_lab_c, 0.5), mix(u_lab_a, u_lab_b, 0.7));
  float softness = 0.07 + u_density * 0.05;
  vec3 color = u_color_a * 0.8;
  for (int index = 0; index < 4; index++) {
    float seed = float(index);
    float angle = time * (0.9 - seed * 0.17) * (mod(seed, 2.0) < 1.0 ? 1.0 : -1.0) + seed * 1.7;
    vec2 center = vec2(cos(angle), sin(angle * 0.9)) * orbit * (0.75 + seed * 0.25);
    vec2 delta = q - center;
    float body = exp(-dot(delta, delta) / softness);
    // Bodies composite like light passing through tinted glass: blend, then add a soft core.
    color = mix(color, oklabToLinear(labs[index]), body * 0.85);
    color += oklabToLinear(labs[index]) * body * body * (0.1 + u_strength * 0.25);
  }
  writeColor(color);
}`,"soft-register":`
float screenDots(vec2 reference, float angle, float spacing, float tone) {
  vec2 rotated = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * reference / spacing;
  float dotDistance = length(fract(rotated) - 0.5);
  float radius = sqrt(clamp(tone, 0.0, 1.0)) * 0.66;
  float width = max(fwidth(rotated.x), 1e-4);
  float dots = 1.0 - smoothstep(radius - width, radius + width, dotDistance);
  return mix(dots, tone * 0.8, smoothstep(0.25, 0.5, width));
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.2;
  vec2 q = warp(p * 0.6 * max(0.7, u_detail * 0.32), time, 0.6 + u_strength * 1.4, 4) / 0.6;
  float flow = 0.5 + 0.5 * sin((q.x + q.y * 0.42) * (0.7 + u_frequency * 0.22) + time);
  float counter = 0.5 + 0.5 * sin((q.y - q.x * 0.3) * (0.6 + u_frequency * 0.18) - time * 0.8 + 1.3);

  // Risograph print: two halftone inks multiplied onto light paper, softly misregistered.
  vec2 reference = referenceCoord();
  float spacing = mix(26.0, 12.0, clamp(u_density / 1.5, 0.0, 1.0));
  vec2 registration = vec2(1.6, -1.1) * (0.8 + u_amplitude * 0.15);
  float inkB = screenDots(reference + registration, 0.26, spacing, smoothstep(0.1, 0.95, flow));
  float inkA = screenDots(reference, 1.31, spacing, smoothstep(0.25, 1.0, counter) * 0.85);
  vec3 paper = mixLab(u_lab_c, vec3(0.98, 0.0, 0.0), 0.5);
  vec3 color = paper;
  color *= mix(vec3(1.0), oklabToLinear(u_lab_b) / max(paper, vec3(0.02)), inkB * 0.92);
  color *= mix(vec3(1.0), oklabToLinear(mix(u_lab_a, u_lab_b, 0.25)) / max(paper, vec3(0.02)), inkA * 0.88);
  // Soft underlying wash keeps the tone continuous between dots.
  color = mix(color, ramp(0.3 + flow * 0.6), 0.12 + clamp(u_grain / 100.0, 0.0, 1.0) * 0.1);
  writeColorWithGrain(color, u_grain * 0.35);
}`,"holo-cloth":`
float clothFolds(vec2 p, float time) {
  float drift = fbm(vec3(p * 0.4, time * 0.1), 3);
  vec2 q = p + vec2(drift, drift * 0.4) * (0.7 + u_strength * 1.1);
  float frequency = 1.0 + u_frequency * 0.16;
  float height = sin(q.x * frequency + sin(q.y * 0.8 + time * 0.2) * 1.5 + time * 0.15);
  height += 0.5 * sin(q.x * frequency * 2.1 - q.y * 0.7 - time * 0.11 + 1.7);
  height += 0.18 * sin((q.x + q.y) * frequency * 3.6 + time * 0.09);
  return height * (0.16 + u_amplitude * 0.03);
}

void main() {
  vec2 p = studioUv();
  float time = u_time * 0.8;
  float epsilon = 0.005;
  float height = clothFolds(p, time);
  vec2 slope = vec2(clothFolds(p + vec2(epsilon, 0.0), time) - height, clothFolds(p + vec2(0.0, epsilon), time) - height) / epsilon;

  // Plain weave: warp and weft alternate over and under, faded out before it can alias.
  vec2 weave = referenceCoord() * (0.16 + u_density * 0.08);
  vec2 cell = floor(weave);
  vec2 local = fract(weave);
  bool warpOnTop = mod(cell.x + cell.y, 2.0) < 1.0;
  float across = warpOnTop ? local.x : local.y;
  float thread = sin(across * PI);
  float weaveVisible = 1.0 - smoothstep(0.35, 0.75, max(fwidth(weave.x), fwidth(weave.y)));
  vec2 threadTilt = (warpOnTop ? vec2(cos(across * PI), 0.0) : vec2(0.0, cos(across * PI))) * 0.3 * weaveVisible;

  vec3 normal = normalize(vec3(-slope + threadTilt, 1.0));
  vec2 pointer = (u_pointer * 2.0 - 1.0) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec3 light = normalize(vec3(pointer - p * 0.5 + vec2(-0.3, 0.45), 1.0));
  vec3 halfway = normalize(light + vec3(0.0, 0.0, 1.0));
  float diffuse = max(dot(normal, light), 0.0);
  float cavity = smoothstep(-0.9, 0.7, height / (0.16 + u_amplitude * 0.03));

  // Kajiya-Kay sheen along the visible thread direction.
  vec3 tangent = normalize(warpOnTop ? vec3(0.0, 1.0, slope.y) : vec3(1.0, 0.0, slope.x));
  float alongHalf = dot(tangent, halfway);
  float sheen = pow(sqrt(max(0.0, 1.0 - alongHalf * alongHalf)), 64.0);
  float fresnel = pow(1.0 - max(normal.z, 0.0), 1.5);

  float phase = (1.0 - normal.z) * (4.0 + u_strength * 3.0) + height * 2.4 + p.x * 0.25 + u_time * 0.03;
  vec3 foil = spectrum(phase);
  vec3 base = ramp(diffuse * diffuse * 0.85 + cavity * 0.15);
  vec3 color = base * (0.18 + diffuse * 0.9) * (0.45 + cavity * 0.55);
  color *= mix(1.0, 0.84 + thread * 0.26, weaveVisible);
  color = mix(color, foil * (0.25 + diffuse * 0.9), (0.18 + u_strength * 0.35) * (0.3 + fresnel * 1.6));
  color += sheen * mix(u_color_c, foil, 0.6) * (0.35 + u_strength * 0.5) * cavity;
  writeColor(color);
}`};function Me(e){return`#version 300 es
precision highp float;
precision highp int;

uniform vec2 u_resolution;
uniform vec2 u_pointer;
uniform float u_time;
uniform vec3 u_color_a;
uniform vec3 u_color_b;
uniform vec3 u_color_c;
uniform vec3 u_lab_a;
uniform vec3 u_lab_b;
uniform vec3 u_lab_c;
uniform float u_strength;
uniform float u_detail;
uniform float u_frequency;
uniform float u_grain;
uniform float u_amplitude;
uniform float u_density;
uniform float u_brightness;
uniform float u_rotation;
uniform float u_scale;

out vec4 fragColor;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
// Patterns are sized in a 900px-tall reference frame so previews and large exports match.
const float REFERENCE_HEIGHT = 900.0;
const mat2 OCTAVE = mat2(1.6, 1.2, -1.2, 1.6);

float seamlessAngularWave(float angle, float frequency, float phase, float minimumCycles) {
  float cycles = max(minimumCycles, floor(abs(frequency) + 0.5));
  return sin(angle * cycles + phase);
}

float seamlessAngularWarp(float angle, float phase) {
  return sin(angle + phase) * 0.34 + sin(angle * 2.0 - phase * 0.625) * 0.08;
}

// Hash without sine (Dave Hoskins, MIT): stable across GPUs, unlike fract(sin()).
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

// Quintic gradient noise, roughly -1..1.
float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash22(i) * 2.0 - 1.0, f);
  float b = dot(hash22(i + vec2(1.0, 0.0)) * 2.0 - 1.0, f - vec2(1.0, 0.0));
  float c = dot(hash22(i + vec2(0.0, 1.0)) * 2.0 - 1.0, f - vec2(0.0, 1.0));
  float d = dot(hash22(i + vec2(1.0)) * 2.0 - 1.0, f - vec2(1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.6;
}

float gnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(hash33(i) * 2.0 - 1.0, f);
  float n100 = dot(hash33(i + vec3(1.0, 0.0, 0.0)) * 2.0 - 1.0, f - vec3(1.0, 0.0, 0.0));
  float n010 = dot(hash33(i + vec3(0.0, 1.0, 0.0)) * 2.0 - 1.0, f - vec3(0.0, 1.0, 0.0));
  float n110 = dot(hash33(i + vec3(1.0, 1.0, 0.0)) * 2.0 - 1.0, f - vec3(1.0, 1.0, 0.0));
  float n001 = dot(hash33(i + vec3(0.0, 0.0, 1.0)) * 2.0 - 1.0, f - vec3(0.0, 0.0, 1.0));
  float n101 = dot(hash33(i + vec3(1.0, 0.0, 1.0)) * 2.0 - 1.0, f - vec3(1.0, 0.0, 1.0));
  float n011 = dot(hash33(i + vec3(0.0, 1.0, 1.0)) * 2.0 - 1.0, f - vec3(0.0, 1.0, 1.0));
  float n111 = dot(hash33(i + vec3(1.0)) * 2.0 - 1.0, f - vec3(1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  ) * 1.5;
}

float fbm(vec2 p, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int index = 0; index < 6; index++) {
    if (index >= octaves) break;
    value += amplitude * gnoise(p);
    p = OCTAVE * p + 11.7;
    amplitude *= 0.5;
  }
  return value;
}

// Time is a third noise axis, so fields evolve instead of sliding.
float fbm(vec3 p, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int index = 0; index < 6; index++) {
    if (index >= octaves) break;
    value += amplitude * gnoise(p);
    p = vec3(OCTAVE * p.xy, p.z * 1.7) + 7.3;
    amplitude *= 0.5;
  }
  return value;
}

vec2 warp(vec2 p, float time, float amount, int octaves) {
  return p + vec2(fbm(vec3(p, time), octaves), fbm(vec3(p + vec2(5.2, 1.3), time), octaves)) * amount;
}

vec2 studioUvAt(vec2 fragCoord) {
  vec2 p = fragCoord / u_resolution.xy * 2.0 - 1.0;
  p.x *= u_resolution.x / u_resolution.y;
  p /= max(0.1, u_scale);
  float angle = radians(u_rotation);
  return mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * p;
}

vec2 studioUv() {
  return studioUvAt(gl_FragCoord.xy);
}

vec2 referenceCoord() {
  return gl_FragCoord.xy * (REFERENCE_HEIGHT / u_resolution.y);
}

vec2 referenceToFrag(vec2 reference) {
  return reference * (u_resolution.y / REFERENCE_HEIGHT);
}

vec3 oklabToLinear(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.291485548 * lab.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return max(vec3(0.0), vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ));
}

vec3 paletteLab(float t) {
  t = clamp(t, 0.0, 1.0);
  return t < 0.5 ? mix(u_lab_a, u_lab_b, t * 2.0) : mix(u_lab_b, u_lab_c, t * 2.0 - 1.0);
}

// Perceptual three-stop ramp: no muddy midpoints between palette colors.
vec3 ramp(float t) {
  return oklabToLinear(paletteLab(t));
}

vec3 mixLab(vec3 from, vec3 to, float t) {
  return oklabToLinear(mix(from, to, t));
}

float luma(vec3 color) {
  return dot(color, vec3(0.2126, 0.7152, 0.0722));
}

vec3 spectrum(float phase) {
  vec3 display = 0.5 + 0.5 * cos(TAU * (phase + vec3(0.0, 0.33, 0.67)));
  return display * display;
}

float aastep(float edge, float value) {
  float width = max(fwidth(value), 1e-5) * 0.75;
  return smoothstep(edge - width, edge + width, value);
}

// Coverage of |offset| < halfWidth with a one-pixel soft edge.
float aaband(float offset, float halfWidth) {
  float width = max(fwidth(offset), 1e-5);
  return 1.0 - smoothstep(halfWidth - width, halfWidth + width, abs(offset));
}

int bayerIndex(ivec2 cell) {
  int x = cell.x & 7;
  int y = cell.y & 7;
  int z = x ^ y;
  return ((z & 1) << 5) | ((y & 1) << 4) | ((z & 2) << 2) | ((y & 2) << 1) | ((z & 4) >> 1) | ((y & 4) >> 2);
}

float bayer8(vec2 cell) {
  return (float(bayerIndex(ivec2(floor(cell)))) + 0.5) / 64.0;
}

vec3 linearToSrgb(vec3 color) {
  color = max(color, vec3(0.0));
  return mix(color * 12.92, 1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), color));
}

// Untouched below 0.82; brighter values roll off toward white instead of clipping.
vec3 highlightShoulder(vec3 color) {
  float peak = max(max(color.r, color.g), color.b);
  if (peak <= 0.82) return color;
  float mapped = 0.82 + 0.18 * (1.0 - exp(-(peak - 0.82) / 0.18));
  return mix(color * (mapped / peak), vec3(mapped), clamp((peak - 1.0) * 0.3, 0.0, 0.55));
}

void writeColorWithGrain(vec3 color, float grainAmount) {
  // Brightness keeps its display-space meaning from earlier versions.
  color = highlightShoulder(max(color, vec3(0.0)) * pow(max(u_brightness, 0.0), 2.2));
  vec3 display = linearToSrgb(color);
  float grainCell = max(1.0, u_resolution.y / 1100.0);
  vec2 grainCoord = floor(gl_FragCoord.xy / grainCell);
  float frame = mod(floor(u_time * 24.0), 61.0);
  float grain = hash12(grainCoord + frame * vec2(17.0, 59.0)) + hash12(grainCoord.yx + frame * vec2(41.0, 23.0)) - 1.0;
  float tone = luma(display);
  display += grain * (grainAmount / 100.0) * 0.2 * (0.55 + 1.8 * tone * (1.0 - tone));
  // Triangular one-step dither removes 8-bit banding from smooth gradients.
  display += (hash12(gl_FragCoord.xy + 0.37) + hash12(gl_FragCoord.xy * 1.31 + 19.19) - 1.0) / 255.0;
  fragColor = vec4(clamp(display, 0.0, 1.0), 1.0);
}

void writeColor(vec3 color) {
  writeColorWithGrain(color, u_grain);
}
${Ke[e]}`}function ie(e,t){if(typeof t==="number")return e.options?.some((i)=>i.value===t)?t:void 0;if(typeof t==="string"){let i=e.options?.find((r)=>r.name===t);if(i!==void 0)return i.value;let a=Number(t);if(Number.isFinite(a)&&e.options?.some((r)=>r.value===a))return a}return}function ae(e){if(typeof e!=="string")return[];return e.split(",").map((t)=>t.trim()).filter((t)=>t.length>0)}var Ze=/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i,Qe=/^(?:rgba?|hsla?)\(/i;function O(e){return typeof e==="string"&&(Ze.test(e)||Qe.test(e))}function et(e,t){let i=(a,r)=>({uniform:e.name,code:a,message:r});switch(e.kind){case"float":case"int":{if(typeof t!=="number"||!Number.isFinite(t))return i("type",`${e.name} wants a number, got ${JSON.stringify(t)}`);if(e.kind==="int"&&!Number.isInteger(t))return i("type",`${e.name} wants an integer, got ${t}`);if(e.min!==void 0&&t<e.min||e.max!==void 0&&t>e.max)return i("range",`${e.name} ${t} is outside ${e.min??"-inf"} to ${e.max??"inf"}`);return}case"bool":if(typeof t==="number"&&(t===0||t===1))return;if(t==="true"||t==="false")return;return typeof t==="number"||typeof t==="string"?i("type",`${e.name} wants true or false, got ${JSON.stringify(t)}`):void 0;case"enum":return ie(e,t)===void 0?i("enum",`${e.name} wants one of ${(e.options??[]).map((a)=>a.name).join(", ")}, got ${JSON.stringify(t)}`):void 0;case"color":if(O(t))return;if(Array.isArray(t)&&(t.length===3||t.length===4))return;return i("type",`${e.name} wants a color (#rrggbb or #rrggbbaa), got ${JSON.stringify(t)}`);case"colors":{let a=Array.isArray(t)?t.length%4===0?Array(t.length/4).fill("#000000"):[]:ae(t);if(a.length===0)return i("type",`${e.name} wants a comma list of colors, got ${JSON.stringify(t)}`);let r=a.find((n)=>!O(n));if(r!==void 0)return i("type",`${e.name}: ${r} is not a color`);if(e.maxCount!==void 0&&a.length>e.maxCount)return i("count",`${e.name} takes ${e.maxCount} colors at most, got ${a.length}`);return}}}function tt(e,t){let i=[],a=new Map(e.uniforms.map((r)=>[r.name,r]));for(let[r,n]of Object.entries(t)){let u=a.get(r);if(u===void 0){i.push({uniform:r,code:"unknown_uniform",message:`${r} is not a uniform of ${e.id}; kept as written`});continue}let f=et(u,n);if(f!==void 0)i.push(f)}return i}function Y(e,t){let i=[],a=t.preset===void 0?void 0:e.presets.find((l)=>l.name===t.preset);if(t.preset!==void 0&&a===void 0)throw RangeError(`${e.id} has no preset "${t.preset}"; presets: ${e.presets.map((l)=>l.name).join(", ")}`);let r={};for(let l of e.uniforms)r[l.name]=l.default;if(a!==void 0)Object.assign(r,a.uniforms);let n=t.uniforms??{};for(let l of tt(e,n)){if(l.code==="type"||l.code==="enum"||l.code==="count")throw TypeError(l.message);i.push(l)}Object.assign(r,n);let u=new Set(e.uniforms.map((l)=>l.name)),f={};for(let l of e.uniforms){let _=r[l.name];if(_!==void 0)f[l.name]=_}for(let l of Object.keys(r).filter((_)=>!u.has(_)).sort()){let _=r[l];if(_!==void 0)f[l]=_}return{materialId:e.id,...a!==void 0?{preset:a.name}:{},uniforms:f,warnings:i}}var rt="Inter, InterVariable, system-ui, sans-serif",it="500 32px Inter",at="GLYPHFIELD";function nt(e){if(e.shader==="glyph-field")return{kind:"canvas2d",glyphs:at,font:rt};return{kind:"webgl2",vertex:ke,fragment:Me(e.shader)}}function st(e,t){let i=typeof e==="string"&&O(e)&&e.startsWith("#")?e:t,{linear:a,lab:r}=we(i);return{srgb:oe(i),linear:a,lab:r}}function Pe(e,t){return typeof e==="number"&&Number.isFinite(e)?e:t}function lt(e,t,i,a,r){let n=new Map(e.uniforms.map((l)=>[l.name,l.default])),u=(l,_)=>Pe(t[l],Pe(n.get(l),_)),f=(l,_)=>{let P=n.get(l);return st(t[l],typeof P==="string"?P:_)};return{width:i,height:a,time:Math.max(0,r)/1000*e.timeScale,strength:u("u_strength",0.3),detail:u("u_detail",3.2),frequency:u("u_frequency",5.5),amplitude:u("u_amplitude",3.2),density:u("u_density",0.8),brightness:u("u_brightness",0.8),grain:u("u_grain",32),rotation:u("u_rotation",0),scale:u("u_scale",1),colors:[f("u_colorA","#070707"),f("u_colorB","#8a8f98"),f("u_colorC","#f2f2f0")]}}function Ee(e,t,i,a){let r=e.ownerDocument,n=r.defaultView??window,u=r.createElement("canvas");if(Object.assign(u.style,{display:"block",position:"absolute",inset:"0",zIndex:"-1",width:"100%",height:"100%",borderRadius:"inherit"}),n.getComputedStyle(e).position==="static")e.style.position="relative";e.prepend(u);let f=nt(t),l;try{l=Se(u,f,a.preserveDrawingBuffer)}catch(p){throw u.remove(),p}let _={...i},{frame:P,speed:g,maxPixelCount:m}=a,s={width:0,height:0},w=null,h=0,T=null,B=!1,N=()=>{if(w!==null)return w;let p=Math.max(n.devicePixelRatio||1,a.minPixelRatio),E=Math.max(1,Math.round(s.width*p)),R=Math.max(1,Math.round(s.height*p)),q=Math.min(1,Math.sqrt(m/(E*R)));return E=Math.max(1,Math.round(E*q)),R=Math.max(1,Math.round(R*q)),{width:E,height:R}},c=()=>{if(B||s.width===0)return;let p=N();l.draw(lt(t,_,p.width,p.height,P))},x=(p)=>{if(h=0,B||g===0)return;if(T!==null&&!r.hidden)P+=(p-T)*g;T=p,c(),h=n.requestAnimationFrame(x)},k=()=>{if(g===0){if(h!==0)n.cancelAnimationFrame(h);h=0,T=null}else if(h===0)h=n.requestAnimationFrame(x)},S=new n.ResizeObserver(([p])=>{let E=p?.borderBoxSize[0];s=E?{width:E.inlineSize,height:E.blockSize}:{width:e.clientWidth,height:e.clientHeight},c()});S.observe(e);let U=f.kind==="canvas2d"&&r.fonts!==void 0?r.fonts.load(it).then(c,()=>{return}):Promise.resolve();return k(),{name:"glyph",setUniforms:(p)=>{_={..._,...p},c()},setFrame:(p)=>{P=p,c()},setSpeed:(p)=>{g=p,k()},frame:()=>P,canvas:()=>u,reachSize:async(p,E)=>{w={width:p,height:E},await U;for(let R=0;R<240&&s.width===0;R+=1)await new Promise((q)=>n.requestAnimationFrame(q));c()},setPixelBudget:(p)=>{m=p,c()},dispose:()=>{if(B=!0,h!==0)n.cancelAnimationFrame(h);S.disconnect(),l.dispose(),u.remove()}}}import{colorPanelsFragmentShader as ct,ditheringFragmentShader as ut,dotGridFragmentShader as dt,dotOrbitFragmentShader as ft,emptyPixel as pt,gemSmokeFragmentShader as mt,getShaderColorFromString as ne,godRaysFragmentShader as gt,grainGradientFragmentShader as ht,liquidMetalFragmentShader as bt,meshGradientFragmentShader as _t,metaballsFragmentShader as yt,neuroNoiseFragmentShader as vt,perlinNoiseFragmentShader as xt,pulsingBorderFragmentShader as wt,simplexNoiseFragmentShader as St,smokeRingFragmentShader as kt,spiralFragmentShader as Mt,staticMeshGradientFragmentShader as Pt,staticRadialGradientFragmentShader as Et,swirlFragmentShader as Ct,voronoiFragmentShader as Rt,warpFragmentShader as Tt,waterFragmentShader as Gt,wavesFragmentShader as At}from"@paper-design/shaders";var Ft={liquidMetal:bt,gemSmoke:mt,smokeRing:kt,godRays:gt,meshGradient:_t,simplexNoise:St,swirl:Ct,spiral:Mt,grainGradient:ht,dithering:ut,staticRadialGradient:Et,neuroNoise:vt,metaballs:yt,waves:At,dotGrid:dt,perlinNoise:xt,staticMeshGradient:Pt,warp:Tt,water:Gt,voronoi:Rt,colorPanels:ct,pulsingBorder:wt,dotOrbit:ft};function Ce(e){return Ft[e.shader]}var qt=pt;function zt(e){if(typeof e==="string")return ne(e);if(Array.isArray(e)){if(e.length===4)return[e[0]??0,e[1]??0,e[2]??0,e[3]??1];if(e.length===3)return[e[0]??0,e[1]??0,e[2]??0,1]}throw TypeError(`not a color: ${JSON.stringify(e)}`)}function Lt(e){if(typeof e==="string")return ae(e).map((t)=>ne(t));if(Array.isArray(e)&&e.length%4===0){let t=[];for(let i=0;i<e.length;i+=4)t.push([e[i]??0,e[i+1]??0,e[i+2]??0,e[i+3]??1]);return t}throw TypeError(`not a color list: ${JSON.stringify(e)}`)}function Ut(e,t){switch(e.kind){case"float":case"int":return{[e.name]:typeof t==="number"?t:Number(t)};case"bool":return{[e.name]:t===1||t==="true"};case"enum":{let i=ie(e,t);return{[e.name]:i??(typeof e.default==="number"?e.default:0)}}case"color":return{[e.name]:zt(t)};case"colors":{let i=Lt(t);return{[e.name]:i,[`${e.name}Count`]:i.length}}}}function se(e,t){let i={},a=new Map(e.uniforms.map((r)=>[r.name,r]));for(let r of e.uniforms){let n=t[r.name]??r.default;Object.assign(i,Ut(r,n))}for(let[r,n]of Object.entries(t)){if(a.has(r))continue;if(typeof n==="number")i[r]=n;else if(Array.isArray(n))i[r]=n;else if(O(n))i[r]=ne(n)}if(e.imageMask)i.u_isImage=!1;return i}function Re(e,t){let i={};if(e.imageMask||e.imageSource)i.u_image=qt;if(e.noiseTexture)i.u_noiseTexture=t;return i}function Te(e){return e.imageMask||e.imageSource?["u_image"]:[]}var X={minPixelRatio:2,maxPixelCount:5760001},Ge=240,Ae=()=>new Promise((e)=>requestAnimationFrame(()=>e()));async function Ot(e){let t=new Image;return t.src=e,await t.decode(),t}async function Dt(e){let t=Bt(),i=Re(e,t?.src??""),a={};for(let[r,n]of Object.entries(i)){if(n==="")continue;a[r]=await Ot(n)}return a}async function gr(e,t,i={}){let a=i.palette===void 0?te(t.materialId):xe(te(t.materialId),i.palette),r=Y(a,t);if(a.engine==="glyph"){let n=Ee(e,a,r.uniforms,{speed:i.speed??1,frame:i.frame??t.anchor??0,minPixelRatio:i.minPixelRatio??X.minPixelRatio,maxPixelCount:i.maxPixelCount??X.maxPixelCount,preserveDrawingBuffer:i.contextAttributes?.preserveDrawingBuffer===!0});return{entry:a,resolved:r,engine:"glyph",setUniforms:(u)=>{let f=Y(a,{...r.preset!==void 0?{preset:r.preset}:{},uniforms:{...r.uniforms,...u}});r.uniforms=f.uniforms,n.setUniforms(f.uniforms)},setFrame:n.setFrame,setSpeed:n.setSpeed,frame:n.frame,canvas:n.canvas,reachSize:n.reachSize,setPixelBudget:n.setPixelBudget,dispose:n.dispose}}return Nt(e,a,t,r,i)}async function Nt(e,t,i,a,r){let n=se(t,a.uniforms),u=await Dt(t),f=new It(e,Ce(t),{...n,...u},r.contextAttributes,r.speed??1,r.frame??i.anchor??0,r.minPixelRatio??X.minPixelRatio,r.maxPixelCount??X.maxPixelCount,Te(t));return{entry:t,resolved:a,engine:"paper",setUniforms:(l)=>{let _=Y(t,{...a.preset!==void 0?{preset:a.preset}:{},uniforms:{...a.uniforms,...l}});a.uniforms=_.uniforms,f.setUniforms(se(t,_.uniforms))},setFrame:(l)=>f.setFrame(l),setSpeed:(l)=>f.setSpeed(l),frame:()=>f.getCurrentFrame(),canvas:()=>f.canvasElement,reachSize:async(l,_)=>{let P=f;for(let m=0;m<Ge&&P.parentWidth===0;m+=1)await Ae();P.devicePixelsSupported=!1,f.setMinPixelRatio(2);let g=f.canvasElement;for(let m=0;m<Ge&&(g.width!==l||g.height!==_);m+=1)await Ae()},setPixelBudget:(l)=>f.setMaxPixelCount(l),dispose:()=>f.dispose()}}export{X as MOUNT_DEFAULTS,Ot as loadImage,Dt as loadTextures,gr as mountMaterial};
