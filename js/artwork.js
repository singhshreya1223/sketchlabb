/* =========================================================
   SketchLab — js/artwork.js
   ---------------------------------------------------------
   All of the *content* that ships with the app:

     - createDefault(): the poster that greets you on load
     - blank():         an empty canvas for "New Canvas"
     - templates:       compositions offered in the Explore modal
     - palettes:        colour directions for the Inspiration modal

   Objects are plain data. The editor (js/editor.js) knows how to
   draw every type listed here: circle, rect, triangle, star, blob
   and text.
   ========================================================= */

(function () {
  "use strict";

  var SL = window.SL;

  function linear(angle, stops) {
    return { type: "linear", angle: angle, stops: stops };
  }

  function radial(stops) {
    return { type: "radial", angle: 0, stops: stops };
  }

  function base(type, name, props) {
    return Object.assign(
      {
        id: SL.uid(),
        type: type,
        name: name,
        x: SL.W / 2,
        y: SL.H / 2,
        w: 200,
        h: 200,
        rotation: 0,
        opacity: 1,
        visible: true,
        blend: "source-over",
        fill: "#F5F3F7",
        stroke: null,
        glow: null,
      },
      props || {}
    );
  }

  function text(content, props) {
    var object = base("text", "Text", {
      text: content,
      fontFamily: "Sora",
      fontSize: 64,
      fontWeight: 700,
      letterSpacing: 0,
      lineHeight: 1.12,
      fill: "#F5F3F7",
    });
    Object.assign(object, props || {});
    object.name = props && props.name ? props.name : "Text · " + content.slice(0, 14);
    SL.text.layout(object);
    return object;
  }

  /* ------------------------- the default poster ------------------------ */

  function createDefault() {
    var background = linear(120, [
      { c: "#241437", at: 0 },
      { c: "#160F24", at: 0.55 },
      { c: "#0B0B10", at: 1 },
    ]);

    var objects = [
      base("blob", "Aurora bloom", {
        x: 356,
        y: 244,
        w: 620,
        h: 566,
        rotation: -18,
        opacity: 0.92,
        blend: "screen",
        fill: linear(40, [
          { c: "#A78BFA", o: 0.95, at: 0 },
          { c: "#F472B6", o: 0.6, at: 0.48 },
          { c: "#FB923C", o: 0, at: 1 },
        ]),
      }),

      base("blob", "Cyan mist", {
        x: 688,
        y: 508,
        w: 520,
        h: 440,
        rotation: 26,
        opacity: 0.7,
        blend: "screen",
        fill: linear(120, [
          { c: "#67E8F9", o: 0.5, at: 0 },
          { c: "#818CF8", o: 0.16, at: 0.55 },
          { c: "#A78BFA", o: 0, at: 1 },
        ]),
      }),

      base("circle", "Halo ring", {
        x: 706,
        y: 268,
        w: 548,
        h: 548,
        opacity: 0.16,
        fill: "none",
        stroke: { color: "#F5F3F7", width: 1 },
      }),

      base("circle", "Orbit", {
        x: 706,
        y: 268,
        w: 430,
        h: 430,
        rotation: -14,
        opacity: 0.5,
        blend: "screen",
        fill: "none",
        stroke: { color: "#67E8F9", width: 1.6 },
      }),

      base("circle", "Gradient orb", {
        x: 712,
        y: 262,
        w: 332,
        h: 332,
        glow: { color: "#F472B6", blur: 90 },
        fill: radial([
          { c: "#FFF7ED", o: 1, at: 0 },
          { c: "#FDBA74", o: 1, at: 0.22 },
          { c: "#F472B6", o: 0.98, at: 0.5 },
          { c: "#A78BFA", o: 0.95, at: 0.78 },
          { c: "#4C1D95", o: 0.95, at: 1 },
        ]),
      }),

      base("circle", "Signal dot", {
        x: 118,
        y: 318,
        w: 16,
        h: 16,
        opacity: 0.9,
        fill: "#67E8F9",
        glow: { color: "#67E8F9", blur: 18 },
      }),

      base("triangle", "Prism shard", {
        x: 850,
        y: 566,
        w: 168,
        h: 152,
        rotation: 12,
        opacity: 0.95,
        glow: { color: "#FB923C", blur: 46 },
        fill: linear(50, [
          { c: "#FB923C", at: 0 },
          { c: "#F472B6", at: 0.55 },
          { c: "#A78BFA", at: 1 },
        ]),
      }),

      base("star", "Spark", {
        x: 894,
        y: 130,
        w: 74,
        h: 74,
        rotation: 10,
        opacity: 0.95,
        glow: { color: "#FDE68A", blur: 26 },
        fill: "#FDE68A",
      }),

      base("circle", "Micro orbit", {
        x: 604,
        y: 636,
        w: 72,
        h: 72,
        fill: "none",
        stroke: { color: "#F472B6", width: 1.4 },
        opacity: 0.6,
      }),

      base("rect", "Wire frame", {
        x: 142,
        y: 654,
        w: 86,
        h: 86,
        rotation: -12,
        opacity: 0.3,
        fill: "none",
        stroke: { color: "#F5F3F7", width: 1.2 },
      }),

      base("rect", "Rule", {
        x: 300,
        y: 612,
        w: 430,
        h: 1.5,
        opacity: 0.22,
        fill: "#F5F3F7",
      }),

      text("CREATE", {
        name: "Headline · CREATE",
        x: 300,
        y: 452,
        fontSize: 92,
        fontWeight: 800,
        letterSpacing: 2,
        fill: linear(20, [
          { c: "#FFFFFF", at: 0 },
          { c: "#FBCFE8", at: 0.55 },
          { c: "#A78BFA", at: 1 },
        ]),
      }),

      text("WITHOUT LIMITS", {
        name: "Subhead · WITHOUT LIMITS",
        x: 302,
        y: 542,
        fontSize: 42,
        fontWeight: 600,
        letterSpacing: 14,
        opacity: 0.92,
        fill: "#EAE5F5",
      }),

      text("SKETCHLAB / EXPERIMENT 001", {
        name: "Caption",
        x: 250,
        y: 578,
        fontSize: 12,
        fontWeight: 500,
        letterSpacing: 4,
        opacity: 0.55,
        fill: "#92909E",
        lineHeight: 1.3,
      }),
    ];

    return { background: background, objects: objects };
  }

  /* ----------------------------- templates ----------------------------- */

  var templates = [
    {
      name: "Poster Nocturne",
      tag: "Featured composition",
      build: createDefault,
    },
    {
      name: "Type Study",
      tag: "Editorial typography",
      build: function () {
        return {
          background: linear(160, [
            { c: "#0E0B16", at: 0 },
            { c: "#1A1030", at: 1 },
          ]),
          objects: [
            base("circle", "Ghost ring", {
              x: 792,
              y: 146,
              w: 320,
              h: 320,
              opacity: 0.35,
              fill: "none",
              stroke: { color: "#67E8F9", width: 1.4 },
            }),
            text("motif", {
              name: "Display · motif",
              x: 500,
              y: 322,
              fontFamily: "Instrument Serif",
              fontSize: 232,
              fontWeight: 400,
              letterSpacing: -6,
              fill: linear(30, [
                { c: "#F5F3F7", at: 0 },
                { c: "#A78BFA", at: 0.65 },
                { c: "#F472B6", at: 1 },
              ]),
            }),
            text("A STUDY IN TYPE", {
              name: "Label",
              x: 500,
              y: 512,
              fontSize: 13,
              fontWeight: 500,
              letterSpacing: 9,
              opacity: 0.62,
              fill: "#92909E",
            }),
            base("star", "Accent star", {
              x: 168,
              y: 534,
              w: 52,
              h: 52,
              rotation: 14,
              fill: "#F472B6",
              glow: { color: "#F472B6", blur: 20 },
            }),
            base("rect", "Baseline rule", {
              x: 500,
              y: 566,
              w: 300,
              h: 1,
              opacity: 0.22,
              fill: "#F5F3F7",
            }),
          ],
        };
      },
    },
    {
      name: "Orbital Calm",
      tag: "Minimal geometry",
      build: function () {
        return {
          background: linear(120, [
            { c: "#0C1420", at: 0 },
            { c: "#101A24", at: 0.6 },
            { c: "#0A0A0F", at: 1 },
          ]),
          objects: [
            base("circle", "Outer orbit", {
              x: 500,
              y: 352,
              w: 540,
              h: 540,
              opacity: 0.2,
              fill: "none",
              stroke: { color: "#F5F3F7", width: 1 },
            }),
            base("circle", "Warm orb", {
              x: 640,
              y: 296,
              w: 196,
              h: 196,
              glow: { color: "#FB923C", blur: 70 },
              fill: radial([
                { c: "#FFF7ED", at: 0 },
                { c: "#FDBA74", at: 0.35 },
                { c: "#FB923C", at: 0.7 },
                { c: "#7C2D12", at: 1 },
              ]),
            }),
            base("circle", "Cyan orbit", {
              x: 238,
              y: 528,
              w: 148,
              h: 148,
              opacity: 0.55,
              fill: "none",
              stroke: { color: "#67E8F9", width: 1.4 },
            }),
            text("ORBITAL", {
              name: "Label · ORBITAL",
              x: 500,
              y: 626,
              fontSize: 26,
              fontWeight: 500,
              letterSpacing: 16,
              opacity: 0.75,
              fill: "#E9E4F5",
            }),
          ],
        };
      },
    },
  ];

  /* ------------------------------ palettes ----------------------------- */

  var palettes = [
    {
      name: "Neon Nocturne",
      tag: "Purple · pink · amber",
      colors: ["#A78BFA", "#F472B6", "#FB923C", "#F5F3F7"],
      background: linear(120, [
        { c: "#2A1440", at: 0 },
        { c: "#1B1030", at: 0.55 },
        { c: "#0B0B10", at: 1 },
      ]),
    },
    {
      name: "Cyan Static",
      tag: "Cyan · indigo · ink",
      colors: ["#67E8F9", "#818CF8", "#6366F1", "#0F172A"],
      background: linear(135, [
        { c: "#0B2A33", at: 0 },
        { c: "#0F1B2E", at: 0.6 },
        { c: "#0A0A0F", at: 1 },
      ]),
    },
    {
      name: "Ember Studio",
      tag: "Amber · coral · wine",
      colors: ["#FDE68A", "#FB923C", "#F472B6", "#7C2D12"],
      background: linear(80, [
        { c: "#2A1206", at: 0 },
        { c: "#1B0F0F", at: 0.6 },
        { c: "#0B0A0C", at: 1 },
      ]),
    },
    {
      name: "Aurora Wash",
      tag: "Mint · cyan · violet",
      colors: ["#34D399", "#67E8F9", "#A78BFA", "#F5F3F7"],
      background: linear(35, [
        { c: "#0C241F", at: 0 },
        { c: "#121A33", at: 0.6 },
        { c: "#0A0A0F", at: 1 },
      ]),
    },
  ];

  SL.Artwork = {
    createDefault: createDefault,
    blank: function () {
      return {
        objects: [],
        background: linear(120, [
          { c: "#1B1324", at: 0 },
          { c: "#120E1C", at: 0.6 },
          { c: "#0B0B10", at: 1 },
        ]),
      };
    },
    templates: templates,
    palettes: palettes,
  };
})();
