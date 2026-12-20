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
var import_state2 = require("@codemirror/state");

// node_modules/diff/libesm/diff/base.js
var Diff = class {
  diff(oldStr, newStr, options = {}) {
    let callback;
    if (typeof options === "function") {
      callback = options;
      options = {};
    } else if ("callback" in options) {
      callback = options.callback;
    }
    const oldString = this.castInput(oldStr, options);
    const newString = this.castInput(newStr, options);
    const oldTokens = this.removeEmpty(this.tokenize(oldString, options));
    const newTokens = this.removeEmpty(this.tokenize(newString, options));
    return this.diffWithOptionsObj(oldTokens, newTokens, options, callback);
  }
  diffWithOptionsObj(oldTokens, newTokens, options, callback) {
    var _a;
    const done = (value) => {
      value = this.postProcess(value, options);
      if (callback) {
        setTimeout(function() {
          callback(value);
        }, 0);
        return void 0;
      } else {
        return value;
      }
    };
    const newLen = newTokens.length, oldLen = oldTokens.length;
    let editLength = 1;
    let maxEditLength = newLen + oldLen;
    if (options.maxEditLength != null) {
      maxEditLength = Math.min(maxEditLength, options.maxEditLength);
    }
    const maxExecutionTime = (_a = options.timeout) !== null && _a !== void 0 ? _a : Infinity;
    const abortAfterTimestamp = Date.now() + maxExecutionTime;
    const bestPath = [{ oldPos: -1, lastComponent: void 0 }];
    let newPos = this.extractCommon(bestPath[0], newTokens, oldTokens, 0, options);
    if (bestPath[0].oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
      return done(this.buildValues(bestPath[0].lastComponent, newTokens, oldTokens));
    }
    let minDiagonalToConsider = -Infinity, maxDiagonalToConsider = Infinity;
    const execEditLength = () => {
      for (let diagonalPath = Math.max(minDiagonalToConsider, -editLength); diagonalPath <= Math.min(maxDiagonalToConsider, editLength); diagonalPath += 2) {
        let basePath;
        const removePath = bestPath[diagonalPath - 1], addPath = bestPath[diagonalPath + 1];
        if (removePath) {
          bestPath[diagonalPath - 1] = void 0;
        }
        let canAdd = false;
        if (addPath) {
          const addPathNewPos = addPath.oldPos - diagonalPath;
          canAdd = addPath && 0 <= addPathNewPos && addPathNewPos < newLen;
        }
        const canRemove = removePath && removePath.oldPos + 1 < oldLen;
        if (!canAdd && !canRemove) {
          bestPath[diagonalPath] = void 0;
          continue;
        }
        if (!canRemove || canAdd && removePath.oldPos < addPath.oldPos) {
          basePath = this.addToPath(addPath, true, false, 0, options);
        } else {
          basePath = this.addToPath(removePath, false, true, 1, options);
        }
        newPos = this.extractCommon(basePath, newTokens, oldTokens, diagonalPath, options);
        if (basePath.oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
          return done(this.buildValues(basePath.lastComponent, newTokens, oldTokens)) || true;
        } else {
          bestPath[diagonalPath] = basePath;
          if (basePath.oldPos + 1 >= oldLen) {
            maxDiagonalToConsider = Math.min(maxDiagonalToConsider, diagonalPath - 1);
          }
          if (newPos + 1 >= newLen) {
            minDiagonalToConsider = Math.max(minDiagonalToConsider, diagonalPath + 1);
          }
        }
      }
      editLength++;
    };
    if (callback) {
      (function exec() {
        setTimeout(function() {
          if (editLength > maxEditLength || Date.now() > abortAfterTimestamp) {
            return callback(void 0);
          }
          if (!execEditLength()) {
            exec();
          }
        }, 0);
      })();
    } else {
      while (editLength <= maxEditLength && Date.now() <= abortAfterTimestamp) {
        const ret = execEditLength();
        if (ret) {
          return ret;
        }
      }
    }
  }
  addToPath(path, added, removed, oldPosInc, options) {
    const last = path.lastComponent;
    if (last && !options.oneChangePerToken && last.added === added && last.removed === removed) {
      return {
        oldPos: path.oldPos + oldPosInc,
        lastComponent: { count: last.count + 1, added, removed, previousComponent: last.previousComponent }
      };
    } else {
      return {
        oldPos: path.oldPos + oldPosInc,
        lastComponent: { count: 1, added, removed, previousComponent: last }
      };
    }
  }
  extractCommon(basePath, newTokens, oldTokens, diagonalPath, options) {
    const newLen = newTokens.length, oldLen = oldTokens.length;
    let oldPos = basePath.oldPos, newPos = oldPos - diagonalPath, commonCount = 0;
    while (newPos + 1 < newLen && oldPos + 1 < oldLen && this.equals(oldTokens[oldPos + 1], newTokens[newPos + 1], options)) {
      newPos++;
      oldPos++;
      commonCount++;
      if (options.oneChangePerToken) {
        basePath.lastComponent = { count: 1, previousComponent: basePath.lastComponent, added: false, removed: false };
      }
    }
    if (commonCount && !options.oneChangePerToken) {
      basePath.lastComponent = { count: commonCount, previousComponent: basePath.lastComponent, added: false, removed: false };
    }
    basePath.oldPos = oldPos;
    return newPos;
  }
  equals(left, right, options) {
    if (options.comparator) {
      return options.comparator(left, right);
    } else {
      return left === right || !!options.ignoreCase && left.toLowerCase() === right.toLowerCase();
    }
  }
  removeEmpty(array) {
    const ret = [];
    for (let i = 0; i < array.length; i++) {
      if (array[i]) {
        ret.push(array[i]);
      }
    }
    return ret;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  castInput(value, options) {
    return value;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  tokenize(value, options) {
    return Array.from(value);
  }
  join(chars) {
    return chars.join("");
  }
  postProcess(changeObjects, options) {
    return changeObjects;
  }
  get useLongestToken() {
    return false;
  }
  buildValues(lastComponent, newTokens, oldTokens) {
    const components = [];
    let nextComponent;
    while (lastComponent) {
      components.push(lastComponent);
      nextComponent = lastComponent.previousComponent;
      delete lastComponent.previousComponent;
      lastComponent = nextComponent;
    }
    components.reverse();
    const componentLen = components.length;
    let componentPos = 0, newPos = 0, oldPos = 0;
    for (; componentPos < componentLen; componentPos++) {
      const component = components[componentPos];
      if (!component.removed) {
        if (!component.added && this.useLongestToken) {
          let value = newTokens.slice(newPos, newPos + component.count);
          value = value.map(function(value2, i) {
            const oldValue = oldTokens[oldPos + i];
            return oldValue.length > value2.length ? oldValue : value2;
          });
          component.value = this.join(value);
        } else {
          component.value = this.join(newTokens.slice(newPos, newPos + component.count));
        }
        newPos += component.count;
        if (!component.added) {
          oldPos += component.count;
        }
      } else {
        component.value = this.join(oldTokens.slice(oldPos, oldPos + component.count));
        oldPos += component.count;
      }
    }
    return components;
  }
};

// node_modules/diff/libesm/diff/character.js
var CharacterDiff = class extends Diff {
};
var characterDiff = new CharacterDiff();
function diffChars(oldStr, newStr, options) {
  return characterDiff.diff(oldStr, newStr, options);
}

// anchors.ts
var import_state = require("@codemirror/state");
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
function typography(text) {
  const edges = [0];
  let key = "";
  const tokens = /--+|\.{3}|[ \t\u00a0\u202f\u2009]+|[\s\S]/g;
  for (const [s] of text.matchAll(tokens)) {
    if (/^[-‐‑‒–—―−]/.test(s)) key += "-";
    else if (/^[«»„“”‟"]/u.test(s)) key += '"';
    else if (/^[‘’‚‛'‹›]/u.test(s)) key += "'";
    else if (/^[ \t\u00a0\u202f\u2009]/.test(s)) key += " ";
    else key += s === "..." ? "\u2026" : s;
    edges.push(edges[edges.length - 1] + s.length);
  }
  return { key, edges };
}
function restoreContext(p, doc, sig, normalized) {
  if (p.ambiguous || p.to - p.from > p.quote.length || !(p.left || p.right || p.quote)) return false;
  const raw = p.left + p.quote + p.right;
  const old = typography(raw);
  const next = normalized ?? typography(doc);
  if (!p.left && !p.right && old.key !== next.key) return false;
  const pos = next.key.indexOf(old.key);
  if (pos < 0 || pos !== next.key.lastIndexOf(old.key)) return false;
  const start = old.edges.indexOf(p.left.length);
  const end = old.edges.indexOf(p.left.length + p.quote.length);
  if (start < 0 || end < 0) return false;
  p.from = next.edges[pos + start];
  p.to = next.edges[pos + end];
  capture(p, doc, sig);
  return true;
}
function resolve(p, doc, sig = stamp(doc)) {
  if (p.title || p.stamp === sig) {
    p.lost = false;
    delete p.removed;
    return true;
  }
  p.lost = true;
  return restoreContext(p, doc, sig);
}
function changesInside(before, after, changes) {
  const edits = [];
  changes.iterChangedRanges((a, b, c, d) => {
    const replacement = after.slice(c, d);
    if (a === b || c === d || b - a === 1 && d - c === 1) {
      edits.push({ from: a, to: b, insert: replacement });
      return;
    }
    const chunks = diffChars(before.slice(a, b), replacement, { maxEditLength: 1024, timeout: 80 });
    if (!chunks) {
      edits.push({ from: a, to: b, insert: replacement });
      return;
    }
    let from = a, to = a, insert = "";
    function flush() {
      if (to !== from || insert) edits.push({ from, to, insert });
      from = to;
      insert = "";
    }
    for (const chunk of chunks) {
      if (chunk.added) insert += chunk.value;
      else if (chunk.removed) to += chunk.value.length;
      else {
        flush();
        to += chunk.value.length;
        from = to;
      }
    }
    flush();
  }, true);
  return import_state.ChangeSet.of(edits, before.length);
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
  if (prev === next) return;
  const replacements = [];
  changes.iterChangedRanges((a, b, c, d) => {
    if (a < b && c < d && (b - a > 1 || d - c > 1)) replacements.push({ from: a, to: b });
  }, true);
  const broad = replacements.length > 0;
  const old = broad ? typography(before) : void 0;
  const updated = broad ? typography(after) : void 0;
  const equivalent = old && updated && old.key === updated.key;
  const positions = equivalent ? new Map(old.edges.map((pos, i) => [pos, updated.edges[i]])) : void 0;
  let diff = changes;
  if (broad && !equivalent) diff = changesInside(before, after, changes);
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
    if (positions) {
      const start = positions.get(from), end = positions.get(to);
      if (start === void 0 || end === void 0) {
        const edge = (pos) => {
          const index = old.edges.findIndex((n) => n >= pos);
          return updated.edges[index];
        };
        p.from = start ?? edge(from);
        p.to = end ?? edge(to);
        if (from !== to && p.from === p.to) {
          p.from = from;
          p.to = to;
          p.lost = true;
          continue;
        }
      } else {
        p.from = start;
        p.to = end;
      }
      capture(p, after, next);
      erasures.delete(p);
      continue;
    }
    if (deleting && run?.last !== prev) {
      run = { id: p.id, from, to, original: prev, last: prev };
      erasures.set(p, run);
    }
    if (!deleting) erasures.delete(p);
    let removed = false;
    let replaced = false;
    const word = from === to ? pointWord(before, from) : void 0;
    diff.iterChangedRanges((a, b, c, d) => {
      if (a < b && (from === to ? a < from && b > from || word && a <= word.from && b >= word.to : a <= from && b >= to)) {
        if (c === d) removed = true;
        else replaced = true;
      }
      if (deleting && run && from === to && !run.word && a <= from && b >= from)
        run.word = pointWord(before, from);
    });
    if (deleting && run) {
      run.last = next;
      if (run.word) {
        run.word.from = diff.mapPos(run.word.from, 1);
        run.word.to = diff.mapPos(run.word.to, -1);
        if (run.word.from >= run.word.to) removed = true;
      }
    }
    const touched = replacements.some((r) => r.from <= to && r.to >= from);
    if (touched && updated && old) {
      const key = typography(p.left + p.quote + p.right).key;
      const ambiguous = updated.key.indexOf(key) !== updated.key.lastIndexOf(key);
      const repeatedBefore = old.key.indexOf(key) !== old.key.lastIndexOf(key);
      if (ambiguous || repeatedBefore && to - from <= 96) {
        p.lost = true;
        delete p.removed;
        continue;
      }
      if (!p.ambiguous && restoreContext(p, after, next, updated)) continue;
    }
    const mappedFrom = diff.mapPos(from, from === to ? -1 : 1);
    const mappedTo = from === to ? mappedFrom : Math.max(mappedFrom, diff.mapPos(to, -1));
    if (from !== to) {
      const start = diff.mapPos(from, -1), end = diff.mapPos(to, 1);
      if ((start !== mappedFrom || end !== mappedTo || replaced) && typography(before.slice(from, to)).key === typography(after.slice(start, end)).key) {
        p.from = start;
        p.to = end;
        capture(p, after, next);
        continue;
      }
    }
    if (touched && !removed && !replaced) {
      const was = typography(before.slice(from, to)).key;
      const now = typography(after.slice(mappedFrom, mappedTo)).key;
      const left = typography(p.left).key.slice(-16);
      const right = typography(p.right).key.slice(0, 16);
      const sameLeft = left.length > 0 && typography(after.slice(Math.max(0, mappedFrom - 64), mappedFrom)).key.endsWith(left);
      const sameRight = right.length > 0 && typography(after.slice(mappedTo, mappedTo + 64)).key.startsWith(right);
      const sameWords = was.replace(/[^\p{L}\p{N}]+/gu, "") === now.replace(/[^\p{L}\p{N}]+/gu, "");
      const exact = was.length > 0 && was === now;
      if (!sameLeft && !sameRight && !exact && !(was && now && sameWords)) {
        p.lost = true;
        delete p.removed;
        continue;
      }
    }
    if (removed || replaced || from !== to && mappedFrom === mappedTo) {
      p.lost = true;
      if (removed && !replaced) p.removed = true;
      else delete p.removed;
      continue;
    }
    p.from = mappedFrom;
    p.to = mappedTo;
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

// mirror.ts
var ROOT = "\u041F\u043E\u043B\u044F \u0440\u0443\u043A\u043E\u043F\u0438\u0441\u0438";
var SUFFIX = ". \u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438";
var ARCHIVE = "9999 _\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438 \u043E\u0442 \u0443\u0434\u0430\u043B\u0451\u043D\u043D\u044B\u0445 \u0433\u043B\u0430\u0432";
var leaf = (path) => path.slice(path.lastIndexOf("/") + 1);
var parent = (path) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
var stem = (path) => leaf(path).replace(/\.md$/i, "");
var under = (path, dir) => path === dir || path.startsWith(dir + "/");
var renamed = (path, old, next) => under(path, old) ? next + path.slice(old.length) : path;
function folders(chapter) {
  const parts = chapter.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}
function directory(home, folder = false, archived = false) {
  const parts = home.split("/");
  const root = folder || parts.length > 1 ? parts.shift() + SUFFIX : ROOT + "/\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438";
  if (!folder) parts[parts.length - 1] = stem(home);
  return [root, ...archived ? [ARCHIVE] : [], ...parts].join("/");
}
function safeName(input) {
  const name = Array.from(
    input.trim().replace(/\.md$/i, "").replace(/[\\/:*?"<>|\[\]#^\x00-\x1f]/g, " ")
  ).slice(0, 60).join("").replace(/^[. ]+|[. ]+$/g, "").replace(/\s+/g, " ");
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name) ? "_" + name : name;
}

// store.ts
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
    return this.insert(anchor.path, [anchor], kind, text);
  }
  addFolder(home, name) {
    return this.insert(home, [], "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438", "", name);
  }
  insert(home, places, kind, text, name) {
    const created = Date.now();
    const date = new Date(created).toISOString().replaceAll(":", "-").replace("T", " ").slice(0, 19);
    const folder = name !== void 0;
    const dir = kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438" ? ROOT + "/" + kind : directory(home, folder);
    const title = safeName(name ?? "") || date + " " + crypto.randomUUID().slice(0, 8);
    let path = dir + "/" + title + ".md";
    for (let i = 2; this.io.exists?.(path) || this.cards.some((c) => c.path === path); i++)
      path = dir + "/" + title + " (" + i + ").md";
    const card = {
      kind,
      path,
      created,
      text,
      base: null,
      places,
      home,
      ...folder ? { folder: true } : {},
      ...kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" ? { mirrored: true } : {}
    };
    this.cards.push(card);
    return card;
  }
  here(path) {
    return this.cards.filter(
      (c) => !c.archived && !c.folder && (c.places.some((p) => p.path === path) || !c.places.length && c.home === path)
    );
  }
  inFolder(path) {
    return this.cards.filter((c) => c.folder && !c.archived && c.home === path);
  }
  // Update identities synchronously, then serialize disk moves with pending edits.
  rename(old, next) {
    const moved = [];
    for (const c of this.cards) {
      c.path = renamed(c.path, old, next);
      if (c.archived && old.includes("/")) continue;
      if (under(c.home, old)) {
        c.home = renamed(c.home, old, next);
        moved.push(c);
      }
      for (const p of c.places) p.path = renamed(p.path, old, next);
    }
    if (moved.length) this.relocate(moved);
    else this.schedule();
  }
  deleted(path) {
    const moved = [];
    for (const c of this.cards) {
      if (under(c.path, path)) c.problem = "\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D";
      if (c.archived) continue;
      if (!c.mirrored) {
        for (const p of c.places) if (under(p.path, path)) p.lost = true;
        continue;
      }
      const remaining = c.places.filter((p) => !under(p.path, path));
      if (under(c.home, path)) {
        if (remaining.length) c.home = remaining[0].path;
        else {
          c.archived = true;
          for (const p of c.places) p.lost = true;
        }
        moved.push(c);
      }
      if (!c.archived) c.places = remaining;
    }
    if (moved.length) this.relocate(moved);
    else this.schedule();
  }
  relocate(cards) {
    return this.enqueue(async () => {
      for (const c of cards) {
        if (!c.mirrored || !this.cards.includes(c)) continue;
        const target = directory(c.home, c.folder, c.archived) + "/" + leaf(c.path);
        if (target === c.path) continue;
        if (c.base === null) c.path = target;
        else if (this.io.move) {
          try {
            c.path = await this.io.move(c.path, target);
          } catch {
            this.alert("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0444\u0430\u0439\u043B \xAB" + c.path + "\xBB.");
          }
        }
      }
      await this.writeIndex();
    });
  }
  enqueue(fn) {
    const job = this.pending.then(fn);
    this.pending = job.catch((e) => this.alert(String(e)));
    return job;
  }
  writeIndex() {
    const rows = this.cards.filter((c) => c.base !== null).map(({ kind, path, created, places, home, folder, mirrored, archived }) => ({
      kind,
      path,
      created,
      places: places.map((p) => ({ ...p })),
      home,
      ...folder ? { folder } : {},
      ...mirrored ? { mirrored } : {},
      ...archived ? { archived } : {}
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
      const text = c.kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" ? c.text.replace(/(\r\n|\n|\r(?!\n))(?:[ \t]*(?:\r\n|\n|\r))+[ \t]*$/, "$1") : c.text;
      c.text = text;
      if (text === c.base) return;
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
var tabsLabels = {
  \u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438: "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438 \u0433\u043B\u0430\u0432\u044B",
  \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438: "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438",
  \u0427\u0430\u0441\u0442\u044C: "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438 \u0432\u0441\u0435\u0439 \u0447\u0430\u0441\u0442\u0438"
};
var order = new Intl.Collator("ru", { numeric: true });
function comparePlaces(a, b) {
  return order.compare(a.path, b.path) || Number(!!b.title) - Number(!!a.title) || a.from - b.from || a.to - b.to;
}
function spans(p, cm) {
  if (p.lost || p.title || p.to > cm.state.doc.length) return [];
  if (p.from !== p.to) return [p];
  const line = cm.state.doc.lineAt(p.from);
  return wordRanges(line.text, p.from, line.from);
}
function shortQuote(p) {
  if (p.title) return "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0433\u043B\u0430\u0432\u044B";
  const context = p.left + p.right;
  const label = p.quote || wordRanges(context, p.left.length).map((r) => context.slice(r.from, r.to)).join(" ");
  return (label || p.right || p.left || "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430").slice(0, 60);
}
var redraw = import_state2.StateEffect.define();
var cmOf = (v) => v.editor.cm;
var norm = (s) => s.replace(/\r\n?/g, "\n");
function action(parent2, label, icon, fn) {
  const b = parent2.createEl("button", {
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
    // Only an explicit card action changes the target of the link command.
    __publicField(this, "highlights", /* @__PURE__ */ new Map());
    __publicField(this, "navigating", false);
    __publicField(this, "pending");
    __publicField(this, "pointerStarted", false);
    __publicField(this, "pointerDown", () => {
      this.pointerStarted = true;
    });
    __publicField(this, "pointerUp", () => {
      if (!this.pointerStarted) return;
      this.pointerStarted = false;
      const cm = this.cm;
      requestAnimationFrame(() => {
        if (cm && this.cm === cm && this.panel && cm.hasFocus) this.cursor(cm, true);
      });
    });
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
    const managed = new Set(data?.managed ?? []);
    const ensure = async (path) => {
      const dir = parent(path);
      if (vault.getAbstractFileByPath(dir)) return;
      const missing = [...folders(dir), dir].filter((d) => !vault.getAbstractFileByPath(d));
      await vault.createFolder(dir);
      missing.forEach((d) => managed.add(d));
    };
    const prune = async (path) => {
      for (let dir = parent(path); dir && managed.has(dir); dir = parent(dir)) {
        const f = vault.getAbstractFileByPath(dir);
        if (!(f instanceof import_obsidian.TFolder) || f.children.length || f.isRoot()) return;
        const entries = await vault.adapter.list(dir);
        if (entries.files.length || entries.folders.length || f.children.length || f.path !== dir)
          return;
        await vault.trash(f, false);
        managed.delete(dir);
      }
    };
    const cleanup = (path) => prune(path).catch(() => {
      new import_obsidian.Notice("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0443\u0431\u0440\u0430\u0442\u044C \u043F\u0443\u0441\u0442\u0443\u044E \u043F\u0430\u043F\u043A\u0443 \xAB" + parent(path) + "\xBB.");
    });
    const checkVersion = (file, current, base) => {
      if (current !== base)
        throw Error("\u0424\u0430\u0439\u043B \u0438\u0437\u043C\u0435\u043D\u0451\u043D \u0432\u0440\u0443\u0447\u043D\u0443\u044E. \u0421\u043A\u043E\u043F\u0438\u0440\u0443\u0439 \u0432\u0432\u043E\u0434 \u043F\u0435\u0440\u0435\u0434 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u043E\u0439 \u0444\u0430\u0439\u043B\u0430.");
      for (const leaf2 of ws.getLeavesOfType("markdown")) {
        const v = leaf2.view;
        if (v instanceof import_obsidian.MarkdownView && v.file === file && v.getMode() === "source" && v.editor.getValue() !== norm(base))
          throw Error("\u0412 \u043E\u0442\u043A\u0440\u044B\u0442\u043E\u043C \u0444\u0430\u0439\u043B\u0435 \u0435\u0441\u0442\u044C \u043F\u0440\u0430\u0432\u043A\u0438. \u0421\u043A\u043E\u043F\u0438\u0440\u0443\u0439 \u0432\u0432\u043E\u0434 \u043F\u0435\u0440\u0435\u0434 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u043E\u0439 \u0444\u0430\u0439\u043B\u0430.");
      }
    };
    this.book = new Notebook(
      {
        read: (path) => vault.read(this.file(path)),
        create: async (path, text) => {
          await ensure(path);
          await vault.create(path, text);
        },
        exists: (path) => !!vault.getAbstractFileByPath(path),
        move: async (from, to) => {
          const file = this.file(from);
          await ensure(to);
          let dest = to;
          for (let i = 2; vault.getAbstractFileByPath(dest) && vault.getAbstractFileByPath(dest) !== file; i++)
            dest = to.slice(0, -3) + " (" + i + ").md";
          if (file.path !== from) throw Error("\u041F\u0443\u0442\u044C \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0441\u044F");
          await vault.rename(file, dest);
          await cleanup(from);
          return file.path;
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
          await cleanup(path);
        },
        index: (rows) => this.saveData({ rows, width: this.width, managed: [...managed] })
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
            else if (u.selectionSet && u.view === host.cm && u.view.hasFocus && !host.navigating)
              host.cursor(u.view, false);
            if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || u.startState.field(import_obsidian.editorLivePreviewField, false) !== u.state.field(import_obsidian.editorLivePreviewField, false) || u.transactions.some((t) => t.effects.some((e) => e.is(redraw))))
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
        this.book.rename(old, f.path);
        if (this.view?.file?.path === renamed(this.path, old, f.path))
          this.path = this.view.file.path;
        this.panel?.render();
        this.syncSources(true);
        this.switchView();
      })
    );
    this.registerEvent(
      vault.on("delete", (f) => {
        this.book.deleted(f.path);
        managed.delete(f.path);
        if (this.pending && under(this.path, f.path)) this.pending = void 0;
        if (this.selected?.archived) this.choose();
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
    return path.split("/")[0].endsWith(SUFFIX) || path.startsWith(ROOT + "/") || this.book.cards.some((c) => c.path === path);
  }
  get cm() {
    return this.view && cmOf(this.view);
  }
  // Show backlinks in the note view itself, including notes opened via global search.
  // Never write a generated header into the searchable Markdown.
  syncSources(refresh = false) {
    const open = new Set(this.app.workspace.getLeavesOfType("markdown").map((leaf2) => leaf2.view));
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
        text: card.archived ? "\u0418\u0437 \u0443\u0434\u0430\u043B\u0451\u043D\u043D\u043E\u0433\u043E \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 \u0438\u043B\u0438 \u0433\u043B\u0430\u0432\u044B \xB7 " + card.home : card.folder ? "\u041A \u043F\u0430\u043F\u043A\u0435 \xAB" + card.home + "\xBB" : card.places.length ? "\u0421\u0432\u044F\u0437\u0430\u043D\u043D\u044B\u0435 \u043C\u0435\u0441\u0442\u0430" : "\u041F\u0440\u0438\u0432\u044F\u0437\u043E\u043A \u043D\u0435\u0442"
      });
      if (card.archived) continue;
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
    box.createEl("strong", { text: mode === "source" ? p.path.slice(0, -3) : stem(p.path) });
    try {
      const f = this.file(p.path);
      if (p.title) {
        box.createEl("mark", { text: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0433\u043B\u0430\u0432\u044B" });
        return;
      }
      const open = this.app.workspace.getLeavesOfType("markdown").map((leaf2) => leaf2.view).find(
        (v) => v instanceof import_obsidian.MarkdownView && v.file === f && v.getMode() === "source"
      );
      const doc = norm(open ? open.editor.getValue() : await this.app.vault.cachedRead(f));
      if (!box.parentElement) return;
      const q = { ...p };
      if (!resolve(q, doc)) {
        box.createDiv({
          text: (p.removed ? "\u041F\u0440\u0438\u0432\u044F\u0437\u0430\u043D\u043D\u044B\u0439 \u0442\u0435\u043A\u0441\u0442 \u0443\u0434\u0430\u043B\u0451\u043D" : "\u041D\u0443\u0436\u043D\u0430 \u043F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0430") + " \xB7 " + shortQuote(p)
        });
        return;
      }
      if (mode === "source") {
        const headings = this.app.metadataCache.getFileCache(f)?.headings;
        const line = doc.slice(0, q.from).split("\n").length - 1;
        const heading = headings?.filter((a) => a.position.start.line <= line).pop();
        box.createDiv({
          cls: "mm-info",
          text: (heading ? heading.heading + " \xB7 " : "") + "\u0421\u0442\u0440\u043E\u043A\u0430 " + (line + 1)
        });
      }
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
      const leaf2 = existing ?? ws.getLeaf("tab");
      if (!existing) await leaf2.openFile(file, { active: true, state: { mode: "source" } });
      if (!(leaf2.view instanceof import_obsidian.MarkdownView) || leaf2.view.file !== file || leaf2.view.getMode() !== "source")
        return;
      ws.setActiveLeaf(leaf2, { focus: true });
      this.attach(leaf2.view);
      this.resolvePlaces();
      this.panel?.reset();
      this.kind = card.kind;
      this.choose(card, p);
      this.show();
      if (p.lost) new import_obsidian.Notice("\u041C\u0435\u0441\u0442\u043E \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E. \u041D\u0430\u0436\u043C\u0438 \xAB\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C\xBB, \u0437\u0430\u0442\u0435\u043C \u0443\u043A\u0430\u0436\u0438 \u043C\u0435\u0441\u0442\u043E.");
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
    this.unwatch();
    this.highlights.clear();
    this.pending = void 0;
    this.placesOpen = false;
    this.detachTitle();
    this.panel?.destroy();
    this.panel = void 0;
    this.book.flush();
    this.view = v;
    v?.containerEl.addEventListener("focusin", this.trackFocus);
    this.path = path;
    this.cm?.contentDOM.addEventListener("pointerdown", this.pointerDown);
    this.cm?.contentDOM.addEventListener("pointerup", this.pointerUp);
    this.preview = void 0;
    if (this.selected && !this.book.cards.includes(this.selected)) this.selected = void 0;
    this.origin = this.selected?.places.filter((p) => p.path === path && !p.lost).sort(comparePlaces)[0];
    if (old && old !== this.cm) this.repaint(old);
    if (!v) return;
    this.resolvePlaces();
    if (this.shown) this.show();
  }
  unwatch() {
    this.pointerStarted = false;
    this.cm?.contentDOM.removeEventListener("pointerdown", this.pointerDown);
    this.cm?.contentDOM.removeEventListener("pointerup", this.pointerUp);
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
    if (this.pending) {
      this.pending.candidate = void 0;
      this.panel?.prompt();
    }
    const places = this.here().filter((p) => !p.title);
    if (!places.length) return;
    const before = u.startState.doc.toString(), after = u.state.doc.toString();
    if (before === after) return;
    if (u.startState.field(import_obsidian.editorInfoField, false)?.file?.path !== this.path) {
      this.resolvePlaces();
      return;
    }
    follow(places, before, after, u.changes);
    for (const [card, p] of this.highlights)
      if (p.lost) {
        const remaining = card.places.find((a) => !a.lost && a.path === this.path);
        if (remaining) this.highlights.set(card, remaining);
        else this.highlights.delete(card);
      }
    this.book.schedule();
    if (this.panel) {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.panel?.render());
    }
  }
  cursor(cm, pointer) {
    if (!this.panel || this.navigating || this.cm !== cm || cm.state.field(import_obsidian.editorInfoField, false)?.file?.path !== this.path)
      return;
    const { head, empty, from, to } = cm.state.selection.main;
    if (this.pending) {
      if (pointer || !empty) {
        this.pending.candidate = place(this.path, cm.state.doc.toString(), from, to);
        this.panel.prompt();
      } else {
        this.pending.candidate = void 0;
        this.panel.prompt();
      }
      return;
    }
    const hits = /* @__PURE__ */ new Map();
    for (const card of this.book.here(this.path)) {
      const local = card.places.filter((p) => p.path === this.path && !p.lost && !p.title);
      const hit = local.find((p) => p.from === head && p.to === head) ?? local.find((p) => spans(p, cm).some((r) => r.from <= head && head < r.to));
      if (hit) hits.set(card, hit);
    }
    if (hits.size === this.highlights.size && [...hits].every(([c, p]) => this.highlights.get(c) === p))
      return;
    this.highlights = hits;
    if (this.selected && hits.has(this.selected)) this.origin = hits.get(this.selected);
    this.preview = void 0;
    const panel = this.panel;
    queueMicrotask(() => {
      if (panel !== this.panel) return;
      if (hits.size && ![...hits.keys()].some((c) => panel.rows.has(c))) {
        this.kind = Array.from(hits.keys()).some((c) => c.kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438") ? "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" : "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438";
        panel.render();
      } else panel.active();
      if (hits.size === 1) {
        const [card] = hits.keys();
        panel.reveal(card);
      }
      if (pointer) this.repaint();
      else this.paintTitle();
    });
  }
  paintTitle() {
    this.view?.containerEl.toggleClass(
      "mm-title-active",
      !!this.panel && [...this.highlights.keys()].some(
        (c) => c.places.some((p) => p.title && !p.lost && p.path === this.path)
      )
    );
  }
  repaint(cm = this.cm) {
    this.paintTitle();
    if (cm)
      queueMicrotask(() => {
        if (cm.dom.isConnected) cm.dispatch({ effects: redraw.of(null) });
      });
  }
  marks(cm) {
    if (!this.panel || cm !== this.cm || !this.highlights.size || !(cm.state.field(import_obsidian.editorLivePreviewField, false) ?? cm.dom.closest(".is-live-preview")))
      return import_view.Decoration.none;
    const mark = import_view.Decoration.mark({ class: "mm-highlight" });
    const current = import_view.Decoration.mark({ class: "mm-highlight mm-current" });
    const ranges = /* @__PURE__ */ new Map();
    for (const [card, primary] of this.highlights) {
      for (const p of card.places) {
        if (p.path !== this.path) continue;
        for (const r of spans(p, cm)) {
          const key = r.from + ":" + r.to;
          if (p === primary || !ranges.has(key))
            ranges.set(key, (p === primary ? current : mark).range(r.from, r.to));
        }
      }
    }
    return import_view.Decoration.set([...ranges.values()], true);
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
    if (this.selected !== c) this.placesOpen = false;
    this.pending = void 0;
    this.selected = c;
    this.highlights.clear();
    this.origin = p ?? c?.places.filter((a) => a.path === this.path && !a.lost).sort(comparePlaces)[0];
    if (c && this.origin && !this.origin.lost) this.highlights.set(c, this.origin);
    this.preview = void 0;
    this.panel?.active();
    this.repaint();
  }
  add() {
    const p = this.selection();
    this.book.flush();
    const c = this.book.add(p);
    this.kind = c.kind;
    this.panel?.reset();
    this.choose(c, p);
    this.show();
    this.panel.edit(c);
  }
  link() {
    const c = this.selected;
    if (!c || !this.book.cards.includes(c)) return new import_obsidian.Notice("\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0432\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443.");
    if (c.folder || c.archived) return new import_obsidian.Notice("\u0412\u044B\u0431\u0435\u0440\u0438 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443 \u043A \u0433\u043B\u0430\u0432\u0435.");
    if (this.pending) return;
    const p = this.selection();
    c.places.push(p);
    this.book.sync();
    this.syncSources(true);
    this.kind = c.kind;
    this.panel?.reset();
    this.choose(c, p);
    this.show();
    this.panel?.reveal(c);
  }
  startMove(card, old) {
    if (old && (old.path !== this.path || !card.places.includes(old))) return;
    this.choose(card, this.panel?.primary(card));
    this.pointerStarted = false;
    this.pending = { card, old };
    this.panel?.prompt();
    this.panel?.reveal(card);
  }
  confirmMove() {
    const state = this.pending;
    if (!state?.candidate || !this.cm) return;
    const { card, old, candidate } = state;
    if (candidate.path !== this.path || !this.book.cards.includes(card) || candidate.stamp !== stamp(this.cm.state.doc.toString()))
      return;
    if (old) {
      const index = card.places.indexOf(old);
      if (index < 0) return;
      card.places[index] = candidate;
    } else card.places.push(candidate);
    this.choose(card, candidate);
    void this.book.sync();
    this.syncSources(true);
    this.panel?.render();
    this.jump(card, candidate);
    this.panel?.reveal(card);
    requestAnimationFrame(() => {
      if (this.selected === card) this.panel?.reveal(card);
    });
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
  updateHome(c) {
    if (c.places.some((p) => p.path === c.home)) return;
    c.home = c.places[0]?.path ?? this.path;
    this.book.relocate([c]);
  }
  unlink(c, p) {
    c.places = c.places.filter((q) => q !== p);
    this.updateHome(c);
    this.choose(c);
    this.book.sync();
    this.syncSources(true);
    this.panel?.render();
  }
  jump(c, p) {
    if (p.lost || p.path !== this.path || !this.cm || p.to > this.cm.state.doc.length) return;
    this.choose(c, p);
    if (p.title) {
      this.cm.scrollDOM.scrollTop = 0;
      const title = this.titleElement();
      if (title?.getClientRects().length) title.focus({ preventScroll: true });
      else new import_obsidian.Notice("\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0437\u0430\u043C\u0435\u0442\u043A\u0438 \u0441\u043A\u0440\u044B\u0442\u043E \u0432 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445 \u041E\u0431\u0441\u0438\u0434\u0438\u0430\u043D\u0430.");
      return;
    }
    const cm = this.cm;
    this.navigating = true;
    try {
      cm.dispatch({
        selection: { anchor: p.from, head: p.to },
        effects: import_view.EditorView.scrollIntoView(p.from, { y: "center" })
      });
      cm.focus();
    } finally {
      this.navigating = false;
    }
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
      this.panel?.reset();
      this.choose(c, c.places[0]);
      this.show();
      this.panel?.reveal(c);
    }
  }
  onunload() {
    this.unwatch();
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
    __publicField(this, "plus");
    __publicField(this, "message");
    __publicField(this, "tabs", /* @__PURE__ */ new Map());
    __publicField(this, "rows", /* @__PURE__ */ new Map());
    __publicField(this, "clear");
    __publicField(this, "raf", 0);
    __publicField(this, "observer");
    __publicField(this, "baseline", 0);
    __publicField(this, "scroll", () => {
      if (this.folder) return;
      this.list.scrollTop = this.baseline;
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
    this.clear = action(bar, "\u0421\u043D\u044F\u0442\u044C \u0432\u044B\u0431\u043E\u0440", "circle-slash", () => host.choose());
    this.plus = action(
      bar,
      "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443",
      "plus",
      () => this.folder ? this.addFolder() : host.add()
    );
    action(bar, "\u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", "panel-right-close", () => host.toggle());
    this.upper = this.el.createDiv("mm-upper");
    const tabs = this.el.createDiv("mm-tabs");
    for (const k of Object.keys(tabsLabels)) {
      const b = tabs.createEl("button", { text: tabsLabels[k] });
      b.onclick = () => {
        if (host.kind === k) return;
        this.reset();
        host.kind = k;
        host.choose();
        host.book.flush();
        this.render();
      };
      this.tabs.set(k, b);
    }
    this.message = this.el.createDiv("mm-prompt");
    this.list = this.el.createDiv("mm-list");
    this.stage = this.list.createDiv("mm-stage");
    this.list.addEventListener(
      "wheel",
      (e) => {
        if (this.folder || e.target instanceof HTMLTextAreaElement) return;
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
  get folder() {
    const dirs = folders(this.host.path);
    return this.host.kind === "\u0427\u0430\u0441\u0442\u044C" && dirs.length >= 2 ? parent(this.host.path) : "";
  }
  destroy() {
    this.cm.scrollDOM.removeEventListener("scroll", this.scroll);
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    for (const row of this.rows.values()) row.destroy();
    this.el.remove();
    this.parent.removeClass("mm-split");
  }
  reset() {
    this.baseline = 0;
    this.list.scrollTop = 0;
    this.host.placesOpen = false;
  }
  prompt() {
    const h = this.host;
    const state = h.pending;
    this.message.empty();
    this.message.hidden = !state;
    if (!state) return;
    const label = state.old ? shortQuote(state.old) : "\u0431\u0435\u0437 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0438";
    const position = state.old ? state.card.places.filter((p) => p.path === h.path).sort(comparePlaces).indexOf(state.old) + 1 : 0;
    this.message.createDiv({
      text: "\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C " + (position ? "\u2116 " + position + " " : "") + "\xAB" + label + "\xBB"
    });
    this.message.createDiv({
      text: state.candidate ? "\u041D\u043E\u0432\u043E\u0435 \u043C\u0435\u0441\u0442\u043E \u2014 " + shortQuote(state.candidate) : "\u0429\u0451\u043B\u043A\u043D\u0438 \u0432 \u0442\u0435\u043A\u0441\u0442\u0435 \u0438\u043B\u0438 \u0432\u044B\u0434\u0435\u043B\u0438 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442."
    });
    const confirm = this.message.createEl("button", { text: "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C" });
    confirm.disabled = !state.candidate;
    confirm.onclick = () => h.confirmMove();
    this.message.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430" }).onclick = () => {
      h.pending = void 0;
      this.prompt();
      this.reveal(state.card);
    };
  }
  addFolder() {
    const h = this.host, dir = this.folder;
    const dialog = new import_obsidian.Modal(h.app);
    dialog.titleEl.setText("\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430 \u043A \u043F\u0430\u043F\u043A\u0435 \xAB" + leaf(dir) + "\xBB");
    const form = dialog.contentEl.createEl("form");
    const input = form.createEl("input", {
      cls: "mm-name",
      attr: { placeholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 (\u043D\u0435\u043E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E)", maxlength: "60" }
    });
    const buttons = form.createDiv("modal-button-container");
    buttons.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430", attr: { type: "button" } }).onclick = () => dialog.close();
    buttons.createEl("button", { text: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C", cls: "mod-cta", attr: { type: "submit" } });
    form.onsubmit = (e) => {
      e.preventDefault();
      dialog.close();
      if (h.panel !== this || this.folder !== dir || !(h.app.vault.getAbstractFileByPath(dir) instanceof import_obsidian.TFolder))
        return;
      const c = h.book.addFolder(dir, input.value);
      h.choose(c);
      this.render();
      this.edit(c);
    };
    dialog.open();
    input.focus();
  }
  primary(c) {
    const current = this.host.highlights.get(c) ?? (this.host.selected === c ? this.host.origin : void 0);
    if (current && current.path === this.host.path && !current.lost && c.places.includes(current))
      return current;
    return c.places.filter((p) => p.path === this.host.path).sort((a, b) => Number(a.lost) - Number(b.lost) || comparePlaces(a, b))[0];
  }
  render() {
    const h = this.host;
    const cards = h.kind === "\u0427\u0430\u0441\u0442\u044C" ? this.folder ? h.book.inFolder(this.folder) : [] : h.book.here(h.path).filter((c) => c.kind === h.kind);
    this.list.toggleClass("mm-part", !!this.folder);
    this.plus.hidden = h.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438" || h.kind === "\u0427\u0430\u0441\u0442\u044C" && !this.folder;
    this.plus.title = this.folder ? "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443 \u043A\u043E \u0432\u0441\u0435\u0439 \u0447\u0430\u0441\u0442\u0438" : "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443";
    this.plus.setAttribute("aria-label", this.plus.title);
    for (const [k, b] of this.tabs) {
      b.toggleClass("is-active", h.kind === k);
      b.setAttribute("aria-pressed", String(h.kind === k));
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
        text: h.kind === "\u0427\u0430\u0441\u0442\u044C" ? this.folder ? "\u041D\u0430\u0436\u043C\u0438 \xAB+\xBB, \u0447\u0442\u043E\u0431\u044B \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443 \u043A\u043E \u0432\u0441\u0435\u0439 \u0447\u0430\u0441\u0442\u0438." : "\u0423 \u0433\u043B\u0430\u0432\u044B \u043D\u0435\u0442 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 \u0447\u0430\u0441\u0442\u0438." : h.kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" ? "\u041F\u043E\u0441\u0442\u0430\u0432\u044C \u043A\u0443\u0440\u0441\u043E\u0440 \u0432 \u0442\u0435\u043A\u0441\u0442\u0435 \u0438 \u043D\u0430\u0436\u043C\u0438 \xAB+\xBB." : "\u0412\u044B\u0434\u0435\u043B\u0438 \u0442\u0435\u043A\u0441\u0442 \u0438 \u0432\u044B\u0437\u043E\u0432\u0438 \u043A\u043E\u043C\u0430\u043D\u0434\u0443 \u0434\u043B\u044F \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0435\u0439."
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
    for (const [c, r] of this.rows) {
      r.el.toggleClass("is-active", c === h.selected);
      r.el.toggleClass("mm-hit", h.highlights.has(c));
      r.heading();
    }
    this.clear.hidden = !h.selected;
    this.prompt();
    this.related();
    this.layout();
  }
  related() {
    const h = this.host, c = h.selected;
    this.upper.empty();
    this.upper.hidden = !h.placesOpen || !c || c.places.length < 2 || !this.rows.has(c);
    if (this.upper.hidden || !c) return;
    const header = this.upper.createDiv("mm-heading");
    header.createEl("strong", { text: "\u0414\u0440\u0443\u0433\u0438\u0435 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0438" });
    action(header, "\u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C", "chevron-up", () => {
      h.placesOpen = false;
      h.preview = void 0;
      this.related();
    });
    for (const p of [...c.places].sort(comparePlaces)) {
      const item = this.upper.createDiv("mm-place");
      const a = item.createDiv("mm-place-text");
      const local = p.path === h.path;
      item.toggleClass("mm-origin", h.highlights.get(c) === p);
      a.onclick = () => {
        if (local) h.jump(c, p);
        else {
          h.preview = h.preview === p ? void 0 : p;
          this.related();
        }
      };
      void h.describe(p, a, h.preview === p ? "preview" : "short");
      const tools = item.createDiv("mm-tools");
      if (!local) {
        action(tools, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0432 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0435", "arrow-up-right", () => void h.openSource(c, p));
      } else if (!p.lost) {
        action(tools, "\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C", "move", () => h.startMove(c, p));
      }
      action(tools, "\u0423\u0431\u0440\u0430\u0442\u044C \u044D\u0442\u0443 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0443", "unlink", () => h.unlink(c, p));
    }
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
      if (this.folder) {
        this.stage.style.height = "";
        for (const row of this.rows.values()) row.el.removeAttribute("style");
        return;
      }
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
      const delta = this.list.scrollTop - this.baseline;
      const first = rows[0]?.items[0].y ?? 0;
      this.baseline = Math.ceil(Math.max(0, -first));
      let end = -Infinity;
      rows.forEach((band, i) => {
        let y = band.items[0].y;
        if (y < 6 && y + inset >= 0) y = 6;
        else if (y + inset < 0) y += inset;
        const offset = Math.round(Math.max(end, Number.isFinite(y) ? y : 10));
        for (const { row } of band.items) row.el.style.top = offset + this.baseline + "px";
        end = offset + heights[i] + 8;
      });
      this.stage.style.height = this.baseline + Math.max(visibleHeight, Number.isFinite(end) ? end : 0) + "px";
      this.list.scrollTop = this.baseline + delta;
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
    __publicField(this, "rebind");
    __publicField(this, "other");
    __publicField(this, "count");
    __publicField(this, "expand");
    __publicField(this, "locate");
    __publicField(this, "input");
    __publicField(this, "component");
    __publicField(this, "last");
    this.panel = panel;
    this.c = c;
    const h = panel.host;
    this.el = panel.stage.createDiv("mm-card");
    const head = this.el.createDiv("mm-heading");
    this.title = head.createDiv("mm-title");
    if (c.folder) {
      this.el.addClass("mm-folder-card", "mm-collapsed");
      this.expand = action(
        head,
        "\u0420\u0430\u0437\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u0438\u043B\u0438 \u0441\u0432\u0435\u0440\u043D\u0443\u0442\u044C",
        "chevron-right",
        () => this.collapse(!this.el.hasClass("mm-collapsed"))
      );
      this.expand.setAttribute("aria-expanded", "false");
      this.title.onclick = () => this.expand?.click();
      action(head, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u0439 \u0437\u0430\u043C\u0435\u0442\u043A\u043E\u0439", "external-link", async () => {
        try {
          await h.book.save(c);
          if (c.base !== null) await h.app.workspace.getLeaf("tab").openFile(h.file(c.path));
        } catch {
          new import_obsidian.Notice("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443.");
        }
      });
    } else {
      this.locate = action(head, "\u041A \u043C\u0435\u0441\u0442\u0443 \u0432 \u0442\u0435\u043A\u0441\u0442\u0435", "locate-fixed", () => {
        const p = panel.primary(c);
        if (p && !p.lost) h.jump(c, p);
        else new import_obsidian.Notice("\u041D\u0430\u0436\u043C\u0438 \xAB\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C\xBB, \u0437\u0430\u0442\u0435\u043C \u0443\u043A\u0430\u0436\u0438 \u043C\u0435\u0441\u0442\u043E.");
      });
      this.other = action(head, "\u0414\u0440\u0443\u0433\u0438\u0435 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0438", "list-tree", () => {
        if (c.places.length < 2) return;
        const open = h.selected !== c || !h.placesOpen;
        h.choose(c, panel.primary(c));
        h.placesOpen = open;
        panel.related();
      });
      this.count = this.other.createSpan("mm-count");
      this.rebind = action(head, "\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C", "move", () => h.startMove(c, panel.primary(c)));
    }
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
      if (e.target.closest("button")) return;
      h.choose(c, panel.primary(c));
      if (e.target.closest("a,button,input,textarea")) return;
      if (this.body.contains(e.target)) {
        const caret = this.body.ownerDocument.caretRangeFromPoint?.(e.clientX, e.clientY);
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
  collapse(value) {
    this.el.toggleClass("mm-collapsed", value);
    if (this.expand) {
      (0, import_obsidian.setIcon)(this.expand, value ? "chevron-right" : "chevron-down");
      this.expand.setAttribute("aria-expanded", String(!value));
    }
    this.panel.layout();
  }
  heading() {
    const { c, panel } = this;
    const p = panel.primary(c);
    this.title.setText(c.folder ? stem(c.path) : p ? shortQuote(p) : "\u0411\u0435\u0437 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0438");
    this.title.title = this.title.getText();
    if (this.other && this.count) {
      this.other.disabled = c.places.length < 2;
      this.count.setText(String(c.places.length));
    }
    if (this.locate) this.locate.disabled = !p || p.lost;
    if (this.rebind) this.rebind.hidden = !!p?.lost || c.places.length > 1;
  }
  render() {
    const { c, panel } = this, h = panel.host;
    this.heading();
    this.warning.empty();
    const local = c.places.filter((p) => p.path === h.path).sort(comparePlaces);
    for (const [i, p] of local.entries()) {
      if (!p.lost) continue;
      const box = this.warning.createDiv();
      const reason = p.removed ? "\u041F\u0440\u0438\u0432\u044F\u0437\u0430\u043D\u043D\u044B\u0439 \u0442\u0435\u043A\u0441\u0442 \u0443\u0434\u0430\u043B\u0451\u043D" : "\u041D\u0443\u0436\u043D\u0430 \u043F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0430";
      box.createDiv({ text: reason + " \xB7 " + (i + 1) + " \xB7 \xAB" + shortQuote(p) + "\xBB" });
      const button = box.createEl("button", { text: "\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C" });
      button.onclick = (e) => {
        e.stopPropagation();
        h.startMove(c, p);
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
    if (c.folder) this.collapse(false);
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
      const value = c.text.includes("\r\n") ? input.value.replace(/\n/g, "\r\n") : input.value;
      h.book.edit(c, value);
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
/*! diff
BSD 3-Clause License

Copyright (c) 2009-2015, Kevin Decker <kpdecker@gmail.com>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

*/
