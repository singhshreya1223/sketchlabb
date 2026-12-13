/* =========================================================
   SketchLab — js/app.js
   ---------------------------------------------------------
   Wiring for everything outside the canvas:

     - boot + session restore
     - background / gradient preset swatches
     - shape and text tools
     - properties panel bindings
     - layers list
     - toolbar, zoom, reset, export
     - top navigation modals (Explore, My Creations, Inspiration)
     - autosave + local snapshots
     - keyboard shortcuts and mobile panel tabs
   ========================================================= */

(function () {
  "use strict";

  var SL = window.SL;

  var SESSION_KEY = "sketchlab.session.v1";
  var VERSIONS_KEY = "sketchlab.versions.v1";

  var TYPE_NAMES = {
    circle: "Circle",
    rect: "Square",
    triangle: "Triangle",
    star: "Star",
    text: "Text",
    blob: "Blob",
  };

  var LAYER_ICONS = {
    circle: "circle",
    rect: "square",
    triangle: "triangle",
    star: "star",
    text: "text",
    blob: "sparkle",
  };

  var modal = null;
  var lastFocused = null;
  var saveTimer = null;
  var textCommitTimer = null;
  var lastVersionAt = 0;
  var statusDot = null;

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function make(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  /* ------------------------------ feedback ----------------------------- */

  function toast(message) {
    var wrap = $("#toasts");
    if (!wrap) return;

    var node = make("div", "toast");
    var dot = make("span", "toast__dot");
    dot.setAttribute("aria-hidden", "true");
    node.appendChild(dot);
    node.appendChild(document.createTextNode(message));
    wrap.appendChild(node);

    setTimeout(function () {
      node.classList.add("is-leaving");
      setTimeout(function () {
        node.remove();
      }, 220);
    }, 2300);
  }

  function setStatus(text) {
    var pill = $("#save-status");
    if (!pill || !statusDot) return;
    pill.replaceChildren(statusDot, document.createTextNode(text));
  }

  /* ------------------------------- storage ----------------------------- */

  function readVersions() {
    var versions = SL.storage.read(VERSIONS_KEY);
    return Array.isArray(versions) ? versions : [];
  }

  function saveVersion(force) {
    var snapshot = SL.Store.snapshot();
    var versions = readVersions();
    var serialized = JSON.stringify(snapshot);

    if (!force && versions[0] && JSON.stringify(versions[0].state) === serialized) return;

    versions.unshift({
      id: "v" + Date.now(),
      at: Date.now(),
      objects: snapshot.objects.length,
      state: snapshot,
    });

    SL.storage.write(VERSIONS_KEY, versions.slice(0, 10));
  }

  function queueSave() {
    var pill = $("#save-status");
    if (pill) pill.classList.add("is-saving");
    setStatus("Saving…");

    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      var snapshot = SL.Store.snapshot();
      var ok = SL.storage.write(SESSION_KEY, snapshot);
      if (pill) pill.classList.remove("is-saving");
      setStatus(ok ? "Saved locally" : "Not saved");

      if (ok && Date.now() - lastVersionAt > 6000) {
        lastVersionAt = Date.now();
        saveVersion(false);
      }
    }, 600);
  }

  /* ------------------------------- presets ----------------------------- */

  function makeSwatch(color, label, onPick) {
    var button = make("button", "swatch");
    button.type = "button";
    button.style.background = color;
    button.title = color;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", onPick);
    return button;
  }

  function makeGradientChip(preset, onPick) {
    var button = make("button", "gradient-chip");
    button.type = "button";
    button.style.background = SL.paint.css(preset);
    button.title = preset.name;
    button.dataset.paint = JSON.stringify(preset);
    button.setAttribute("aria-label", preset.name + " gradient");
    button.addEventListener("click", onPick);
    return button;
  }

  function buildPresets() {
    var bgSwatches = $("#bg-presets");
    SL.presets.BG_PRESETS.forEach(function (color) {
      bgSwatches.appendChild(
        makeSwatch(color, "Use background " + color, function () {
          SL.Store.setBackground(color);
          SL.Store.commit();
          syncBackground();
          toast("Background set to " + color.toUpperCase());
        })
      );
    });

    var bgGradients = $("#bg-gradients");
    SL.presets.GRADIENTS.forEach(function (preset) {
      bgGradients.appendChild(
        makeGradientChip(preset, function () {
          SL.Store.setBackground(SL.deepClone(preset));
          SL.Store.commit();
          syncBackground();
          toast(preset.name + " applied to the background");
        })
      );
    });

    var accentSwatches = $("#prop-swatches");
    SL.presets.ACCENTS.forEach(function (color) {
      accentSwatches.appendChild(
        makeSwatch(color, "Fill with " + color, function () {
          applyFill(color);
        })
      );
    });

    var fillGradients = $("#prop-gradients");
    SL.presets.GRADIENTS.forEach(function (preset) {
      fillGradients.appendChild(
        makeGradientChip(preset, function () {
          applyFill(SL.deepClone(preset));
        })
      );
    });
  }

  function applyFill(paint) {
    var selected = SL.Store.selected;
    if (!selected) {
      toast("Select a layer first");
      return;
    }
    selected.fill = paint;
    SL.Store.commit();
    SL.emit("changed");
    SL.emit("select");
  }

  /* ------------------------------ properties --------------------------- */

  function setValue(selector, value) {
    var field = $(selector);
    if (!field || document.activeElement === field) return;
    field.value = value;
  }

  function syncProperties() {
    var selected = SL.Store.selected;

    $("#empty-state").hidden = Boolean(selected);
    $("#prop-body").hidden = !selected;
    $("#prop-badge").textContent = selected ? TYPE_NAMES[selected.type] || "Layer" : "Nothing selected";

    if (!selected) return;

    $("#prop-name").textContent = selected.name || "Layer";
    $("#prop-type").textContent = TYPE_NAMES[selected.type] || "Layer";
    $("#prop-preview").style.background = SL.paint.css(selected.fill);

    setValue("#prop-x", Math.round(selected.x));
    setValue("#prop-y", Math.round(selected.y));
    setValue("#prop-w", Math.round(selected.w));
    setValue("#prop-h", Math.round(selected.h));

    var rotation = Math.round(selected.rotation || 0);
    setValue("#prop-rot", rotation);
    $("#prop-rot-label").textContent = rotation + "°";

    var opacity = Math.round((selected.opacity != null ? selected.opacity : 1) * 100);
    setValue("#prop-opacity", opacity);
    $("#prop-opacity-label").textContent = opacity + "%";

    var isText = selected.type === "text";
    var solid = typeof selected.fill === "string" && selected.fill.charAt(0) === "#" ? selected.fill : null;
    if (solid) setValue("#prop-color", solid);
    $("#prop-color-swatch").style.background = SL.paint.css(selected.fill);

    $("#group-text").hidden = !isText;
    if (isText) {
      setValue("#prop-text", selected.text);
      setValue("#prop-font", selected.fontFamily);
      setValue("#prop-weight", String(selected.fontWeight));
      setValue("#prop-size", Math.round(selected.fontSize));
      setValue("#prop-spacing", Math.round(selected.letterSpacing));
    }

    // Text bounds follow the font, so W/H are read-only for text layers.
    $("#prop-w").disabled = isText;
    $("#prop-h").disabled = isText;

    var serialized = JSON.stringify(selected.fill);
    $$("#prop-gradients .gradient-chip").forEach(function (chip) {
      chip.classList.toggle("is-active", chip.dataset.paint === serialized);
    });

    var accent = solid ? solid.toUpperCase() : null;
    $$("#prop-swatches .swatch").forEach(function (swatch) {
      swatch.classList.toggle("is-active", Boolean(accent) && swatch.title.toUpperCase() === accent);
    });
  }

  function syncBackground() {
    var paint = SL.Store.background;
    var swatch = $("#bg-swatch");
    var value = $("#bg-value");
    var colorInput = $("#bg-color");

    swatch.style.background = SL.paint.css(paint);

    if (typeof paint === "string") {
      value.textContent = paint.toUpperCase();
      if (document.activeElement !== colorInput) colorInput.value = paint;
    } else {
      value.textContent = "Gradient";
    }

    var serialized = JSON.stringify(paint);
    $$("#bg-gradients .gradient-chip").forEach(function (chip) {
      chip.classList.toggle("is-active", chip.dataset.paint === serialized);
    });
    $$("#bg-presets .swatch").forEach(function (swatchEl) {
      swatchEl.classList.toggle(
        "is-active",
        typeof paint === "string" && swatchEl.title.toUpperCase() === paint.toUpperCase()
      );
    });
  }

  function commitChange() {
    SL.Store.commit();
    SL.emit("changed");
  }

  /* The background picker lives in its own section, so it keeps its own binding. */
  function bindBackground() {
    var color = $("#bg-color");
    if (!color) return;

    color.addEventListener("input", function () {
      SL.Store.setBackground(color.value, true);
      SL.emit("transform");
      syncBackground();
    });
    color.addEventListener("change", commitChange);
  }

  function bindNumber(selector, apply) {
    var field = $(selector);
    if (!field) return;

    field.addEventListener("input", function () {
      var selected = SL.Store.selected;
      if (!selected) return;
      var value = parseFloat(field.value);
      if (!Number.isFinite(value)) return;
      apply(selected, value);
      SL.emit("transform", selected);
    });

    field.addEventListener("change", function () {
      if (!SL.Store.selected) return;
      commitChange();
    });
  }

  function bindProperties() {
    bindNumber("#prop-x", function (object, value) {
      object.x = value;
    });
    bindNumber("#prop-y", function (object, value) {
      object.y = value;
    });
    bindNumber("#prop-w", function (object, value) {
      object.w = Math.max(12, value);
    });
    bindNumber("#prop-h", function (object, value) {
      object.h = Math.max(12, value);
    });

    var rotation = $("#prop-rot");
    rotation.addEventListener("input", function () {
      var selected = SL.Store.selected;
      if (!selected) return;
      selected.rotation = Number(rotation.value) % 360;
      $("#prop-rot-label").textContent = Math.round(selected.rotation) + "°";
      SL.emit("transform", selected);
    });
    rotation.addEventListener("change", commitChange);

    var opacity = $("#prop-opacity");
    opacity.addEventListener("input", function () {
      var selected = SL.Store.selected;
      if (!selected) return;
      selected.opacity = Number(opacity.value) / 100;
      $("#prop-opacity-label").textContent = Math.round(selected.opacity * 100) + "%";
      SL.emit("transform", selected);
    });
    opacity.addEventListener("change", commitChange);

    var color = $("#prop-color");
    color.addEventListener("input", function () {
      var selected = SL.Store.selected;
      if (!selected) return;
      selected.fill = color.value;
      $("#prop-color-swatch").style.background = color.value;
      SL.emit("transform", selected);
    });
    color.addEventListener("change", commitChange);

    var text = $("#prop-text");
    text.addEventListener("input", function () {
      var selected = SL.Store.selected;
      if (!selected || selected.type !== "text") return;
      selected.text = text.value;
      SL.text.layout(selected);
      SL.emit("transform", selected);
      clearTimeout(textCommitTimer);
      textCommitTimer = setTimeout(commitChange, 700);
    });
    text.addEventListener("blur", function () {
      clearTimeout(textCommitTimer);
      commitChange();
    });

    $("#prop-font").addEventListener("change", function (event) {
      var selected = SL.Store.selected;
      if (!selected || selected.type !== "text") return;
      selected.fontFamily = event.target.value;
      SL.text.layout(selected);
      commitChange();
    });

    $("#prop-weight").addEventListener("change", function (event) {
      var selected = SL.Store.selected;
      if (!selected || selected.type !== "text") return;
      selected.fontWeight = Number(event.target.value);
      SL.text.layout(selected);
      commitChange();
    });

    bindNumber("#prop-size", function (object, value) {
      object.fontSize = SL.clamp(value, 6, 400);
      SL.text.layout(object);
    });
    bindNumber("#prop-spacing", function (object, value) {
      object.letterSpacing = SL.clamp(value, -10, 60);
      SL.text.layout(object);
    });

    $("#btn-duplicate").addEventListener("click", function () {
      if (SL.Editor.duplicateSelected()) toast("Layer duplicated");
    });
    $("#btn-front").addEventListener("click", function () {
      var selected = SL.Store.selected;
      if (selected) {
        SL.Store.reorder(selected.id, "front");
        toast("Layer brought to front");
      }
    });
    $("#btn-back").addEventListener("click", function () {
      var selected = SL.Store.selected;
      if (selected) {
        SL.Store.reorder(selected.id, "back");
        toast("Layer sent to back");
      }
    });
    $("#btn-delete").addEventListener("click", function () {
      if (SL.Editor.removeSelected()) toast("Layer deleted");
    });
  }

  /* -------------------------------- layers ----------------------------- */

  function renderLayers() {
    var list = $("#layers");
    var objects = SL.Store.objects;
    var count = $("#layer-count");

    if (count) count.textContent = objects.length + (objects.length === 1 ? " layer" : " layers");
    if (!list) return;

    list.textContent = "";

    if (!objects.length) {
      var empty = make("li", "layers-empty");
      empty.textContent = "No layers yet — add a shape or text to begin.";
      list.appendChild(empty);
      return;
    }

    objects
      .slice()
      .reverse()
      .forEach(function (object) {
        var row = make("li", "layer");
        row.tabIndex = 0;
        row.dataset.id = object.id;
        row.classList.toggle("is-selected", object.id === SL.Store.selectedId);
        row.classList.toggle("is-hidden", !object.visible);

        var icon = make("span", "layer__icon");
        icon.innerHTML =
          '<svg class="icon" aria-hidden="true"><use href="#i-' +
          (LAYER_ICONS[object.type] || "square") +
          '"></use></svg>';

        var name = make("span", "layer__name");
        name.textContent = object.name || TYPE_NAMES[object.type] || "Layer";

        var actions = make("span", "layer__actions");

        var eye = make("button", "layer__btn");
        eye.type = "button";
        eye.title = object.visible ? "Hide layer" : "Show layer";
        eye.setAttribute("aria-label", eye.title);
        eye.dataset.action = "visibility";
        eye.innerHTML =
          '<svg class="icon" aria-hidden="true"><use href="#i-' +
          (object.visible ? "eye" : "eye-off") +
          '"></use></svg>';

        var remove = make("button", "layer__btn layer__btn--danger");
        remove.type = "button";
        remove.title = "Delete layer";
        remove.setAttribute("aria-label", "Delete layer");
        remove.dataset.action = "delete";
        remove.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg>';

        actions.appendChild(eye);
        actions.appendChild(remove);
        row.appendChild(icon);
        row.appendChild(name);
        row.appendChild(actions);

        row.addEventListener("click", function (event) {
          var button = event.target.closest("[data-action]");
          if (!button) {
            SL.Store.select(object.id);
            return;
          }
          if (button.dataset.action === "visibility") {
            SL.Store.toggleVisible(object.id);
            toast(object.visible ? "Layer shown" : "Layer hidden");
          } else {
            SL.Store.remove(object.id);
            toast("Layer deleted");
          }
        });

        row.addEventListener("keydown", function (event) {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            SL.Store.select(object.id);
          }
        });

        list.appendChild(row);
      });
  }

  /* -------------------------------- tools ------------------------------ */

  function bindTools() {
    $$("[data-add]").forEach(function (button) {
      button.addEventListener("click", function () {
        var type = button.dataset.add;
        var object = SL.Editor.addObject(type);
        toast((type === "text" ? "Text layer" : object.name) + " added");

        if (type === "text") {
          setTimeout(function () {
            SL.emit("focus-text");
          }, 60);
        }
      });
    });
  }

  /* ------------------------------- toolbar ----------------------------- */

  function setDisabled(button, disabled) {
    if (!button) return;
    button.disabled = disabled;
    button.setAttribute("aria-disabled", String(disabled));
  }

  function syncToolbar() {
    var count = SL.Store.objects.length;
    var meta = $("#toolbar-meta");
    if (meta) meta.textContent = count + (count === 1 ? " object" : " objects") + " · 1000 × 700";

    setDisabled($("#btn-undo"), !SL.Store.canUndo);
    setDisabled($("#btn-redo"), !SL.Store.canRedo);

    var zoomLabel = $("#zoom-label");
    if (zoomLabel) zoomLabel.textContent = Math.round(SL.Editor.getZoom() * 100) + "%";
  }

  function bindToolbar() {
    $("#btn-undo").addEventListener("click", function () {
      if (SL.Store.undo()) toast("Undone");
    });
    $("#btn-redo").addEventListener("click", function () {
      if (SL.Store.redo()) toast("Redone");
    });

    $("#btn-zoom-in").addEventListener("click", function () {
      SL.Editor.zoomIn();
    });
    $("#btn-zoom-out").addEventListener("click", function () {
      SL.Editor.zoomOut();
    });
    $("#zoom-label").addEventListener("click", function () {
      SL.Editor.resetZoom();
      toast("Zoom reset to 100%");
    });

    $("#btn-reset").addEventListener("click", function () {
      SL.Store.replace(SL.Artwork.createDefault());
      SL.Store.commit();
      toast("Starting artwork restored");
    });

    $("#btn-download").addEventListener("click", function () {
      SL.Editor.exportPNG();
      toast("PNG exported · 2000 × 1400");
    });

    $("#btn-new-canvas").addEventListener("click", function () {
      SL.Store.replace(SL.Artwork.blank());
      SL.Store.commit();
      toast("New canvas ready");
    });
  }

  /* ------------------------------ modals ------------------------------- */

  function openModal(title, subtitle, build) {
    lastFocused = document.activeElement;
    $("#modal-title").textContent = title;
    $("#modal-sub").textContent = subtitle || "";

    var body = $("#modal-body");
    body.textContent = "";
    build(body);

    modal.hidden = false;
    document.body.style.overflow = "hidden";

    var close = $("#modal [data-close]");
    if (close) setTimeout(function () { close.focus(); }, 40);
  }

  function closeModal() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = "";
    if (lastFocused && lastFocused.focus) lastFocused.focus({ preventScroll: true });
  }

  function setActiveNav(view) {
    $$(".topnav__link").forEach(function (link) {
      link.classList.toggle("is-active", link.dataset.view === view);
    });
  }

  function openView(view) {
    setActiveNav(view);
    if (view === "explore") showExplore();
    else if (view === "creations") showCreations();
    else if (view === "inspiration") showInspiration();
    else if (view === "account") showAccount();
  }

  function showExplore() {
    openModal(
      "Start from a composition",
      "Every template is fully editable — pick one, then make it yours.",
      function (body) {
        var grid = make("div", "template-grid");

        SL.Artwork.templates.forEach(function (template) {
          var doc = template.build();
          var card = make("button", "template-card");
          card.type = "button";

          var preview = document.createElement("canvas");
          preview.setAttribute("aria-hidden", "true");
          card.appendChild(preview);

          var footer = make("div", "template-card__body");
          var textWrap = make("span", "template-card__text");
          var name = make("span", "template-card__name");
          name.textContent = template.name;
          var tag = make("span", "template-card__tag");
          tag.textContent = template.tag;
          textWrap.appendChild(name);
          textWrap.appendChild(tag);

          var cta = make("span", "template-card__cta");
          cta.textContent = "Use →";

          footer.appendChild(textWrap);
          footer.appendChild(cta);
          card.appendChild(footer);

          card.addEventListener("click", function () {
            SL.Store.replace(SL.deepClone(doc));
            SL.Store.commit();
            closeModal();
            toast(template.name + " loaded");
          });

          grid.appendChild(card);
          requestAnimationFrame(function () {
            SL.Editor.renderThumb(preview, doc);
          });
        });

        body.appendChild(grid);
      }
    );
  }

  function formatDate(timestamp) {
    try {
      return new Date(timestamp).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (error) {
      return "Just now";
    }
  }

  function showCreations() {
    var versions = readVersions();

    openModal(
      "My Creations",
      "Snapshots are stored in this browser only — nothing is uploaded.",
      function (body) {
        var head = make("div", "modal-section-title");
        head.appendChild(document.createTextNode("Recent snapshots"));

        var saveNow = make("button", "small-btn");
        saveNow.type = "button";
        saveNow.textContent = "Save snapshot now";
        saveNow.addEventListener("click", function () {
          saveVersion(true);
          closeModal();
          showCreations();
          toast("Snapshot saved");
        });
        head.appendChild(saveNow);
        body.appendChild(head);

        if (!versions.length) {
          var empty = make("p", "version__meta");
          empty.textContent = "No snapshots yet. Make a change — one is saved automatically.";
          body.appendChild(empty);
          return;
        }

        var list = make("div", "version-list");

        versions.forEach(function (version) {
          var row = make("div", "version");

          var thumb = document.createElement("canvas");
          thumb.setAttribute("aria-hidden", "true");
          row.appendChild(thumb);

          var info = make("div", "version__text");
          var name = make("p", "version__name");
          name.textContent = "SketchLab composition";
          var meta = make("p", "version__meta");
          meta.textContent = formatDate(version.at) + " · " + (version.objects || 0) + " objects";
          info.appendChild(name);
          info.appendChild(meta);
          row.appendChild(info);

          var actions = make("div", "version__actions");

          var restore = make("button", "small-btn");
          restore.type = "button";
          restore.textContent = "Restore";
          restore.addEventListener("click", function () {
            SL.Store.replace(SL.deepClone(version.state));
            SL.Store.commit();
            closeModal();
            toast("Snapshot restored");
          });

          var remove = make("button", "small-btn small-btn--ghost");
          remove.type = "button";
          remove.textContent = "Delete";
          remove.addEventListener("click", function () {
            var remaining = readVersions().filter(function (item) {
              return item.id !== version.id;
            });
            SL.storage.write(VERSIONS_KEY, remaining);
            closeModal();
            showCreations();
            toast("Snapshot deleted");
          });

          actions.appendChild(restore);
          actions.appendChild(remove);
          row.appendChild(actions);
          list.appendChild(row);

          requestAnimationFrame(function () {
            SL.Editor.renderThumb(thumb, version.state);
          });
        });

        body.appendChild(list);
      }
    );
  }

  function showInspiration() {
    openModal(
      "Colour inspiration",
      "Apply a palette to the canvas, then recolour layers to match.",
      function (body) {
        var grid = make("div", "palette-grid");

        SL.Artwork.palettes.forEach(function (palette) {
          var card = make("button", "palette-card");
          card.type = "button";

          var preview = make("div", "palette-card__preview");
          preview.style.background = SL.paint.css(palette.background);
          palette.colors.forEach(function (color) {
            var dot = make("span", "palette-card__dot");
            dot.style.background = color;
            preview.appendChild(dot);
          });

          var info = make("div", "palette-card__body");
          var textWrap = make("span", "palette-card__text");
          var name = make("span", "palette-card__name");
          name.textContent = palette.name;
          var meta = make("span", "palette-card__meta");
          meta.textContent = palette.tag;
          textWrap.appendChild(name);
          textWrap.appendChild(meta);

          var cta = make("span", "template-card__cta");
          cta.textContent = "Apply →";

          info.appendChild(textWrap);
          info.appendChild(cta);

          card.appendChild(preview);
          card.appendChild(info);

          card.addEventListener("click", function () {
            SL.Store.setBackground(SL.deepClone(palette.background));
            SL.Store.commit();
            closeModal();
            toast(palette.name + " applied to the background");
          });

          grid.appendChild(card);
        });

        body.appendChild(grid);
      }
    );
  }

  function showAccount() {
    var versions = readVersions();
    var snapshot = SL.Store.snapshot();

    openModal(
      "Studio account",
      "Local-first by design — your artwork never leaves this browser.",
      function (body) {
        var intro = make("p", "version__meta");
        intro.textContent = "Studio Guest · Free plan · no sign-in required";
        body.appendChild(intro);

        var grid = make("div", "account-grid");

        [
          ["Layers on canvas", String(snapshot.objects.length)],
          ["Saved snapshots", String(versions.length)],
          ["Export size", "2000 × 1400"],
          ["Sync", "This device"],
        ].forEach(function (pair) {
          var card = make("div", "stat-card");
          var value = make("p", "stat-card__value");
          value.textContent = pair[1];
          var label = make("p", "stat-card__label");
          label.textContent = pair[0];
          card.appendChild(value);
          card.appendChild(label);
          grid.appendChild(card);
        });

        body.appendChild(grid);
      }
    );
  }

  function bindNavigation() {
    $$("[data-view]").forEach(function (node) {
      node.addEventListener("click", function () {
        openView(node.dataset.view);
      });
    });

    $("#brand").addEventListener("click", function () {
      openView("explore");
    });

    $$("[data-close]").forEach(function (node) {
      node.addEventListener("click", closeModal);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && modal && !modal.hidden) closeModal();

      // Keep keyboard focus inside the open dialog.
      if (event.key === "Tab" && modal && !modal.hidden) {
        var focusables = $$(
          ".modal__panel button, .modal__panel a[href], .modal__panel input, .modal__panel select, .modal__panel textarea"
        ).filter(function (node) {
          return !node.disabled && node.offsetParent !== null;
        });

        if (focusables.length) {
          var first = focusables[0];
          var last = focusables[focusables.length - 1];

          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      }
    });
  }

  /* ------------------------------- mobile ------------------------------ */

  function setPanel(panel) {
    document.body.dataset.panel = panel;
    $$(".mobile-tab").forEach(function (tab) {
      var active = tab.dataset.tab === panel;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
  }

  function bindMobileTabs() {
    $$(".mobile-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        setPanel(tab.dataset.tab);
      });
    });
  }

  /* ------------------------------ keyboard ----------------------------- */

  function bindKeyboard() {
    document.addEventListener("keydown", function (event) {
      var target = event.target;
      var tag = (target.tagName || "").toLowerCase();
      var typing = tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;

      if (event.key === "Escape") {
        if (modal && !modal.hidden) return;
        if (typing) {
          target.blur();
          return;
        }
        SL.Store.select(null);
        return;
      }

      if (typing) return;

      var mod = event.ctrlKey || event.metaKey;
      var key = event.key.toLowerCase();

      if (mod && key === "z") {
        event.preventDefault();
        if (event.shiftKey) SL.Store.redo();
        else SL.Store.undo();
        return;
      }

      if (mod && key === "y") {
        event.preventDefault();
        SL.Store.redo();
        return;
      }

      if (mod && key === "d") {
        event.preventDefault();
        if (SL.Editor.duplicateSelected()) toast("Layer duplicated");
        return;
      }

      if (mod && key === "s") {
        event.preventDefault();
        saveVersion(true);
        toast("Snapshot saved locally");
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (SL.Store.selected) {
          event.preventDefault();
          if (SL.Editor.removeSelected()) toast("Layer deleted");
        }
        return;
      }

      if (event.key.indexOf("Arrow") === 0) {
        if (!SL.Store.selected) return;
        event.preventDefault();
        var step = event.shiftKey ? 10 : 1;
        var dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        var dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        SL.Editor.nudge(dx, dy);
      }
    });
  }

  /* -------------------------------- boot ------------------------------- */

  function syncAll() {
    renderLayers();
    syncProperties();
    syncBackground();
    syncToolbar();
  }

  function bindBus() {
    SL.on("changed", function () {
      renderLayers();
      syncProperties();
      syncBackground();
      syncToolbar();
    });

    SL.on("select", function () {
      renderLayers();
      syncProperties();
    });

    SL.on("transform", function () {
      syncProperties();
    });

    SL.on("history", function () {
      syncToolbar();
      queueSave();
    });

    SL.on("zoom", function () {
      var label = $("#zoom-label");
      if (label) label.textContent = Math.round(SL.Editor.getZoom() * 100) + "%";
    });

    SL.on("focus-text", function () {
      if (window.innerWidth <= 980) setPanel("props");
      var field = $("#prop-text");
      if (field) {
        field.focus();
        field.select();
      }
    });
  }

  function boot() {
    modal = $("#modal");
    statusDot = $("#save-status .status-dot");

    // Sidebar bubbles would be clipped by the scrolling panels, so use titles there.
    $$(".sidebar [data-tooltip]").forEach(function (node) {
      node.title = node.dataset.tooltip;
      node.removeAttribute("data-tooltip");
    });

    var started = false;

    var start = function () {
      if (started) return;
      started = true;

      var saved = SL.storage.read(SESSION_KEY);
      var initial = saved && Array.isArray(saved.objects) ? saved : SL.Artwork.createDefault();

      SL.Store.init(initial.objects, initial.background);
      SL.Editor.init($("#canvas"), $("#canvas-frame"), $("#stage"));

      buildPresets();
      bindTools();
      bindBackground();
      bindProperties();
      bindToolbar();
      bindNavigation();
      bindKeyboard();
      bindMobileTabs();
      bindBus();

      syncAll();
      setStatus("Saved locally");

      // Persist immediately so the document survives a refresh even before
      // the first edit (and so the very first snapshot has something to hold).
      SL.storage.write(SESSION_KEY, SL.Store.snapshot());
      if (!readVersions().length) saveVersion(true);
    };

    // Render immediately with fallback fonts, then correct text metrics once
    // the webfonts arrive. This avoids an empty stage on a slow connection.
    start();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        var hasText = false;
        SL.Store.objects.forEach(function (object) {
          if (object.type === "text") {
            SL.text.layout(object);
            hasText = true;
          }
        });
        if (!hasText) return;
        SL.Store.rebase();
        SL.emit("changed");
        SL.storage.write(SESSION_KEY, SL.Store.snapshot());
      });
    }
  }

  document.addEventListener("DOMContentLoaded", boot, { once: true });
})();
