"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => Margins
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var import_view = require("@codemirror/view");
var import_state = require("@codemirror/state");

// anchors.ts
function stamp(text) {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b, 33) ^ c;
  }
  return text.length + "-" + (a >>> 0) + "-" + (b >>> 0);
}
function place(path, doc, from, to = from, id = crypto.randomUUID()) {
  return capture({ path, id, from, to }, doc, stamp(doc));
}
function titlePlace(path) {
  return {
    id: crypto.randomUUID(),
    path,
    title: true,
    from: 0,
    to: 0,
    left: "",
    right: "",
    quote: "",
    stamp: "",
    lost: false
  };
}
function capture(p, doc, sig) {
  p.left = doc.slice(Math.max(0, p.from - 48), p.from);
  p.right = doc.slice(p.to, p.to + 48);
  p.quote = doc.slice(p.from, Math.min(p.to, p.from + 96));
  const key = p.left + p.quote + p.right;
  p.ambiguous = p.to - p.from > p.quote.length || doc.indexOf(key) !== doc.lastIndexOf(key);
  p.stamp = sig;
  p.lost = false;
  delete p.removed;
  return p;
}
function resolve(p, doc, sig = stamp(doc)) {
  if (p.title) {
    p.lost = false;
    return true;
  }
  if (p.stamp === sig) {
    p.lost = false;
    delete p.removed;
    return true;
  }
  p.lost = true;
  if (p.removed || p.ambiguous || p.to - p.from > p.quote.length || !(p.left || p.right))
    return false;
  const key = p.left + p.quote + p.right;
  const i = doc.indexOf(key);
  if (i < 0 || doc.indexOf(key, i + 1) >= 0) return false;
  p.from = i + p.left.length;
  p.to = p.from + p.quote.length;
  capture(p, doc, sig);
  return true;
}
var erasures = /* @__PURE__ */ new WeakMap();
function pointWord(doc, pos) {
  const start = pos ? doc.lastIndexOf("\n", pos - 1) + 1 : 0;
  const end = doc.indexOf("\n", pos);
  return wordRanges(doc.slice(start, end < 0 ? void 0 : end), pos, start).find(
    (w) => w.from < pos && pos < w.to
  );
}
function follow(places, before, after, changes) {
  const prev = stamp(before), next = stamp(after);
  let deleting = after.length < before.length;
  changes.iterChangedRanges((_a, _b, c, d) => {
    if (c !== d) deleting = false;
  });
  for (const p of places) {
    if (p.title) continue;
    let run = erasures.get(p);
    if (run && run.id !== p.id) {
      erasures.delete(p);
      run = void 0;
    }
    if (run && run.original === next) {
      p.from = run.from;
      p.to = run.to;
      capture(p, after, next);
      erasures.delete(p);
      continue;
    }
    if (p.stamp === next) {
      resolve(p, after, next);
      continue;
    }
    if (!resolve(p, before, prev)) {
      resolve(p, after, next);
      continue;
    }
    const { from, to } = p;
    if (deleting && run?.last !== prev) {
      run = { id: p.id, from, to, original: prev, last: prev };
      erasures.set(p, run);
    }
    if (!deleting) erasures.delete(p);
    let removed = false;
    changes.iterChangedRanges((a, b) => {
      if (from === to ? a < from && b > from : a <= from && b >= to) removed = true;
      if (deleting && run && from === to && !run.word && a <= from && b >= from)
        run.word = pointWord(before, from);
    });
    if (deleting && run) {
      run.last = next;
      if (run.word) {
        run.word.from = changes.mapPos(run.word.from, 1);
        run.word.to = changes.mapPos(run.word.to, -1);
        if (run.word.from >= run.word.to) removed = true;
      }
    }
    if (removed) {
      p.lost = true;
      p.removed = true;
      continue;
    }
    p.from = changes.mapPos(from, from === to ? -1 : 1);
    p.to = from === to ? p.from : Math.max(p.from, changes.mapPos(to, -1));
    capture(p, after, next);
  }
}
function wordRanges(line, offset, start = 0) {
  const ranges = [];
  const words = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[-‐‑'’][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;
  for (const match of line.matchAll(words)) {
    const from = start + match.index;
    const to = from + match[0].length;
    if (from < offset && offset < to) return [{ from, to }];
    if (from >= offset) {
      ranges.push({ from, to });
      break;
    }
    ranges[0] = { from, to };
  }
  return ranges;
}

// layout.ts
function bands(items, width, minimum, tolerance) {
  const capacity = Math.max(1, Math.floor((width + 8) / (minimum + 8)));
  const result = [];
  for (let i = 0; i < items.length; ) {
    const first = items[i];
    let end = i + 1;
    while (end < items.length && first.line !== null && first.line === items[end].line && Math.abs(first.y - items[end].y) <= tolerance)
      end++;
    const columns = Math.min(capacity, end - i);
    while (i < end) {
      const stop = Math.min(end, i + columns);
      result.push({ items: items.slice(i, stop), columns });
      i = stop;
    }
  }
  return result;
}

// store.ts
var ROOT = "\u041F\u043E\u043B\u044F \u0440\u0443\u043A\u043E\u043F\u0438\u0441\u0438";
var Notebook = class {
  constructor(io, alert) {
    __publicField(this, "cards", []);
    __publicField(this, "pending", Promise.resolve());
    __publicField(this, "timer");
    __publicField(this, "io");
    __publicField(this, "alert");
    this.io = io;
    this.alert = alert;
  }
  async load(rows) {
    this.cards = await Promise.all(
      rows.map(async (saved) => {
        const row = {
          ...saved,
          kind: saved.kind === "\u041F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u044F" ? "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" : saved.kind
        };
        try {
          const text = await this.io.read(row.path);
          return { ...row, text, base: text };
        } catch {
          return { ...row, text: "", base: "", problem: "\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D" };
        }
      })
    );
  }
  add(anchor, kind = "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438", text = "") {
    const created = Date.now();
    const date = new Date(created).toISOString().replaceAll(":", "-").replace("T", " ").slice(0, 19);
    const path = ROOT + "/" + kind + "/" + date + " " + crypto.randomUUID().slice(0, 12) + ".md";
    const card = {
      kind,
      path,
      created,
      text,
      base: null,
      places: [anchor],
      home: anchor.path
    };
    this.cards.push(card);
    return card;
  }
  here(path) {
    return this.cards.filter(
      (c) => c.places.some((p) => p.path === path) || !c.places.length && c.home === path
    );
  }
  enqueue(fn) {
    const job = this.pending.then(fn);
    this.pending = job.catch((e) => this.alert(String(e)));
    return job;
  }
  writeIndex() {
    const rows = this.cards.filter((c) => c.base !== null).map(({ kind, path, created, places, home }) => ({
      kind,
      path,
      created,
      places: places.map((p) => ({ ...p })),
      home
    }));
    return this.io.index(rows);
  }
  schedule() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.sync(), 350);
  }
  sync() {
    clearTimeout(this.timer);
    return this.enqueue(() => this.writeIndex());
  }
  edit(c, text) {
    c.text = text;
    clearTimeout(c.timer);
    c.timer = window.setTimeout(() => this.save(c), 300);
  }
  save(c) {
    clearTimeout(c.timer);
    return this.enqueue(async () => {
      if (c.problem || c.text === c.base || c.base === null && !c.text.trim() && c.kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438")
        return;
      const text = c.text;
      try {
        if (c.base === null) {
          await this.io.create(c.path, text);
          c.base = text;
          await this.writeIndex();
        } else {
          await this.io.update(c.path, c.base, text);
          c.base = text;
        }
      } catch (e) {
        c.problem = "\u0421\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u043E. " + (e instanceof Error ? e.message : String(e));
        throw new Error(c.problem);
      }
    });
  }
  async remove(c) {
    if (c.kind !== "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" || !this.cards.includes(c)) return;
    await this.save(c);
    await this.enqueue(async () => {
      if (!this.cards.includes(c)) return;
      if (c.problem || c.editing || c.base !== null && c.text !== c.base)
        throw Error("\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430 \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0430\u0441\u044C \u0438\u043B\u0438 \u043D\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0435\u0451 \u043F\u0435\u0440\u0435\u0434 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435\u043C.");
      if (c.base !== null) await this.io.trash(c.path, c.base);
      this.cards = this.cards.filter((item) => item !== c);
      await this.writeIndex();
    });
  }
  flush() {
    for (const c of this.cards.slice()) {
      if (c.base === null && !c.text.trim() && c.kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" && !c.problem) {
        clearTimeout(c.timer);
        this.cards.splice(this.cards.indexOf(c), 1);
      } else if (c.text !== c.base) this.save(c);
    }
    return this.sync();
  }
  refresh(c) {
    return this.enqueue(async () => {
      try {
        const other = await this.io.read(c.path);
        if (other === c.base) return;
        if ((c.editing || c.text !== c.base) && c.text !== other) {
          c.problem = "\u0424\u0430\u0439\u043B \u0438\u0437\u043C\u0435\u043D\u0451\u043D \u0432\u0440\u0443\u0447\u043D\u0443\u044E. \u0421\u043A\u043E\u043F\u0438\u0440\u0443\u0439 \u0432\u0432\u043E\u0434 \u043F\u0435\u0440\u0435\u0434 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u043E\u0439 \u0444\u0430\u0439\u043B\u0430.";
          return;
        }
        c.base = c.text = other;
        delete c.problem;
      } catch {
        c.problem = "\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D";
      }
    });
  }
};

// main.ts
var redraw = import_state.StateEffect.define();
var cmOf = (v) => v.editor.cm;
var norm = (s) => s.replace(/\r\n?/g, "\n");
function action(parent, label, icon, fn) {
  const b = parent.createEl("button", {
    cls: "clickable-icon",
    attr: { "aria-label": label, title: label }
  });
  (0, import_obsidian.setIcon)(b, icon);
  b.onclick = (e) => {
    e.stopPropagation();
    fn();
  };
  return b;
}
var Margins = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    __publicField(this, "book");
    __publicField(this, "view");
    __publicField(this, "path", "");
    __publicField(this, "shown", false);
    __publicField(this, "selected");
    __publicField(this, "origin");
    __publicField(this, "kind", "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438");
    __publicField(this, "panel");
    __publicField(this, "width", 320);
    __publicField(this, "placesOpen", false);
    __publicField(this, "preview");
    __publicField(this, "frame", 0);
    __publicField(this, "titleFocus");
    __publicField(this, "trackFocus", (e) => {
      const target = e.target;
      if (target.matches(".inline-title, .view-header-title")) this.titleFocus = target;
      else if (target.closest(".cm-content")) this.titleFocus = void 0;
    });
    __publicField(this, "sources", /* @__PURE__ */ new Map());
  }
  inTitle() {
    const container = this.view?.containerEl;
    if (!container) return false;
    const focused = container.ownerDocument.activeElement;
    if (focused && container.contains(focused) && focused.matches(".inline-title, .view-header-title"))
      this.titleFocus = focused;
    return !!this.titleFocus && container.contains(this.titleFocus) && !this.cm?.hasFocus;
  }
  detachTitle() {
    this.view?.containerEl.removeEventListener("focusin", this.trackFocus);
    this.view?.containerEl.removeClass("mm-title-active");
    this.titleFocus = void 0;
  }
  titleElement() {
    const box = this.view?.containerEl;
    const inline = box?.querySelector(".inline-title");
    return inline?.getClientRects().length ? inline : box?.querySelector(".view-header-title");
  }
  file(path) {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (!(f instanceof import_obsidian.TFile)) throw Error("\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D");
    return f;
  }
  async onload() {
    const vault = this.app.vault, ws = this.app.workspace;
    const data = await this.loadData();
    this.width = data?.width ?? 320;
    const checkVersion = (file, current, base) => {
      if (current !== base)
        throw Error("\u0424\u0430\u0439\u043B \u0438\u0437\u043C\u0435\u043D\u0451\u043D \u0432\u0440\u0443\u0447\u043D\u0443\u044E. \u0421\u043A\u043E\u043F\u0438\u0440\u0443\u0439 \u0432\u0432\u043E\u0434 \u043F\u0435\u0440\u0435\u0434 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u043E\u0439 \u0444\u0430\u0439\u043B\u0430.");
      for (const leaf of ws.getLeavesOfType("markdown")) {
        const v = leaf.view;
        if (v instanceof import_obsidian.MarkdownView && v.file === file && v.getMode() === "source" && v.editor.getValue() !== norm(base))
          throw Error("\u0412 \u043E\u0442\u043A\u0440\u044B\u0442\u043E\u043C \u0444\u0430\u0439\u043B\u0435 \u0435\u0441\u0442\u044C \u043F\u0440\u0430\u0432\u043A\u0438. \u0421\u043A\u043E\u043F\u0438\u0440\u0443\u0439 \u0432\u0432\u043E\u0434 \u043F\u0435\u0440\u0435\u0434 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u043E\u0439 \u0444\u0430\u0439\u043B\u0430.");
      }
    };
    this.book = new Notebook(
      {
        read: (path) => vault.read(this.file(path)),
        create: async (path, text) => {
          const dir = path.substring(0, path.lastIndexOf("/"));
          if (!vault.getAbstractFileByPath(dir)) await vault.createFolder(dir);
          await vault.create(path, text);
        },
        update: async (path, base, text) => {
          const file = this.file(path);
          const guard = (current) => {
            checkVersion(file, current, base);
            return text;
          };
          await vault.process(file, guard);
        },
        trash: async (path, base) => {
          const file = this.file(path);
          checkVersion(file, await vault.read(file), base);
          if (this.file(path) !== file || file.extension !== "md" || this.book.cards.some((c) => c.places.some((p) => p.path === path)))
            throw Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u043F\u0443\u0442\u044C \u043A \u0444\u0430\u0439\u043B\u0443 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438.");
          await vault.trash(file, false);
        },
        index: (rows) => this.saveData({ rows, width: this.width })
      },
      (message) => {
        new import_obsidian.Notice(message, 8e3);
        this.panel?.render();
      }
    );
    await this.book.load(data?.rows ?? []);
    const host = this;
    this.registerEditorExtension(
      import_view.ViewPlugin.fromClass(
        class {
          constructor(cm) {
            __publicField(this, "decorations");
            this.decorations = host.marks(cm);
          }
          update(u) {
            if (u.docChanged) host.changed(u);
            if (u.docChanged || u.viewportChanged || u.focusChanged || u.startState.field(import_obsidian.editorLivePreviewField, false) !== u.state.field(import_obsidian.editorLivePreviewField, false) || u.transactions.some((t) => t.effects.some((e) => e.is(redraw))))
              this.decorations = host.marks(u.view);
            if (u.view === host.cm && (u.docChanged || u.geometryChanged || u.viewportChanged))
              host.panel?.layout();
          }
        },
        { decorations: (p) => p.decorations }
      )
    );
    this.registerEvent(ws.on("active-leaf-change", () => this.switchView()));
    this.registerEvent(
      ws.on("file-open", () => {
        this.switchView();
        if (this.view && this.cm) {
          this.resolvePlaces();
          this.panel?.render();
          this.repaint();
        }
      })
    );
    this.registerEvent(ws.on("layout-change", () => this.switchView()));
    ws.onLayoutReady(() => this.switchView());
    this.registerEvent(
      vault.on("modify", (f) => {
        const c = this.book.cards.find((c2) => c2.path === f.path);
        if (c) this.book.refresh(c).then(() => this.panel?.render());
      })
    );
    this.registerEvent(
      vault.on("rename", (f, old) => {
        const rename = (s) => s === old || s.startsWith(old + "/") ? f.path + s.slice(old.length) : s;
        for (const c of this.book.cards) {
          c.path = rename(c.path);
          c.home = rename(c.home);
          for (const p of c.places) p.path = rename(p.path);
        }
        if (this.view?.file?.path === rename(this.path)) {
          this.path = this.view.file.path;
          this.panel?.render();
        }
        this.book.schedule();
        this.syncSources(true);
        this.switchView();
      })
    );
    this.registerEvent(
      vault.on("delete", (f) => {
        for (const c of this.book.cards) {
          if (c.path === f.path) c.problem = "\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D";
          for (const p of c.places) if (p.path === f.path) p.lost = true;
        }
        this.syncSources(true);
        this.panel?.render();
      })
    );
    const command = (id, name, fn) => {
      this.addCommand({
        id,
        name,
        checkCallback: (checking) => {
          const v = ws.getActiveViewOfType(import_obsidian.MarkdownView);
          if (!v?.file || v.getMode() !== "source" || this.isRecord(v.file.path)) return false;
          if (!checking) {
            this.attach(v);
            fn();
          }
          return true;
        }
      });
    };
    command("add", "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443", () => this.add());
    command("toggle", "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0438\u043B\u0438 \u0441\u043A\u0440\u044B\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", () => this.toggle());
    command("link", "\u0421\u0432\u044F\u0437\u0430\u0442\u044C \u0441 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u043E\u0439", () => this.link());
    command("cut", "\u0421\u043D\u044F\u0442\u044C \u0432 \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438", () => this.spare(true));
    command("copy", "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0432 \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438 \u043F\u0435\u0440\u0435\u0434 \u043F\u0440\u0430\u0432\u043A\u043E\u0439", () => this.spare(false));
  }
  isRecord(path) {
    return path.startsWith(ROOT + "/") || this.book.cards.some((c) => c.path === path);
  }
  get cm() {
    return this.view && cmOf(this.view);
  }
  // Show backlinks in the note view itself, including notes opened via global search.
  // Never write a generated header into the searchable Markdown.
  syncSources(refresh = false) {
    const open = new Set(this.app.workspace.getLeavesOfType("markdown").map((leaf) => leaf.view));
    for (const [view, { card, el }] of this.sources) {
      if (!refresh && open.has(view) && view.file?.path === card.path && el.parentElement === view.contentEl)
        continue;
      el.remove();
      view.contentEl.removeClass("mm-record");
      this.sources.delete(view);
    }
    for (const view of open) {
      if (!(view instanceof import_obsidian.MarkdownView) || !view.file || this.sources.has(view)) continue;
      const card = this.book.cards.find((c) => c.path === view.file?.path);
      if (!card) continue;
      const el = view.contentEl.createDiv("mm-sources");
      view.contentEl.prepend(el);
      view.contentEl.addClass("mm-record");
      this.sources.set(view, { card, el });
      el.createDiv({
        cls: "mm-info",
        text: card.places.length ? "\u0421\u0432\u044F\u0437\u0430\u043D\u043D\u044B\u0435 \u043C\u0435\u0441\u0442\u0430" : "\u041F\u0440\u0438\u0432\u044F\u0437\u043E\u043A \u043D\u0435\u0442"
      });
      for (const p of card.places) {
        const link = el.createEl("button", {
          cls: "mm-source",
          attr: { title: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043C\u0435\u0441\u0442\u043E \u0432 \u0440\u0443\u043A\u043E\u043F\u0438\u0441\u0438" }
        });
        link.onclick = () => void this.openSource(card, p);
        void this.describe(p, link, "source");
      }
    }
  }
  async describe(p, box, mode) {
    box.createEl("strong", { text: p.path.slice(0, -3) });
    try {
      const f = this.file(p.path);
      if (p.title) {
        box.createDiv({ cls: "mm-info", text: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0437\u0430\u043C\u0435\u0442\u043A\u0438" });
        return;
      }
      const open = this.app.workspace.getLeavesOfType("markdown").map((leaf) => leaf.view).find(
        (v) => v instanceof import_obsidian.MarkdownView && v.file === f && v.getMode() === "source"
      );
      const doc = open ? open.editor.getValue() : norm(await this.app.vault.cachedRead(f));
      if (!box.parentElement) return;
      const q = { ...p };
      if (!resolve(q, doc)) {
        box.createDiv({ text: "\u041D\u0443\u0436\u043D\u0430 \u043F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0430 \xB7 " + p.quote });
        return;
      }
      const headings = this.app.metadataCache.getFileCache(f)?.headings;
      const line = doc.slice(0, q.from).split("\n").length - 1;
      const heading = headings?.filter((a) => a.position.start.line <= line).pop();
      box.createDiv({
        cls: "mm-info",
        text: (heading ? heading.heading + " \xB7 " : "") + "\u0421\u0442\u0440\u043E\u043A\u0430 " + (line + 1)
      });
      const n = mode === "source" ? 320 : mode === "preview" ? 450 : 42;
      const limit = mode === "source" ? 240 : mode === "preview" ? Infinity : 90;
      const text = box.createDiv("mm-fragment");
      const start = q.from === 0 ? 0 : doc.lastIndexOf("\n", q.from - 1) + 1;
      const end = doc.indexOf("\n", q.from);
      const ranges = q.from === q.to ? wordRanges(doc.slice(start, end < 0 ? void 0 : end), q.from, start) : [q];
      let pos = Math.max(0, Math.min(q.from, ranges[0]?.from ?? q.from) - n);
      if (pos) text.appendText("\u2026");
      for (const r of ranges) {
        text.appendText(doc.slice(pos, r.from));
        text.createEl("mark", {
          text: doc.slice(r.from, Math.min(r.to, r.from + limit)) + (r.to - r.from > limit ? "\u2026" : "")
        });
        pos = r.to;
      }
      text.appendText(doc.slice(pos, pos + n) + (doc.length > pos + n ? "\u2026" : ""));
      if (mode === "source" && box === box.parentElement?.querySelector(".mm-source")) {
        requestAnimationFrame(() => {
          const list = box.parentElement, mark = text.querySelector("mark");
          if (!list?.isConnected || !mark || list.scrollTop || !list.clientHeight) return;
          const delta = mark.getBoundingClientRect().top - list.getBoundingClientRect().top;
          if (delta + mark.clientHeight > list.clientHeight)
            list.scrollTop = delta - list.clientHeight / 2;
        });
      }
    } catch {
      box.createDiv({ text: "\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D" });
    }
  }
  async openSource(card, p) {
    try {
      const file = this.file(p.path);
      const ws = this.app.workspace;
      const existing = ws.getLeavesOfType("markdown").find(
        (l) => l.view instanceof import_obsidian.MarkdownView && l.view.file === file && l.view.getMode() === "source"
      );
      const leaf = existing ?? ws.getLeaf("tab");
      if (!existing) await leaf.openFile(file, { active: true, state: { mode: "source" } });
      if (!(leaf.view instanceof import_obsidian.MarkdownView) || leaf.view.file !== file || leaf.view.getMode() !== "source")
        return;
      ws.setActiveLeaf(leaf, { focus: true });
      this.attach(leaf.view);
      this.resolvePlaces();
      this.kind = card.kind;
      this.choose(card, p);
      this.show();
      if (p.lost) new import_obsidian.Notice("\u041C\u0435\u0441\u0442\u043E \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E. \u0412\u044B\u0434\u0435\u043B\u0438 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u0438 \u043D\u0430\u0436\u043C\u0438 \xAB\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C\xBB.");
      else this.jump(card, p);
      this.panel?.reveal(card);
    } catch {
      new import_obsidian.Notice("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0433\u043B\u0430\u0432\u0443 \xAB" + p.path + "\xBB.");
    }
  }
  switchView() {
    const v = this.app.workspace.getActiveViewOfType(import_obsidian.MarkdownView);
    this.syncSources(!!this.view && !!v?.file && this.isRecord(v.file.path));
    if (!v) return;
    if (v.getMode() !== "source" || !v.file || this.isRecord(v.file.path)) {
      this.attach();
      return;
    }
    this.attach(v);
  }
  attach(v) {
    const path = v?.file?.path ?? "";
    if (this.view === v && this.path === path && (!this.panel || this.panel.el.isConnected)) return;
    const old = this.cm;
    this.detachTitle();
    this.panel?.destroy();
    this.panel = void 0;
    this.book.flush();
    this.view = v;
    v?.containerEl.addEventListener("focusin", this.trackFocus);
    this.path = path;
    this.preview = void 0;
    if (this.selected && !this.book.cards.includes(this.selected)) this.selected = void 0;
    this.origin = this.selected?.places.find((p) => p.path === path);
    if (old && old !== this.cm) this.repaint(old);
    if (!v) return;
    this.resolvePlaces();
    if (this.shown) this.show();
  }
  resolvePlaces() {
    const doc = this.cm.state.doc.toString();
    const places = this.here();
    if (places.length) {
      const sig = stamp(doc);
      for (const p of places) resolve(p, doc, sig);
      this.book.schedule();
    }
  }
  here() {
    return this.book.here(this.path).flatMap((c) => c.places.filter((p) => p.path === this.path));
  }
  changed(u) {
    if (u.view !== this.cm || !this.path || this.view?.file?.path !== this.path || u.state.field(import_obsidian.editorInfoField, false)?.file?.path !== this.path)
      return;
    const places = this.here().filter((p) => !p.title);
    if (!places.length) return;
    const before = u.startState.doc.toString(), after = u.state.doc.toString();
    if (before === after) return;
    follow(places, before, after, u.changes);
    this.book.schedule();
    if (this.panel) {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.panel?.render());
    }
  }
  repaint(cm = this.cm) {
    this.view?.containerEl.toggleClass(
      "mm-title-active",
      !!this.panel && !!this.selected?.places.some((p) => p.title && !p.lost && p.path === this.path)
    );
    if (cm)
      queueMicrotask(() => {
        if (cm.dom.isConnected) cm.dispatch({ effects: redraw.of(null) });
      });
  }
  marks(cm) {
    if (!this.panel || cm !== this.cm || !this.selected || !(cm.state.field(import_obsidian.editorLivePreviewField, false) ?? cm.dom.closest(".is-live-preview")))
      return import_view.Decoration.none;
    const ranges = this.selected.places.filter(
      (p) => !p.title && p.path === this.path && !p.lost && p.to <= cm.state.doc.length
    );
    const mark = import_view.Decoration.mark({ class: "mm-highlight" });
    return import_view.Decoration.set(
      ranges.flatMap((p) => {
        if (p.from !== p.to) return [mark.range(p.from, p.to)];
        const line = cm.state.doc.lineAt(p.from);
        return wordRanges(line.text, p.from, line.from).map((r) => mark.range(r.from, r.to));
      }),
      true
    );
  }
  selection() {
    if (this.inTitle()) return titlePlace(this.path);
    const { doc, selection } = this.cm.state;
    return place(this.path, doc.toString(), selection.main.from, selection.main.to);
  }
  // Width changes reflow wrapped lines. Keep the same text at the same screen Y.
  rememberViewport() {
    const cm = this.cm, box = cm.scrollDOM.getBoundingClientRect();
    let pos = cm.state.selection.main.head;
    let y = cm.coordsAtPos(pos)?.top;
    if (y == null || y < box.top || y > box.bottom) {
      pos = cm.posAtCoords({ x: box.left + box.width / 2, y: box.top + box.height / 2 }) ?? cm.viewport.from;
      y = cm.coordsAtPos(pos)?.top;
    }
    const target = y, doc = cm.state.doc, selection = cm.state.selection;
    return () => {
      if (target == null) return;
      let passes = 3;
      const adjust = () => {
        if (this.cm !== cm || cm.state.doc !== doc || !cm.state.selection.eq(selection) || !cm.dom.isConnected)
          return;
        const rect = cm.coordsAtPos(pos);
        if (rect && Math.abs(rect.top - target) > 1) cm.scrollDOM.scrollTop += rect.top - target;
        if (--passes) requestAnimationFrame(adjust);
      };
      requestAnimationFrame(adjust);
    };
  }
  show() {
    this.shown = true;
    if (!this.panel) {
      const restore = this.rememberViewport();
      this.panel = new Panel(this, this.view, this.cm);
      restore();
    }
    this.panel.render();
    this.repaint();
  }
  toggle() {
    if (!this.shown) {
      this.show();
      return;
    }
    const cm = this.cm, restore = this.rememberViewport();
    this.shown = false;
    this.panel?.destroy();
    this.panel = void 0;
    this.book.flush();
    this.choose();
    if (this.inTitle()) this.titleFocus?.focus({ preventScroll: true });
    else cm.focus();
    restore();
  }
  choose(c, p) {
    this.selected = c;
    this.origin = p ?? c?.places.find((a) => a.path === this.path);
    this.preview = void 0;
    this.panel?.active();
    this.repaint();
  }
  add() {
    const p = this.selection();
    this.book.flush();
    const c = this.book.add(p);
    this.kind = c.kind;
    this.choose(c, p);
    this.show();
    this.panel.edit(c);
  }
  link() {
    const c = this.selected;
    if (!c || !this.book.cards.includes(c)) return new import_obsidian.Notice("\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0432\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443.");
    const p = this.selection();
    c.places.push(p);
    this.book.sync();
    this.syncSources(true);
    this.kind = c.kind;
    this.choose(c, p);
    this.show();
    this.panel?.reveal(c);
  }
  move(c, p, a = this.selection()) {
    if (p) {
      delete p.removed;
      delete p.title;
      Object.assign(p, a);
    } else c.places.push(a);
    this.choose(c, p ?? a);
    this.book.sync();
    this.syncSources(true);
    this.panel?.render();
  }
  confirmRemoval(c) {
    if (!this.book.cards.includes(c) || c.kind !== "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438") return;
    const dialog = new import_obsidian.Modal(this.app);
    dialog.titleEl.setText("\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443?");
    const body = dialog.contentEl;
    body.createEl("p", { text: c.text.slice(0, 120) + (c.text.length > 120 ? "\u2026" : "") });
    body.createEl("p", {
      text: "\u0424\u0430\u0439\u043B \u043F\u043E\u043F\u0430\u0434\u0451\u0442 \u0432 \u043A\u043E\u0440\u0437\u0438\u043D\u0443 \u041E\u0431\u0441\u0438\u0434\u0438\u0430\u043D\u0430. \u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430 \u0438\u0441\u0447\u0435\u0437\u043D\u0435\u0442 \u0438\u0437 \u0432\u0441\u0435\u0445 \u0433\u043B\u0430\u0432. \u041F\u0440\u0438\u0432\u044F\u0437\u043E\u043A \u043A \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u044E \u2014 " + c.places.length + ". \u0422\u0435\u043A\u0441\u0442 \u0433\u043B\u0430\u0432 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F."
    });
    const actions = body.createDiv("modal-button-container");
    const cancel = actions.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430" });
    cancel.onclick = () => dialog.close();
    const remove = actions.createEl("button", { cls: "mod-warning", text: "\u0412 \u043A\u043E\u0440\u0437\u0438\u043D\u0443" });
    remove.onclick = async () => {
      remove.disabled = true;
      dialog.close();
      try {
        await this.book.remove(c);
      } catch {
      }
      if (!this.book.cards.includes(c)) {
        if (this.selected === c) this.choose();
        this.syncSources(true);
        this.panel?.render();
      }
    };
    dialog.open();
    cancel.focus();
  }
  unlink(c, p) {
    c.places = c.places.filter((q) => q !== p);
    if (!c.places.length) c.home = this.path;
    this.choose(c);
    this.book.sync();
    this.syncSources(true);
    this.panel?.render();
  }
  jump(c, p) {
    if (p.lost) return;
    if (p.path !== this.path) {
      this.preview = p;
      this.panel?.related();
      return;
    }
    this.choose(c, p);
    if (p.title) {
      this.cm.scrollDOM.scrollTop = 0;
      const title = this.titleElement();
      if (title?.getClientRects().length) title.focus({ preventScroll: true });
      else new import_obsidian.Notice("\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0437\u0430\u043C\u0435\u0442\u043A\u0438 \u0441\u043A\u0440\u044B\u0442\u043E \u0432 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445 \u041E\u0431\u0441\u0438\u0434\u0438\u0430\u043D\u0430.");
      return;
    }
    const cm = this.cm;
    cm.dispatch({
      selection: { anchor: p.from, head: p.to },
      effects: import_view.EditorView.scrollIntoView(p.from, { y: "center" })
    });
    cm.focus();
  }
  async spare(cut) {
    const cm = this.cm, doc = cm.state.doc, path = this.path;
    const p = this.selection(), { from, to } = p;
    if (from === to) return new import_obsidian.Notice("\u0412\u044B\u0434\u0435\u043B\u0438 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u0440\u0443\u043A\u043E\u043F\u0438\u0441\u0438.");
    const raw = await this.app.vault.read(this.file(path)).catch(() => null);
    if (raw === null || this.cm !== cm || this.path !== path || !doc.eq(cm.state.doc))
      return new import_obsidian.Notice("\u0413\u043B\u0430\u0432\u0430 \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0430\u0441\u044C \u0438\u043B\u0438 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u041F\u043E\u0432\u0442\u043E\u0440\u0438 \u043A\u043E\u043C\u0430\u043D\u0434\u0443.");
    const rawOffset = (pos) => {
      let offset = pos;
      for (let i = 0; i < offset; i++)
        if (raw[i] === "\r" && raw[i + 1] === "\n") {
          offset++;
          i++;
        }
      return offset;
    };
    const text = norm(raw) === doc.toString() ? raw.slice(rawOffset(from), rawOffset(to)) : doc.sliceString(from, to, raw.includes("\r\n") ? "\r\n" : "\n");
    const c = this.book.add(cut ? place(path, doc.toString(), from) : p, "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438", text);
    try {
      await this.book.save(c);
      if (c.problem || c.base !== text || await this.app.vault.read(this.file(c.path)) !== text)
        throw Error();
    } catch {
      if (c.base === null) this.book.cards = this.book.cards.filter((x) => x !== c);
      new import_obsidian.Notice("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435. \u0420\u0443\u043A\u043E\u043F\u0438\u0441\u044C \u043D\u0435 \u0442\u0440\u043E\u043D\u0443\u0442\u0430.");
      return;
    }
    if (cut) {
      if (this.cm !== cm || this.path !== path || !cm.state.doc.eq(doc) || this.view?.file?.path !== path)
        return new import_obsidian.Notice("\u041A\u043E\u043F\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430. \u0413\u043B\u0430\u0432\u0430 \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0430\u0441\u044C, \u0442\u0435\u043A\u0441\u0442 \u043E\u0441\u0442\u0430\u0432\u043B\u0435\u043D \u043D\u0430 \u043C\u0435\u0441\u0442\u0435.");
      cm.dispatch({
        changes: { from, to },
        selection: { anchor: from },
        userEvent: "delete.selection"
      });
    }
    if (this.path === path) {
      this.kind = c.kind;
      this.choose(c, c.places[0]);
      this.show();
      this.panel?.reveal(c);
    }
  }
  onunload() {
    this.detachTitle();
    for (const [view, { el }] of this.sources) {
      el.remove();
      view.contentEl.removeClass("mm-record");
    }
    this.sources.clear();
    this.panel?.destroy();
    this.panel = void 0;
    cancelAnimationFrame(this.frame);
    this.book.flush();
  }
};
var Panel = class {
  constructor(host, v, cm) {
    __publicField(this, "host");
    __publicField(this, "cm");
    __publicField(this, "parent");
    __publicField(this, "el");
    __publicField(this, "upper");
    __publicField(this, "list");
    __publicField(this, "stage");
    __publicField(this, "tabs", /* @__PURE__ */ new Map());
    __publicField(this, "rows", /* @__PURE__ */ new Map());
    __publicField(this, "topButton");
    __publicField(this, "clear");
    __publicField(this, "raf", 0);
    __publicField(this, "observer");
    __publicField(this, "scroll", () => {
      this.list.scrollTop = 0;
      this.layout();
    });
    this.host = host;
    this.cm = cm;
    this.parent = v.contentEl;
    this.parent.addClass("mm-split");
    this.el = this.parent.createDiv("mm-panel");
    this.el.style.width = host.width + "px";
    const handle = this.el.createDiv("mm-handle");
    handle.onpointerdown = (e) => {
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (event) => {
        host.width = Math.max(
          235,
          Math.min(
            this.parent.clientWidth * 0.65,
            this.parent.getBoundingClientRect().right - event.clientX
          )
        );
        this.el.style.width = host.width + "px";
      };
      handle.onlostpointercapture = () => {
        handle.onpointermove = null;
        host.book.schedule();
      };
    };
    const bar = this.el.createDiv("mm-bar");
    this.topButton = action(bar, "\u0421\u0432\u044F\u0437\u0430\u043D\u043D\u044B\u0435 \u043C\u0435\u0441\u0442\u0430", "list-tree", () => {
      host.placesOpen = !host.placesOpen;
      host.preview = void 0;
      this.related();
    });
    this.clear = action(bar, "\u0421\u043D\u044F\u0442\u044C \u0432\u044B\u0431\u043E\u0440", "circle-slash", () => host.choose());
    action(bar, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443", "plus", () => host.add());
    action(bar, "\u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", "panel-right-close", () => host.toggle());
    this.upper = this.el.createDiv("mm-upper");
    const tabs = this.el.createDiv("mm-tabs");
    for (const k of ["\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438", "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438"]) {
      const b = tabs.createEl("button", { text: k });
      b.onclick = () => {
        if (host.kind !== k) {
          host.kind = k;
          host.choose();
          host.book.flush();
          this.render();
        }
      };
      this.tabs.set(k, b);
    }
    this.list = this.el.createDiv("mm-list");
    this.stage = this.list.createDiv("mm-stage");
    this.list.addEventListener(
      "wheel",
      (e) => {
        if (e.target instanceof HTMLTextAreaElement) return;
        if (e.deltaY < 0 && this.list.scrollTop <= 0 || e.deltaY > 0 && this.list.scrollTop + this.list.clientHeight >= this.list.scrollHeight - 1) {
          e.preventDefault();
          this.cm.scrollDOM.scrollTop += e.deltaY;
        }
      },
      { passive: false }
    );
    this.list.onclick = (e) => {
      if (e.target === this.stage || e.target === this.list) host.choose();
    };
    this.observer = new ResizeObserver(() => this.layout());
    this.observer.observe(this.list);
    this.observer.observe(cm.scrollDOM);
    cm.scrollDOM.addEventListener("scroll", this.scroll, { passive: true });
  }
  destroy() {
    this.cm.scrollDOM.removeEventListener("scroll", this.scroll);
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    for (const row of this.rows.values()) row.destroy();
    this.el.remove();
    this.parent.removeClass("mm-split");
  }
  primary(c) {
    const current = this.host.origin;
    if (this.host.selected === c && current && current.path === this.host.path && !current.lost && c.places.includes(current))
      return current;
    return c.places.filter((p) => p.path === this.host.path).sort(
      (a, b) => Number(a.lost) - Number(b.lost) || Number(!!b.title) - Number(!!a.title) || a.from - b.from
    )[0];
  }
  render() {
    const h = this.host;
    const here = h.book.here(h.path);
    const cards = here.filter((c) => c.kind === h.kind);
    for (const [k, b] of this.tabs) {
      b.setText(k + " \xB7 " + here.filter((c) => c.kind === k).length);
      b.toggleClass("is-active", h.kind === k);
    }
    for (const [c, row] of this.rows)
      if (!cards.includes(c)) {
        row.destroy();
        this.rows.delete(c);
      }
    this.stage.querySelector(".mm-empty")?.remove();
    if (!cards.length)
      this.stage.createDiv({
        cls: "mm-empty",
        text: h.kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" ? "\u041F\u043E\u0441\u0442\u0430\u0432\u044C \u043A\u0443\u0440\u0441\u043E\u0440 \u0432 \u0442\u0435\u043A\u0441\u0442\u0435 \u0438 \u043D\u0430\u0436\u043C\u0438 \xAB+\xBB." : "\u0412\u044B\u0434\u0435\u043B\u0438 \u0442\u0435\u043A\u0441\u0442 \u0438 \u0432\u044B\u0437\u043E\u0432\u0438 \u043A\u043E\u043C\u0430\u043D\u0434\u0443 \u0434\u043B\u044F \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0435\u0439."
      });
    for (const c of cards) {
      let row = this.rows.get(c);
      if (!row) {
        row = new Row(this, c);
        this.rows.set(c, row);
        this.observer.observe(row.el);
      }
      row.render();
    }
    this.active();
    this.layout();
  }
  active() {
    const h = this.host;
    for (const [c, r] of this.rows) r.el.toggleClass("is-active", c === h.selected);
    this.clear.hidden = !h.selected;
    this.related();
    this.layout();
  }
  related() {
    const h = this.host, c = h.selected;
    this.topButton.toggleClass("is-active", h.placesOpen);
    this.upper.empty();
    this.upper.hidden = !h.placesOpen;
    if (!h.placesOpen) return;
    const header = this.upper.createDiv("mm-heading");
    header.createEl("strong", { text: "\u0421\u0432\u044F\u0437\u0430\u043D\u043D\u044B\u0435 \u043C\u0435\u0441\u0442\u0430" });
    action(header, "\u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u0441\u0432\u044F\u0437\u0430\u043D\u043D\u044B\u0435 \u043C\u0435\u0441\u0442\u0430", "chevron-up", () => {
      h.placesOpen = false;
      this.related();
    });
    if (!c) {
      this.upper.createDiv({ cls: "mm-info", text: "\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443." });
      return;
    }
    if (h.preview) {
      const p = h.preview;
      const back = this.upper.createEl("button", { text: "\u2190 \u041A \u0441\u043F\u0438\u0441\u043A\u0443" });
      back.onclick = () => {
        h.preview = void 0;
        this.related();
      };
      const box = this.upper.createDiv("mm-preview");
      void h.describe(p, box, "preview");
      return;
    }
    const list = c.places.slice().sort((a, b) => Number(a === h.origin) - Number(b === h.origin));
    for (const p of list) {
      const item = this.upper.createDiv("mm-place");
      const a = item.createDiv("mm-place-text");
      if (p === h.origin) a.createDiv({ cls: "mm-info", text: "\u0422\u0435\u043A\u0443\u0449\u0435\u0435 \u043C\u0435\u0441\u0442\u043E" });
      a.onclick = () => h.jump(c, p);
      void h.describe(p, a, "short");
      const tools = item.createDiv("mm-tools");
      if (!p.title && p.path === h.path)
        action(
          tools,
          "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u043A \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044E \u0437\u0430\u043C\u0435\u0442\u043A\u0438",
          "heading",
          () => h.move(c, p, titlePlace(h.path))
        );
      action(tools, "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u0441\u044E\u0434\u0430, \u043A \u043A\u0443\u0440\u0441\u043E\u0440\u0443 \u0438\u043B\u0438 \u0432\u044B\u0434\u0435\u043B\u0435\u043D\u0438\u044E", "move", () => h.move(c, p));
      action(tools, "\u0423\u0431\u0440\u0430\u0442\u044C \u044D\u0442\u0443 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0443", "unlink", () => h.unlink(c, p));
      if (p === h.origin) item.addClass("mm-origin");
    }
    if (!list.length)
      this.upper.createDiv({
        cls: "mm-info",
        text: "\u041F\u0440\u0438\u0432\u044F\u0437\u043E\u043A \u043D\u0435\u0442. \u041F\u043E\u0441\u0442\u0430\u0432\u044C \u043A\u0443\u0440\u0441\u043E\u0440 \u0438 \u0432\u044B\u0437\u043E\u0432\u0438 \xAB\u0421\u0432\u044F\u0437\u0430\u0442\u044C \u0441 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u043E\u0439\xBB."
      });
  }
  edit(c) {
    this.rows.get(c)?.edit();
    this.reveal(c);
  }
  reveal(c) {
    this.layout();
    requestAnimationFrame(() => {
      const r = this.rows.get(c);
      if (!r) return;
      const y = r.el.offsetTop;
      if (y < this.list.scrollTop || y + r.el.offsetHeight > this.list.scrollTop + this.list.clientHeight)
        this.list.scrollTop = Math.max(0, y - 16);
    });
  }
  layout() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (!this.el.isConnected) return;
      const cm = this.cm, top = this.list.getBoundingClientRect().top;
      const base = cm.documentTop - top;
      const inset = top - cm.scrollDOM.getBoundingClientRect().top;
      const visibleHeight = this.list.clientHeight;
      const width = Math.max(1, this.stage.clientWidth - 18);
      const items = Array.from(this.rows, ([c, row]) => {
        const p = this.primary(c);
        let y = Infinity;
        let line = null;
        if (p && !p.lost && p.from <= cm.state.doc.length) {
          if (p.title) {
            line = -1;
            const inline = cm.scrollDOM.querySelector(".inline-title");
            y = inline?.getClientRects().length ? inline.getBoundingClientRect().top - top : 6 - cm.scrollDOM.scrollTop;
          } else {
            line = cm.state.doc.lineAt(p.from).number;
            const rect = cm.coordsAtPos(p.from);
            y = rect ? rect.top - top : base + cm.lineBlockAt(p.from).top;
          }
        }
        return {
          row,
          y,
          line,
          at: line === null ? Infinity : p?.title ? -1 : p?.from ?? Infinity
        };
      }).sort((a, b) => a.at - b.at);
      const rows = bands(
        items,
        width,
        Math.max(240, cm.defaultCharacterWidth * 26),
        cm.defaultLineHeight * 0.45
      );
      for (const band of rows) {
        const w = (width + 8) / band.columns - 8;
        band.items.forEach(({ row }, i) => {
          row.el.style.left = 9 + i * (w + 8) + "px";
          row.el.style.width = w + "px";
        });
      }
      const heights = rows.map(
        (b) => b.items.reduce((height, item) => Math.max(height, item.row.el.offsetHeight), 0)
      );
      let end = -Infinity;
      rows.forEach((band, i) => {
        let y = band.items[0].y;
        if (y < 6 && y + inset >= 0) y = 6;
        else if (y + inset < 0) y += inset;
        const offset = Math.round(Math.max(end, Number.isFinite(y) ? y : 10));
        for (const { row } of band.items) row.el.style.top = offset + "px";
        end = offset + heights[i] + 8;
      });
      this.stage.style.height = Math.max(visibleHeight, Number.isFinite(end) ? end : 0) + "px";
    });
  }
};
var Row = class {
  constructor(panel, c) {
    __publicField(this, "panel");
    __publicField(this, "c");
    __publicField(this, "el");
    __publicField(this, "title");
    __publicField(this, "body");
    __publicField(this, "warning");
    __publicField(this, "input");
    __publicField(this, "component");
    __publicField(this, "last");
    this.panel = panel;
    this.c = c;
    const h = panel.host;
    this.el = panel.stage.createDiv("mm-card");
    const head = this.el.createDiv("mm-heading");
    this.title = head.createDiv("mm-title");
    action(head, "\u041A \u043C\u0435\u0441\u0442\u0443 \u0432 \u0442\u0435\u043A\u0441\u0442\u0435", "locate-fixed", () => {
      const p = panel.primary(c);
      if (p && !p.lost) h.jump(c, p);
      else new import_obsidian.Notice("\u0423\u043A\u0430\u0436\u0438 \u043D\u043E\u0432\u043E\u0435 \u043C\u0435\u0441\u0442\u043E \u0432 \u0442\u0435\u043A\u0441\u0442\u0435 \u0438 \u043D\u0430\u0436\u043C\u0438 \xAB\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C\xBB.");
    });
    action(head, "\u0412\u0441\u0435 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0438", "list-tree", () => {
      h.placesOpen = true;
      h.choose(c, panel.primary(c));
    });
    if (c.kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438")
      action(head, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443", "trash-2", () => h.confirmRemoval(c));
    this.warning = this.el.createDiv("mm-warning");
    this.body = this.el.createDiv("mm-body");
    this.body.addEventListener(
      "click",
      (e) => {
        const a = e.target.closest("a.internal-link");
        const target = a?.getAttribute("data-href");
        if (target) {
          e.stopPropagation();
          e.preventDefault();
          void h.app.workspace.openLinkText(target, c.path, e.ctrlKey || e.metaKey);
        }
      },
      true
    );
    this.el.onclick = (e) => {
      if (h.selected !== c) h.choose(c, panel.primary(c));
      if (e.target.closest("a,button,input,textarea")) return;
      if (this.body.contains(e.target)) {
        const caret = this.body.ownerDocument.caretRangeFromPoint(e.clientX, e.clientY);
        let offset;
        if (caret && this.body.contains(caret.startContainer) && caret.startContainer.nodeType === 3) {
          const fragment = caret.startContainer.textContent ?? "";
          const start = c.text.indexOf(fragment);
          if (start >= 0 && start === c.text.lastIndexOf(fragment))
            offset = start + caret.startOffset;
        }
        this.edit(offset);
      }
    };
  }
  render() {
    const { c, panel } = this, h = panel.host, p = panel.primary(c);
    const local = c.places.filter((q) => q.path === h.path);
    let label = p?.quote;
    if (p && !p.title && p.from === p.to) {
      const context = p.left + p.right;
      label = wordRanges(context, p.left.length).map((r) => context.slice(r.from, r.to)).join(" ");
    }
    this.title.setText(
      c.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438" ? new Date(c.created).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" }) : (p?.title ? "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0437\u0430\u043C\u0435\u0442\u043A\u0438" : (label || p?.right || p?.left || "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430").slice(0, 40)) + (c.places.length > 1 ? " \xB7 " + c.places.length : "")
    );
    this.warning.empty();
    const lost = local.find((q) => q.lost);
    if (!p || lost) {
      if (lost?.removed) this.warning.createDiv({ text: "\u041F\u0440\u0438\u0432\u044F\u0437\u0430\u043D\u043D\u044B\u0439 \u0442\u0435\u043A\u0441\u0442 \u0443\u0434\u0430\u043B\u0451\u043D" });
      const b = this.warning.createEl("button", { text: "\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C" });
      b.title = "\u041A \u043A\u0443\u0440\u0441\u043E\u0440\u0443 \u0438\u043B\u0438 \u0432\u044B\u0434\u0435\u043B\u0435\u043D\u0438\u044E \u0432 \u0440\u0443\u043A\u043E\u043F\u0438\u0441\u0438";
      b.onclick = (e) => {
        e.stopPropagation();
        h.move(c, lost);
      };
    }
    if (c.problem) {
      this.warning.createDiv({ text: c.problem });
      const b = this.warning.createEl("button", { text: "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0438\u0437 \u0444\u0430\u0439\u043B\u0430" });
      b.onclick = async (e) => {
        e.stopPropagation();
        try {
          c.text = c.base = await h.book.io.read(c.path);
          delete c.problem;
          this.render();
        } catch {
          new import_obsidian.Notice("\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D.");
        }
      };
    }
    if (this.input || this.last === c.text) return;
    this.last = c.text;
    this.component?.unload();
    this.body.empty();
    if (!c.text) {
      this.body.setText("\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443\u2026");
      return;
    }
    this.component = new import_obsidian.Component();
    this.component.load();
    const target = this.body.createDiv("markdown-rendered");
    void import_obsidian.MarkdownRenderer.render(h.app, c.text, target, c.path, this.component);
  }
  edit(offset) {
    const { panel, c } = this, h = panel.host;
    if (h.selected !== c) h.choose(c, panel.primary(c));
    if (this.input) return;
    this.component?.unload();
    this.body.empty();
    this.last = void 0;
    c.editing = true;
    const input = this.input = this.body.createEl("textarea", {
      attr: { rows: "1", placeholder: "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443\u2026" }
    });
    input.onfocus = () => {
      if (h.selected !== c) h.choose(c, panel.primary(c));
    };
    input.value = c.text;
    const size = () => {
      input.style.height = "auto";
      input.style.height = input.scrollHeight + 2 + "px";
      panel.layout();
    };
    input.oninput = () => {
      h.book.edit(c, input.value);
      size();
    };
    input.onblur = () => {
      c.editing = false;
      this.input = void 0;
      h.book.save(c);
      if (!c.text.trim() && c.base === null && !c.problem)
        queueMicrotask(() => {
          if (!c.editing && c.base === null && !c.text.trim() && h.book.cards.includes(c)) {
            h.book.cards.splice(h.book.cards.indexOf(c), 1);
            if (h.selected === c) h.choose();
            h.panel?.render();
          }
        });
      this.render();
      panel.layout();
    };
    input.focus({ preventScroll: true });
    if (offset != null) input.setSelectionRange(offset, offset);
    size();
  }
  destroy() {
    this.component?.unload();
    this.c.editing = false;
    this.panel.observer.unobserve(this.el);
    this.el.remove();
  }
};
