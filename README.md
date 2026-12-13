# SketchLab

A browser-based creative design playground for composing abstract posters from gradients,
shapes and type. Built with **plain HTML, CSS and JavaScript** — no frameworks, no build
step, no dependencies to install.

Open `index.html` and you land in a working editor with a finished poster on the canvas.

---

## What it does

**Canvas**
- Drag layers to move them, corner handles to resize, the top handle to rotate.
- Hold **Shift** while dragging to constrain to one axis, while resizing to keep the aspect
  ratio, and while rotating to snap to 15° steps.
- Double-click a text layer to jump straight to its content field.

**Tools**
- Add circles, squares, triangles, stars and editable text.
- Six background swatches, nine gradient presets, a custom colour picker, and per-layer
  gradient fills.
- Six accent colours, opacity and rotation controls.
- Typography: content, font family, weight, size and letter tracking.
- Layer list with select, hide/show and delete, plus front/back ordering.

**Document**
- Undo / redo (60 steps), reset to the starting artwork, and New Canvas.
- Zoom from 50 % to 200 %, click the percentage to jump back to 100 %.
- Export a 2000 × 1400 PNG.

**Persistence**
- The current document is saved to `localStorage` as you work.
- Up to ten snapshots are kept locally and can be restored from **My Creations**.
- Nothing is uploaded anywhere.

---

## Project structure

```
sketchlabb/
├── index.html          # Markup: top bar, workspace, panels, modal, icon sprite
├── css/
│   └── style.css       # Design tokens, layout, components, responsive rules
├── js/
│   ├── core.js         # Utilities, paints, text metrics, presets, store + history
│   ├── artwork.js      # Default poster, templates and palettes (pure data)
│   ├── editor.js       # Canvas renderer, hit-testing, drag/resize/rotate, export
│   └── app.js          # UI wiring: panels, properties, layers, modals, shortcuts
└── README.md
```

Scripts are plain `<script>` tags loaded in order (`core → artwork → editor → app`), so the
project works by double-clicking `index.html` — no server or module loader required.

---

## Running it

**Fastest:** double-click `index.html`.

**Recommended — a local server**, so paths and browser storage behave exactly like production:

```bash
# from the project folder
python -m http.server 8000
# then open http://localhost:8000
```

In VS Code you can also use the **Live Server** extension and choose *Open with Live Server*.

The page uses Google Fonts (Sora, Inter, Instrument Serif). Offline, it falls back to system
fonts; every feature still works.

---

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z`, `Ctrl + Y` | Redo |
| `Ctrl/Cmd + D` | Duplicate selected layer |
| `Ctrl/Cmd + S` | Save a snapshot locally |
| `Delete` / `Backspace` | Delete selected layer |
| Arrow keys | Nudge 1 px (`Shift` = 10 px) |
| `Esc` | Deselect, or close the open dialog |

---

## How the editor works (for future you)

- The artboard is **always 1000 × 700 logical pixels**. The canvas bitmap is scaled to fit
  the stage, so the document never depends on screen size.
- Every layer is a plain object: `{ id, type, x, y, w, h, rotation, opacity, visible, fill, … }`.
  `fill` is either a hex string or `{ type: "linear" | "radial", angle, stops: [{ c, o, at }] }`.
- **Undo/redo is snapshot-based.** `js/core.js` serialises the document and compares it to the
  last committed state, so no-op edits never create history entries.
- **Hit-testing** builds the same path the renderer draws and uses `isPointInPath` /
  `isPointInStroke`, so triangles, stars and blobs are clickable exactly where they appear.
- **Export** re-renders the document into an offscreen canvas at 2× with no selection UI.

To add a new shape: add a case to `pathFor()` in `js/editor.js`, give it an icon in the sprite
in `index.html`, and add a button with `data-add="yourtype"`.
To add a preset: extend `SL.presets.GRADIENTS` in `js/core.js`; the sidebar, the fill grid and
the background grid all read from that one list.

---

## Browser support

Current Chrome, Edge, Firefox and Safari. Uses `ResizeObserver`, pointer events and Canvas
2D composites (`screen`, `multiply`) — all long-standing, widely supported features.

## Status

Not committed or pushed yet. Everything lives in the working tree only.
