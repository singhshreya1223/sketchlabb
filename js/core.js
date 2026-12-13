/* =========================================================
   SketchLab — js/core.js
   ---------------------------------------------------------
   Shared foundation used by every other script:

     - small utilities and an event bus
     - paint resolution (solid colours + canvas gradients)
     - text measurement (so text layers have real bounds)
     - presets (accent colours, gradients)
     - the document store + undo/redo history
     - localStorage helpers

   The whole app hangs off the global `SL` namespace. This keeps
   things readable without a build step (plain <script> tags).
   ========================================================= */

(function () {
  "use strict";

  var W = 1000;
  var H = 700;

  var SL = (window.SL = window.SL || {});
  SL.W = W;
  SL.H = H;

  /* ----------------------------- utilities ----------------------------- */

  SL.clamp = function (value, min, max) {
    return Math.min(max, Math.max(min, value));
  };

  var counter = 0;
  SL.uid = function (prefix) {
    counter += 1;
    return (prefix || "o") + counter + "_" + Math.random().toString(36).slice(2, 6);
  };

  SL.deepClone = function (value) {
    return JSON.parse(JSON.stringify(value));
  };

  /* ------------------------------ event bus ---------------------------- */

  var listeners = new Map();

  SL.on = function (type, handler) {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(handler);
    return function off() {
      var list = listeners.get(type) || [];
      var index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    };
  };

  SL.emit = function (type, payload) {
    var list = listeners.get(type);
    if (!list) return;
    list.slice().forEach(function (handler) {
      try {
        handler(payload);
      } catch (error) {
        console.error("[SketchLab] listener for '" + type + "' failed", error);
      }
    });
  };

  /* -------------------------------- paints ----------------------------- */

  function hexToRgba(hex, alpha) {
    if (typeof hex !== "string") return "rgba(0, 0, 0, " + alpha + ")";
    var raw = hex.replace("#", "").trim();
    if (raw.length === 3) {
      raw = raw
        .split("")
        .map(function (c) {
          return c + c;
        })
        .join("");
    }
    var number = parseInt(raw, 16);
    if (Number.isNaN(number) || raw.length !== 6) return hex;
    var r = (number >> 16) & 255;
    var g = (number >> 8) & 255;
    var b = number & 255;
    return "rgba(" + r + ", " + g + ", " + b + ", " + alpha + ")";
  }

  SL.paint = {
    rgba: hexToRgba,

    /** Turn a paint into a CSS background value for swatches and previews. */
    css: function (paint) {
      if (!paint) return "transparent";
      if (typeof paint === "string") return paint;
      var stops = (paint.stops || []).map(function (stop, index, all) {
        var at = stop.at != null ? stop.at : all.length === 1 ? 0 : index / (all.length - 1);
        return hexToRgba(stop.c, stop.o != null ? stop.o : 1) + " " + Math.round(at * 100) + "%";
      });
      var joined = stops.join(", ");
      if (paint.type === "radial") {
        return "radial-gradient(circle at 50% 50%, " + joined + ")";
      }
      return "linear-gradient(" + ((paint.angle != null ? paint.angle : 45) + 90) + "deg, " + joined + ")";
    },

    /**
     * Resolve a paint into a Canvas fillStyle.
     * `x0/y0/w/h` describe the box the gradient should span.
     */
    resolve: function (ctx, paint, x0, y0, w, h) {
      if (!paint) return "transparent";
      if (typeof paint === "string") return paint;

      var stops = paint.stops || [];
      var cx = x0 + w / 2;
      var cy = y0 + h / 2;
      var gradient;

      if (paint.type === "radial") {
        gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) / 2 || 1);
      } else {
        var angle = ((paint.angle != null ? paint.angle : 45) * Math.PI) / 180;
        var length = (Math.abs(w * Math.cos(angle)) + Math.abs(h * Math.sin(angle))) / 2 || 1;
        var dx = Math.cos(angle) * length;
        var dy = Math.sin(angle) * length;
        gradient = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
      }

      stops.forEach(function (stop, index) {
        var at = stop.at != null ? stop.at : stops.length === 1 ? 0 : index / (stops.length - 1);
        gradient.addColorStop(SL.clamp(at, 0, 1), hexToRgba(stop.c, stop.o != null ? stop.o : 1));
      });

      return gradient;
    },
  };

  /* ------------------------------- text -------------------------------- */

  var measureCanvas = document.createElement("canvas");
  var measureCtx = measureCanvas.getContext("2d");

  var FAMILY_STACKS = {
    Sora: '"Sora", system-ui, sans-serif',
    Inter: '"Inter", system-ui, sans-serif',
    "Instrument Serif": '"Instrument Serif", Georgia, serif',
    Georgia: 'Georgia, "Times New Roman", serif',
    "Courier New": '"Courier New", ui-monospace, monospace',
  };

  SL.text = {
    fontString: function (obj) {
      var weight = obj.fontWeight || 600;
      var size = obj.fontSize || 64;
      var stack = FAMILY_STACKS[obj.fontFamily] || FAMILY_STACKS.Sora;
      return weight + " " + size + "px " + stack;
    },

    /** Measure a text layer: per-line widths, total width and height. */
    measure: function (obj) {
      var ctx = measureCtx;
      ctx.font = SL.text.fontString(obj);

      var spacing = obj.letterSpacing || 0;
      var lines = String(obj.text != null ? obj.text : "").split("\n");
      var widths = lines.map(function (line) {
        if (!line.length) return 0;
        var total = 0;
        for (var i = 0; i < line.length; i += 1) {
          total += ctx.measureText(line[i]).width + spacing;
        }
        return total - spacing;
      });

      var lineHeight = (obj.fontSize || 64) * (obj.lineHeight || 1.12);
      var width = Math.max(10, Math.max.apply(null, widths));
      var height = Math.max(obj.fontSize || 64, lineHeight * lines.length);

      return { lines: lines, widths: widths, lineHeight: lineHeight, width: width, height: height };
    },

    /** Recalculate and store the layer's bounds (w/h) from its text. */
    layout: function (obj) {
      var metrics = SL.text.measure(obj);
      obj.w = metrics.width;
      obj.h = metrics.height;
      return metrics;
    },
  };

  /* ------------------------------ presets ------------------------------ */

  SL.presets = {
    ACCENTS: ["#A78BFA", "#F472B6", "#FB923C", "#67E8F9", "#F5F3F7", "#FDE68A"],

    BG_PRESETS: ["#101014", "#171126", "#1B1324", "#0D1520", "#1A1016", "#0F1A18"],

    GRADIENTS: [
      {
        name: "Neon Dusk",
        type: "linear",
        angle: 45,
        stops: [
          { c: "#A78BFA", at: 0 },
          { c: "#F472B6", at: 0.5 },
          { c: "#FB923C", at: 1 },
        ],
      },
      {
        name: "Citrus Ice",
        type: "linear",
        angle: 60,
        stops: [
          { c: "#FB923C", at: 0 },
          { c: "#F472B6", at: 0.45 },
          { c: "#67E8F9", at: 1 },
        ],
      },
      {
        name: "Deep Space",
        type: "linear",
        angle: 120,
        stops: [
          { c: "#2A1B4A", at: 0 },
          { c: "#1B1030", at: 0.55 },
          { c: "#0B0B10", at: 1 },
        ],
      },
      {
        name: "Aurora",
        type: "linear",
        angle: 35,
        stops: [
          { c: "#34D399", at: 0 },
          { c: "#67E8F9", at: 0.5 },
          { c: "#A78BFA", at: 1 },
        ],
      },
      {
        name: "Ember",
        type: "linear",
        angle: 80,
        stops: [
          { c: "#FDE68A", at: 0 },
          { c: "#FB923C", at: 0.45 },
          { c: "#BE123C", at: 1 },
        ],
      },
      {
        name: "Violet Haze",
        type: "linear",
        angle: 20,
        stops: [
          { c: "#C4B5FD", at: 0 },
          { c: "#A78BFA", at: 0.4 },
          { c: "#4C1D95", at: 1 },
        ],
      },
      {
        name: "Ocean Ink",
        type: "linear",
        angle: 135,
        stops: [
          { c: "#0EA5E9", at: 0 },
          { c: "#6366F1", at: 0.5 },
          { c: "#111827", at: 1 },
        ],
      },
      {
        name: "Candy Floss",
        type: "linear",
        angle: 55,
        stops: [
          { c: "#FBCFE8", at: 0 },
          { c: "#F472B6", at: 0.5 },
          { c: "#A78BFA", at: 1 },
        ],
      },
      {
        name: "Solar Flare",
        type: "radial",
        angle: 0,
        stops: [
          { c: "#FEF3C7", at: 0 },
          { c: "#FB923C", at: 0.45 },
          { c: "#7C2D12", at: 1 },
        ],
      },
    ],
  };

  /* ------------------------------ storage ------------------------------ */

  SL.storage = {
    read: function (key) {
      try {
        var raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (error) {
        return null;
      }
    },
    write: function (key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (error) {
        return false;
      }
    },
    remove: function (key) {
      try {
        localStorage.removeItem(key);
      } catch (error) {
        /* ignore */
      }
    },
  };

  /* ------------------------------- store ------------------------------- */

  var state = {
    objects: [],
    background: "#171126",
    selectedId: null,
  };

  var past = [];
  var future = [];
  var lastCommitted = "{}";
  var HISTORY_LIMIT = 60;

  function snapshot() {
    return {
      objects: SL.deepClone(state.objects),
      background: SL.deepClone(state.background),
    };
  }

  function serialize() {
    return JSON.stringify(snapshot());
  }

  function restoreFrom(serialized) {
    var data;
    try {
      data = JSON.parse(serialized);
    } catch (error) {
      console.warn("[SketchLab] could not restore snapshot", error);
      return;
    }
    state.objects = Array.isArray(data.objects) ? data.objects : [];
    state.background = data.background != null ? data.background : state.background;
    if (!state.objects.some(function (object) { return object.id === state.selectedId; })) {
      state.selectedId = null;
    }
  }

  var Store = {
    get objects() {
      return state.objects;
    },
    get background() {
      return state.background;
    },
    get selectedId() {
      return state.selectedId;
    },
    get selected() {
      return (
        state.objects.filter(function (object) {
          return object.id === state.selectedId;
        })[0] || null
      );
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },

    init: function (objects, background) {
      state.objects = objects || [];
      state.background = background != null ? background : "#171126";
      state.selectedId = null;
      past = [];
      future = [];
      lastCommitted = serialize();
      SL.emit("history");
    },

    snapshot: snapshot,

    select: function (id) {
      var next = id != null ? id : null;
      if (next === state.selectedId) return;
      state.selectedId = next;
      SL.emit("select");
    },

    add: function (object) {
      state.objects.push(object);
      state.selectedId = object.id;
      Store.commit();
      SL.emit("changed");
      SL.emit("select");
    },

    remove: function (id) {
      var index = state.objects.findIndex(function (object) {
        return object.id === id;
      });
      if (index < 0) return;
      state.objects.splice(index, 1);
      if (state.selectedId === id) state.selectedId = null;
      Store.commit();
      SL.emit("changed");
      SL.emit("select");
    },

    toggleVisible: function (id) {
      var object = state.objects.filter(function (item) {
        return item.id === id;
      })[0];
      if (!object) return;
      object.visible = !object.visible;
      Store.commit();
      SL.emit("changed");
    },

    duplicate: function (id) {
      var source = state.objects.filter(function (object) {
        return object.id === id;
      })[0];
      if (!source) return null;

      var copy = SL.deepClone(source);
      copy.id = SL.uid();
      copy.x += 26;
      copy.y += 26;
      state.objects.push(copy);
      state.selectedId = copy.id;
      Store.commit();
      SL.emit("changed");
      SL.emit("select");
      return copy;
    },

    reorder: function (id, where) {
      var index = state.objects.findIndex(function (object) {
        return object.id === id;
      });
      if (index < 0) return;
      var object = state.objects.splice(index, 1)[0];
      if (where === "front") state.objects.push(object);
      else state.objects.unshift(object);
      Store.commit();
      SL.emit("changed");
    },

    setBackground: function (paint, quiet) {
      state.background = paint;
      if (!quiet) SL.emit("changed");
    },

    /** Replace the whole document (templates, reset, version restore). */
    replace: function (next) {
      state.objects = next.objects || [];
      state.background = next.background != null ? next.background : state.background;
      state.selectedId = null;
      SL.emit("changed");
      SL.emit("select");
    },

    /** Reset the history baseline without adding an entry (used after font load). */
    rebase: function () {
      lastCommitted = serialize();
    },

    commit: function () {
      var current = serialize();
      if (current === lastCommitted) return false;
      past.push(lastCommitted);
      if (past.length > HISTORY_LIMIT) past.shift();
      lastCommitted = current;
      future = [];
      SL.emit("history");
      return true;
    },

    undo: function () {
      if (!past.length) return false;
      future.push(lastCommitted);
      var next = past.pop();
      restoreFrom(next);
      lastCommitted = next;
      SL.emit("changed");
      SL.emit("select");
      SL.emit("history");
      return true;
    },

    redo: function () {
      if (!future.length) return false;
      past.push(lastCommitted);
      var next = future.pop();
      restoreFrom(next);
      lastCommitted = next;
      SL.emit("changed");
      SL.emit("select");
      SL.emit("history");
      return true;
    },
  };

  SL.Store = Store;
})();
