/* =========================================================
   SketchLab — js/editor.js
   ---------------------------------------------------------
   The canvas engine. It owns:

     - painting every layer (shapes, blobs, text, glows)
     - drawing the selection box, corner handles and rotate handle
     - pointer interactions (select, drag, resize, rotate)
     - zoom and high-resolution PNG export
     - thumbnail rendering for the Explore / My Creations modals

   Everything is drawn in "logical" coordinates: the artboard is
   always 1000 x 700, and the canvas bitmap is scaled to whatever
   size the screen needs. That keeps the document resolution
   independent of the display.
   ========================================================= */

(function () {
  "use strict";

  var SL = window.SL;
  var W = SL.W;
  var H = SL.H;

  var canvas = null;
  var ctx = null;
  var frame = null;
  var stage = null;

  var k = 1; // CSS pixels per logical pixel (used to keep handles constant)
  var zoom = 1;
  var lastFit = -1;
  var observer = null;

  var mode = null; // "drag" | "resize" | "rotate"
  var drag = null;

  var CORNERS = [
    { sx: -1, sy: -1, cursor: "nwse-resize" },
    { sx: 1, sy: -1, cursor: "nesw-resize" },
    { sx: 1, sy: 1, cursor: "nwse-resize" },
    { sx: -1, sy: 1, cursor: "nesw-resize" },
  ];

  var BLOB_RADII = [1, 0.84, 1.03, 0.9, 1.05, 0.86, 0.98, 0.88];

  var hitCanvas = document.createElement("canvas");
  var hitCtx = hitCanvas.getContext("2d");

  /* ------------------------------- paths ------------------------------- */

  function starPath(c, hw, hh) {
    var points = 5;
    var inner = 0.44;
    c.beginPath();
    for (var i = 0; i < points * 2; i += 1) {
      var radius = i % 2 === 0 ? 1 : inner;
      var angle = -Math.PI / 2 + (i * Math.PI) / points;
      var x = Math.cos(angle) * hw * radius;
      var y = Math.sin(angle) * hh * radius;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
  }

  function blobPath(c, hw, hh) {
    var n = BLOB_RADII.length;
    var points = BLOB_RADII.map(function (radius, index) {
      var angle = (index / n) * Math.PI * 2 - Math.PI / 2;
      return { x: Math.cos(angle) * hw * radius, y: Math.sin(angle) * hh * radius };
    });

    function mid(a, b) {
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }

    var start = mid(points[n - 1], points[0]);
    c.beginPath();
    c.moveTo(start.x, start.y);
    for (var i = 0; i < n; i += 1) {
      var current = points[i];
      var next = points[(i + 1) % n];
      var middle = mid(current, next);
      c.quadraticCurveTo(current.x, current.y, middle.x, middle.y);
    }
    c.closePath();
  }

  function pathFor(c, obj) {
    var hw = Math.max(obj.w / 2, 0.5);
    var hh = Math.max(obj.h / 2, 0.5);

    switch (obj.type) {
      case "circle":
        c.beginPath();
        c.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
        break;
      case "triangle":
        c.beginPath();
        c.moveTo(0, -hh);
        c.lineTo(hw, hh);
        c.lineTo(-hw, hh);
        c.closePath();
        break;
      case "star":
        starPath(c, hw, hh);
        break;
      case "blob":
        blobPath(c, hw, hh);
        break;
      case "rect":
      default:
        c.beginPath();
        c.rect(-hw, -hh, obj.w, obj.h);
    }
  }

  /* ------------------------------ painting ----------------------------- */

  function drawText(c, obj) {
    var metrics = SL.text.measure(obj);
    var spacing = obj.letterSpacing || 0;

    c.font = SL.text.fontString(obj);
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillStyle = SL.paint.resolve(c, obj.fill, -obj.w / 2, -obj.h / 2, obj.w, obj.h);

    var y = -metrics.height / 2 + metrics.lineHeight / 2;

    for (var i = 0; i < metrics.lines.length; i += 1) {
      var line = metrics.lines[i];
      var x = -metrics.widths[i] / 2;
      for (var j = 0; j < line.length; j += 1) {
        c.fillText(line[j], x, y);
        x += c.measureText(line[j]).width + spacing;
      }
      y += metrics.lineHeight;
    }
  }

  function drawObject(c, obj) {
    c.save();
    c.translate(obj.x, obj.y);
    c.rotate(((obj.rotation || 0) * Math.PI) / 180);
    c.globalAlpha = obj.opacity != null ? obj.opacity : 1;
    c.globalCompositeOperation = obj.blend || "source-over";

    if (obj.glow) {
      c.shadowColor = obj.glow.color;
      c.shadowBlur = obj.glow.blur || 0;
    }

    if (obj.type === "text") {
      drawText(c, obj);
      c.restore();
      return;
    }

    pathFor(c, obj);

    var fill = SL.paint.resolve(c, obj.fill, -obj.w / 2, -obj.h / 2, obj.w, obj.h);
    if (fill !== "none" && fill !== "transparent") {
      c.fillStyle = fill;
      c.fill();
    }

    if (obj.stroke) {
      c.shadowBlur = 0;
      c.strokeStyle = obj.stroke.color || "#F5F3F7";
      c.lineWidth = obj.stroke.width || 1;
      c.stroke();
    }

    c.restore();
  }

  function paintScene(c, objects, background) {
    c.fillStyle = SL.paint.resolve(c, background, 0, 0, W, H);
    c.fillRect(0, 0, W, H);
    objects.forEach(function (obj) {
      if (obj.visible) drawObject(c, obj);
    });
  }

  /* ----------------------------- selection ----------------------------- */

  function drawSelection(c, obj) {
    var css = 1 / Math.max(k, 0.05); // logical px per CSS px
    var hw = obj.w / 2;
    var hh = obj.h / 2;

    c.save();
    c.translate(obj.x, obj.y);
    c.rotate(((obj.rotation || 0) * Math.PI) / 180);

    c.save();
    c.setLineDash([6 * css, 4 * css]);
    c.lineWidth = 1.4 * css;
    c.strokeStyle = "rgba(167, 139, 250, 0.95)";
    c.strokeRect(-hw, -hh, obj.w, obj.h);
    c.restore();

    CORNERS.forEach(function (corner) {
      c.beginPath();
      c.arc(corner.sx * hw, corner.sy * hh, 4.4 * css, 0, Math.PI * 2);
      c.fillStyle = "#14121d";
      c.fill();
      c.lineWidth = 1.6 * css;
      c.strokeStyle = "#c4b5fd";
      c.stroke();
    });

    var rotateY = -hh - 30 * css;
    c.beginPath();
    c.moveTo(0, -hh);
    c.lineTo(0, rotateY + 5 * css);
    c.lineWidth = 1.4 * css;
    c.strokeStyle = "rgba(167, 139, 250, 0.8)";
    c.stroke();

    c.beginPath();
    c.arc(0, rotateY, 5 * css, 0, Math.PI * 2);
    c.fillStyle = "#14121d";
    c.fill();
    c.strokeStyle = "#c4b5fd";
    c.lineWidth = 1.6 * css;
    c.stroke();

    c.restore();
  }

  /* ------------------------------ rendering ---------------------------- */

  function render() {
    if (!ctx || !canvas || !canvas.width) return;

    var scale = canvas.width / W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);

    paintScene(ctx, SL.Store.objects, SL.Store.background);

    var selected = SL.Store.selected;
    if (selected && selected.visible) drawSelection(ctx, selected);
  }

  function measure() {
    if (!canvas || !frame || !stage) return;

    // Fit the artboard inside the stage, then let zoom multiply that size.
    // Both axes matter: a short window should not crop the poster.
    var styles = getComputedStyle(stage);
    var padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
    var padY = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
    var availableW = stage.clientWidth - padX;
    var availableH = stage.clientHeight - padY;
    var fit = SL.clamp(Math.min(availableW / W, availableH / H), 0.22, 1);

    if (Math.abs(fit - lastFit) > 0.002) {
      lastFit = fit;
      document.documentElement.style.setProperty("--fit", fit.toFixed(4));
    }

    var rect = frame.getBoundingClientRect();
    var cssW = Math.max(1, rect.width);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Keep the bitmap comfortably sized: crisp on retina, not enormous at 200% zoom.
    var bitmapW = Math.round(Math.min(cssW * dpr, 2600));
    var bitmapH = Math.round((bitmapW * H) / W);

    if (canvas.width !== bitmapW || canvas.height !== bitmapH) {
      canvas.width = bitmapW;
      canvas.height = bitmapH;
    }

    k = cssW / W;
    render();
  }

  /* --------------------------- hit testing ----------------------------- */

  function toLogical(event) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * W) / rect.width,
      y: ((event.clientY - rect.top) * H) / rect.height,
    };
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function handlePoints(obj) {
    var css = 1 / Math.max(k, 0.05);
    var hw = obj.w / 2;
    var hh = obj.h / 2;
    var rotation = ((obj.rotation || 0) * Math.PI) / 180;
    var cos = Math.cos(rotation);
    var sin = Math.sin(rotation);

    function toWorld(lx, ly) {
      return { x: obj.x + lx * cos - ly * sin, y: obj.y + lx * sin + ly * cos };
    }

    return {
      corners: CORNERS.map(function (corner) {
        var point = toWorld(corner.sx * hw, corner.sy * hh);
        point.sx = corner.sx;
        point.sy = corner.sy;
        point.cursor = corner.cursor;
        return point;
      }),
      rotate: toWorld(0, -hh - 30 * css),
    };
  }

  function hitObject(obj, point) {
    var rotation = (-(obj.rotation || 0) * Math.PI) / 180;
    var dx = point.x - obj.x;
    var dy = point.y - obj.y;
    var lx = dx * Math.cos(rotation) - dy * Math.sin(rotation);
    var ly = dx * Math.sin(rotation) + dy * Math.cos(rotation);

    if (obj.type === "text") {
      return Math.abs(lx) <= obj.w / 2 + 2 && Math.abs(ly) <= obj.h / 2 + 2;
    }

    hitCtx.setTransform(1, 0, 0, 1, 0, 0);
    hitCtx.translate(obj.x, obj.y);
    hitCtx.rotate(((obj.rotation || 0) * Math.PI) / 180);
    hitCtx.lineWidth = Math.max((obj.stroke && obj.stroke.width) || 1, 12);
    pathFor(hitCtx, obj);

    if (hitCtx.isPointInPath(point.x, point.y)) return true;

    try {
      if (hitCtx.isPointInStroke(point.x, point.y)) return true;
    } catch (error) {
      /* isPointInStroke is unavailable in a few old browsers. */
    }

    return false;
  }

  function pick(point) {
    var objects = SL.Store.objects;
    for (var i = objects.length - 1; i >= 0; i -= 1) {
      if (!objects[i].visible) continue;
      if (hitObject(objects[i], point)) return objects[i];
    }
    return null;
  }

  /* --------------------------- interactions ---------------------------- */

  function onPointerDown(event) {
    if (event.button != null && event.button !== 0) return;

    var point = toLogical(event);
    var selected = SL.Store.selected;
    var threshold = 13 / Math.max(k, 0.05);

    canvas.focus({ preventScroll: true });

    if (selected && selected.visible) {
      var handles = handlePoints(selected);

      if (distance(point, handles.rotate) <= threshold) {
        mode = "rotate";
        drag = { obj: selected, rotation: selected.rotation || 0 };
        capturePointer(event);
        return;
      }

      for (var i = 0; i < handles.corners.length; i += 1) {
        if (distance(point, handles.corners[i]) <= threshold) {
          var corner = handles.corners[i];
          mode = "resize";
          drag = {
            obj: selected,
            cx: selected.x,
            cy: selected.y,
            w0: selected.w,
            h0: selected.h,
            rot: ((selected.rotation || 0) * Math.PI) / 180,
            ax: (-corner.sx * selected.w) / 2,
            ay: (-corner.sy * selected.h) / 2,
            fontSize0: selected.fontSize || 64,
            spacing0: selected.letterSpacing || 0,
          };
          capturePointer(event);
          return;
        }
      }
    }

    var hit = pick(point);

    if (hit) {
      SL.Store.select(hit.id);
      mode = "drag";
      drag = {
        obj: hit,
        startX: point.x,
        startY: point.y,
        originX: hit.x,
        originY: hit.y,
        moved: false,
      };
      canvas.classList.add("is-dragging");
      capturePointer(event);
      render();
      return;
    }

    SL.Store.select(null);
    render();
  }

  function capturePointer(event) {
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      /* pointer capture is a progressive enhancement */
    }
  }

  function onPointerMove(event) {
    if (!mode) {
      updateCursor(event);
      return;
    }

    var point = toLogical(event);
    var obj = drag.obj;

    if (mode === "drag") {
      var dx = point.x - drag.startX;
      var dy = point.y - drag.startY;

      if (event.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }

      obj.x = drag.originX + dx;
      obj.y = drag.originY + dy;
      drag.moved = drag.moved || Math.abs(dx) + Math.abs(dy) > 0.4;
    } else if (mode === "rotate") {
      var angle = (Math.atan2(point.y - obj.y, point.x - obj.x) * 180) / Math.PI + 90;
      if (event.shiftKey) angle = Math.round(angle / 15) * 15;
      obj.rotation = ((angle % 360) + 360) % 360;
    } else if (mode === "resize") {
      applyResize(point, event.shiftKey);
    }

    SL.emit("transform", obj);
  }

  function applyResize(point, lockAspect) {
    var obj = drag.obj;
    var cos = Math.cos(-drag.rot);
    var sin = Math.sin(-drag.rot);
    var dx = point.x - drag.cx;
    var dy = point.y - drag.cy;

    // Pointer position inside the object's un-rotated frame.
    var lx = dx * cos - dy * sin;
    var ly = dx * sin + dy * cos;

    var width = Math.max(16, Math.abs(lx - drag.ax));
    var height = Math.max(16, Math.abs(ly - drag.ay));

    if (lockAspect) {
      var ratio = drag.w0 / drag.h0;
      if (width / height > ratio) height = width / ratio;
      else width = height * ratio;
    }

    var dirX = lx >= drag.ax ? 1 : -1;
    var dirY = ly >= drag.ay ? 1 : -1;
    var centerX = drag.ax + (dirX * width) / 2;
    var centerY = drag.ay + (dirY * height) / 2;
    var worldCos = Math.cos(drag.rot);
    var worldSin = Math.sin(drag.rot);

    obj.w = width;
    obj.h = height;
    obj.x = drag.cx + centerX * worldCos - centerY * worldSin;
    obj.y = drag.cy + centerX * worldSin + centerY * worldCos;

    // Text is sized by its font, not its bounding box.
    if (obj.type === "text") {
      var scale = height / drag.h0;
      obj.fontSize = SL.clamp(drag.fontSize0 * scale, 6, 400);
      obj.letterSpacing = drag.spacing0 * scale;
      SL.text.layout(obj);
    }
  }

  function onPointerUp() {
    if (!mode) return;

    var changed = mode !== "drag" || (drag && drag.moved);
    mode = null;
    drag = null;
    canvas.classList.remove("is-dragging");

    if (changed) {
      SL.Store.commit();
      SL.emit("changed");
    } else {
      render();
    }
  }

  function updateCursor(event) {
    var selected = SL.Store.selected;
    var cursor = "default";
    var point = toLogical(event);
    var threshold = 13 / Math.max(k, 0.05);

    if (selected && selected.visible) {
      var handles = handlePoints(selected);
      if (distance(point, handles.rotate) <= threshold) {
        cursor = "grab";
      } else {
        for (var i = 0; i < handles.corners.length; i += 1) {
          if (distance(point, handles.corners[i]) <= threshold) {
            cursor = handles.corners[i].cursor;
            break;
          }
        }
      }
    }

    if (cursor === "default" && pick(point)) cursor = "move";

    canvas.style.cursor = cursor;
  }

  function onDoubleClick(event) {
    var hit = pick(toLogical(event));
    if (hit && hit.type === "text") {
      SL.Store.select(hit.id);
      SL.emit("focus-text");
    }
  }

  /* ------------------------------ commands ----------------------------- */

  function addObject(type) {
    var index = SL.Store.objects.length % 5;
    var offset = index * 16 - 32;

    var common = {
      x: W / 2 + offset,
      y: H / 2 + offset,
      rotation: 0,
      opacity: 1,
      visible: true,
      blend: "source-over",
      stroke: null,
      glow: null,
    };

    var object;

    if (type === "text") {
      object = Object.assign(
        {
          id: SL.uid(),
          type: "text",
          name: "Text layer",
          text: "Your text",
          fontFamily: "Sora",
          fontSize: 64,
          fontWeight: 700,
          letterSpacing: 0,
          lineHeight: 1.12,
          fill: "#F5F3F7",
          w: 10,
          h: 64,
        },
        common
      );
      SL.text.layout(object);
    } else {
      var names = { circle: "Circle", rect: "Square", triangle: "Triangle", star: "Star" };
      var longest = type === "star" ? 160 : 200;
      var preset = SL.presets.GRADIENTS[index % SL.presets.GRADIENTS.length];

      object = Object.assign(
        {
          id: SL.uid(),
          type: type,
          name: names[type] || "Shape",
          w: longest,
          h: type === "triangle" ? Math.round(longest * 0.9) : longest,
          fill: SL.deepClone(preset),
        },
        common
      );
    }

    SL.Store.add(object);
    return object;
  }

  function removeSelected() {
    var selected = SL.Store.selected;
    if (!selected) return false;
    SL.Store.remove(selected.id);
    return true;
  }

  function duplicateSelected() {
    var selected = SL.Store.selected;
    if (!selected) return null;
    return SL.Store.duplicate(selected.id);
  }

  function nudge(dx, dy) {
    var selected = SL.Store.selected;
    if (!selected) return;
    selected.x += dx;
    selected.y += dy;
    SL.emit("transform", selected);
    SL.Store.commit();
    SL.emit("changed");
  }

  /* -------------------------------- zoom ------------------------------- */

  var ZOOM_STEPS = [0.5, 0.65, 0.8, 1, 1.15, 1.3, 1.5, 1.75, 2];

  function applyZoom(next) {
    zoom = SL.clamp(next, 0.5, 2);
    document.documentElement.style.setProperty("--zoom", String(zoom));
    document.body.classList.toggle("is-zoomed", zoom > 1.001);
    SL.emit("zoom", zoom);
  }

  function zoomIn() {
    var next = ZOOM_STEPS.filter(function (step) {
      return step > zoom + 0.001;
    })[0];
    applyZoom(next || 2);
  }

  function zoomOut() {
    var next = ZOOM_STEPS.slice()
      .reverse()
      .filter(function (step) {
        return step < zoom - 0.001;
      })[0];
    applyZoom(next || 0.5);
  }

  function resetZoom() {
    applyZoom(1);
  }

  /* ------------------------------- export ------------------------------ */

  function exportPNG() {
    var scale = 2; // 2000 x 1400 output
    var out = document.createElement("canvas");
    out.width = W * scale;
    out.height = H * scale;

    var c = out.getContext("2d");
    c.setTransform(scale, 0, 0, scale, 0, 0);
    paintScene(c, SL.Store.objects, SL.Store.background);

    var url = out.toDataURL("image/png");
    var link = document.createElement("a");
    link.href = url;
    link.download = "sketchlab-" + Date.now() + ".png";
    document.body.appendChild(link);
    link.click();
    link.remove();

    return url;
  }

  function renderThumb(element, documentState) {
    if (!element || !documentState) return;

    var width = 400;
    var height = Math.round((width * H) / W);
    element.width = width;
    element.height = height;

    var c = element.getContext("2d");
    c.setTransform(width / W, 0, 0, width / W, 0, 0);
    paintScene(c, documentState.objects || [], documentState.background || "#171126");
  }

  /* -------------------------------- init ------------------------------- */

  function init(canvasElement, frameElement, stageElement) {
    canvas = canvasElement;
    frame = frameElement;
    stage = stageElement;
    ctx = canvas.getContext("2d");

    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(function () {
        measure();
      });
      observer.observe(frame);
      observer.observe(stage);
    }

    window.addEventListener("resize", measure);

    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("dblclick", onDoubleClick);

    SL.on("changed", render);
    SL.on("select", render);
    SL.on("transform", render);
    SL.on("zoom", measure);

    measure();
  }

  SL.Editor = {
    init: init,
    render: render,
    measure: measure,
    addObject: addObject,
    removeSelected: removeSelected,
    duplicateSelected: duplicateSelected,
    nudge: nudge,
    zoomIn: zoomIn,
    zoomOut: zoomOut,
    resetZoom: resetZoom,
    getZoom: function () {
      return zoom;
    },
    exportPNG: exportPNG,
    renderThumb: renderThumb,
  };
})();
