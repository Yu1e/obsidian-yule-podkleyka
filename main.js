"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key2, value) => key2 in obj ? __defProp(obj, key2, { enumerable: true, configurable: true, writable: true, value }) : obj[key2] = value;
var __export = (target2, all) => {
  for (var name in all)
    __defProp(target2, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key2 of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key2) && key2 !== except)
        __defProp(to, key2, { get: () => from[key2], enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key2, value) => __defNormalProp(obj, typeof key2 !== "symbol" ? key2 + "" : key2, value);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => Margins
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var import_view = require("@codemirror/view");
var import_state3 = require("@codemirror/state");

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

// node_modules/diff/libesm/diff/array.js
var ArrayDiff = class extends Diff {
  tokenize(value) {
    return value.slice();
  }
  join(value) {
    return value;
  }
  removeEmpty(value) {
    return value;
  }
};
var arrayDiff = new ArrayDiff();
function diffArrays(oldArr, newArr, options) {
  return arrayDiff.diff(oldArr, newArr, options);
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
  const key2 = p.left + p.quote + p.right;
  p.ambiguous = p.to - p.from > p.quote.length || doc.indexOf(key2) !== doc.lastIndexOf(key2);
  p.stamp = sig;
  p.lost = false;
  delete p.removed;
  delete p.boundary;
  return p;
}
function typography(text) {
  const edges = [0];
  let key2 = "";
  const tokens = /--+|\.{3}|[ \t\u00a0\u202f\u2009]+|[\s\S]/g;
  for (const [s] of text.matchAll(tokens)) {
    if (/^[-‐‑‒–—―−]/.test(s)) key2 += "-";
    else if (/^[«»„“”‟"]/u.test(s)) key2 += '"';
    else if (/^[‘’‚‛'‹›]/u.test(s)) key2 += "'";
    else if (/^[ \t\u00a0\u202f\u2009]/.test(s)) key2 += " ";
    else key2 += s === "..." ? "\u2026" : s;
    edges.push(edges[edges.length - 1] + s.length);
  }
  return { key: key2, edges };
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
function exact(p, doc, sig) {
  return p.stamp === sig && Number.isInteger(p.from) && Number.isInteger(p.to) && p.from >= 0 && p.from <= p.to && p.to <= doc.length && (p.quote === doc.slice(p.from, Math.min(p.to, p.from + 96)) || p.quote.length > 96 && p.quote === doc.slice(p.from, p.to));
}
function resolve(p, doc, sig = stamp(doc)) {
  if (p.title || p.stamp === sig) {
    p.lost = !p.title && !exact(p, doc, sig);
    if (p.lost) return false;
    delete p.removed;
    delete p.boundary;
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
      const key2 = typography(p.left + p.quote + p.right).key;
      const ambiguous = updated.key.indexOf(key2) !== updated.key.lastIndexOf(key2);
      const repeatedBefore = old.key.indexOf(key2) !== old.key.lastIndexOf(key2);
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
      const exact2 = was.length > 0 && was === now;
      if (!sameLeft && !sameRight && !exact2 && !(was && now && sameWords)) {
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
  const words2 = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[-‐‑'’][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;
  for (const match of line.matchAll(words2)) {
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

// journal.ts
var import_node_fs = require("node:fs");
var import_node_util = require("node:util");
var import_node_os = require("node:os");
var import_node_path = require("node:path");
var import_node_crypto = require("node:crypto");
var hash = (s) => (0, import_node_crypto.createHash)("sha256").update(s).digest("hex");
async function read(path) {
  try {
    return await import_node_fs.promises.readFile(path, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return "";
    throw e;
  }
}
async function atomic(path, text) {
  const temp = path + "." + (0, import_node_crypto.randomUUID)() + ".tmp";
  const handle = await import_node_fs.promises.open(temp, "wx", 384);
  try {
    try {
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await import_node_fs.promises.rename(temp, path);
  } catch (e) {
    await import_node_fs.promises.unlink(temp).catch(() => {
    });
    throw e;
  }
}
function valid(value) {
  return Array.isArray(value?.rows) && value.rows.every((r) => typeof r.path === "string" && Array.isArray(r.places));
}
function parse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
var versions = ["state", "previous", "older"];
function snapshot(s) {
  return valid(s?.index) && Array.isArray(s.undo) && !!s.memory?.anchors && !!s.memory.docs;
}
async function ordinaryDir(path) {
  const stat = await import_node_fs.promises.lstat(path).catch((e) => {
    if (e.code !== "ENOENT") throw e;
  });
  if (stat && (!stat.isDirectory() || stat.isSymbolicLink()))
    throw Error("\u0414\u043B\u044F \u0436\u0443\u0440\u043D\u0430\u043B\u0430 \u043D\u0443\u0436\u0435\u043D \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u044B\u0439 \u043A\u0430\u0442\u0430\u043B\u043E\u0433 \u0431\u0435\u0437 \u0441\u0441\u044B\u043B\u043E\u043A.");
  return !!stat;
}
async function localRead(path) {
  const stat = await import_node_fs.promises.lstat(path).catch((e) => {
    if (e.code !== "ENOENT") throw e;
  });
  if (!stat) return "";
  if (!stat.isFile() || stat.isSymbolicLink())
    throw Error("\u0412 \u0436\u0443\u0440\u043D\u0430\u043B\u0435 \u043E\u0431\u043D\u0430\u0440\u0443\u0436\u0435\u043D\u0430 \u0441\u0441\u044B\u043B\u043A\u0430 \u0438\u043B\u0438 \u043F\u043E\u0434\u043C\u0435\u043D\u0451\u043D\u043D\u044B\u0439 \u0444\u0430\u0439\u043B.");
  return read(path);
}
function within(base, child) {
  const rel = (0, import_node_path.relative)(base, child);
  return rel && !(0, import_node_path.isAbsolute)(rel) && rel !== ".." && !rel.startsWith(".." + import_node_path.sep);
}
var Journal = class {
  constructor(vault, pluginDir, profile = (0, import_node_os.homedir)()) {
    __publicField(this, "root");
    __publicField(this, "file");
    __publicField(this, "disk", "");
    __publicField(this, "saved", "");
    __publicField(this, "docs", /* @__PURE__ */ new Map());
    __publicField(this, "vault");
    __publicField(this, "legacy");
    __publicField(this, "owner");
    this.vault = (0, import_node_path.resolve)(vault);
    const dir = (0, import_node_path.resolve)(vault, pluginDir);
    if (!within(this.vault, dir)) throw Error("\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u043B\u0430\u0433\u0438\u043D\u0430 \u0434\u043E\u043B\u0436\u0435\u043D \u043D\u0430\u0445\u043E\u0434\u0438\u0442\u044C\u0441\u044F \u0432 \u0445\u0440\u0430\u043D\u0438\u043B\u0438\u0449\u0435.");
    this.file = (0, import_node_path.join)(dir, "data.json");
    this.root = (0, import_node_path.join)(dir, "recovery");
    this.legacy = (0, import_node_path.join)(profile, ".yule-podkleyka", hash(this.vault));
  }
  async checkRoot() {
    const base = await import_node_fs.promises.realpath(this.vault);
    if (!await ordinaryDir(this.root) || !within(base, await import_node_fs.promises.realpath(this.root)))
      throw Error("\u0416\u0443\u0440\u043D\u0430\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u0432 \u044D\u0442\u043E\u043C \u0445\u0440\u0430\u043D\u0438\u043B\u0438\u0449\u0435.");
  }
  async identified(index, s) {
    if (!(0, import_node_util.isDeepStrictEqual)(index, s.index)) return false;
    if (index.rows.some((r) => r.id || r.places.some((p) => p.id))) return true;
    for (const entry of s.undo) {
      for (const p of entry.row.places) {
        const key2 = s.memory.docs[p.path];
        if (!/^[a-f0-9]{64}$/.test(key2) || !p.path.endsWith(".md")) continue;
        const file = (0, import_node_path.resolve)(this.vault, p.path);
        if (!within(this.vault, file)) continue;
        const actual = await import_node_fs.promises.realpath(file).catch(() => null);
        if (!actual || !within(await import_node_fs.promises.realpath(this.vault), actual)) continue;
        const text = (await localRead(file)).replace(/\r\n?/g, "\n");
        if (text && hash(text) === key2) return true;
      }
    }
    return false;
  }
  async importLegacy(index) {
    if (!valid(index) || index.recoveryId || !await ordinaryDir(this.legacy)) return;
    const entries = /* @__PURE__ */ new Map();
    const references = /* @__PURE__ */ new Set();
    let identified = false;
    for (const name of versions) {
      const raw = await localRead((0, import_node_path.join)(this.legacy, name + ".json"));
      const s = parse(raw);
      if (!snapshot(s)) continue;
      if (!identified) {
        if (!await this.identified(index, s)) return;
        identified = true;
      }
      entries.set(name + ".json", raw);
      for (const key2 of Object.values(s.memory.docs)) {
        if (!/^[a-f0-9]{64}$/.test(key2)) throw Error("\u041D\u0435\u0432\u0435\u0440\u043D\u0430\u044F \u0441\u0441\u044B\u043B\u043A\u0430 \u0432 \u043F\u0440\u0435\u0436\u043D\u0435\u043C \u0436\u0443\u0440\u043D\u0430\u043B\u0435.");
        references.add(key2);
      }
    }
    if (!identified) return;
    const stage = await import_node_fs.promises.mkdtemp(this.root + ".import-");
    try {
      for (const key2 of references) {
        const text = await localRead((0, import_node_path.join)(this.legacy, key2 + ".txt"));
        if (hash(text) !== key2)
          throw Error("\u041F\u043E\u0432\u0440\u0435\u0436\u0434\u0451\u043D \u0441\u043D\u0438\u043C\u043E\u043A \u043F\u0440\u0435\u0436\u043D\u0435\u0433\u043E \u0436\u0443\u0440\u043D\u0430\u043B\u0430. \u0418\u0441\u0445\u043E\u0434\u043D\u044B\u0435 \u0444\u0430\u0439\u043B\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B.");
        await atomic((0, import_node_path.join)(stage, key2 + ".txt"), text);
      }
      for (const [name, raw] of entries) await atomic((0, import_node_path.join)(stage, name), raw);
      if (await localRead(this.file) !== this.disk || await ordinaryDir(this.root))
        throw Error("\u0414\u0430\u043D\u043D\u044B\u0435 \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0438\u0441\u044C \u0432\u043E \u0432\u0440\u0435\u043C\u044F \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u0430 \u0436\u0443\u0440\u043D\u0430\u043B\u0430.");
      await import_node_fs.promises.rename(stage, this.root);
    } finally {
      await import_node_fs.promises.rm(stage, { recursive: true, force: true });
    }
  }
  async load() {
    const dir = (0, import_node_path.resolve)(this.root, "..");
    if (!within(await import_node_fs.promises.realpath(this.vault), await import_node_fs.promises.realpath(dir)))
      throw Error("\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u043B\u0430\u0433\u0438\u043D\u0430 \u043D\u0430\u0445\u043E\u0434\u0438\u0442\u0441\u044F \u0432\u043D\u0435 \u0445\u0440\u0430\u043D\u0438\u043B\u0438\u0449\u0430.");
    this.disk = await localRead(this.file);
    if (!await ordinaryDir(this.root)) await this.importLegacy(parse(this.disk));
    await import_node_fs.promises.mkdir(this.root, { recursive: true, mode: 448 });
    await this.checkRoot();
    let index = parse(this.disk);
    if (index && typeof index === "object" && !Array.isArray(index) && !("rows" in index))
      index.rows = [];
    let found;
    for (const name of versions) {
      const raw = await localRead((0, import_node_path.join)(this.root, name + ".json"));
      if (!raw) continue;
      const s = parse(raw);
      if (snapshot(s)) {
        found = s;
        this.saved = raw;
        break;
      }
    }
    this.owner = found?.index.recoveryId ?? index?.recoveryId;
    if (found && valid(index) && found.previous !== hash(this.disk)) {
      const key2 = found.index.recoveryId;
      if (key2 || index.recoveryId ? key2 !== index.recoveryId : !(0, import_node_util.isDeepStrictEqual)(found.index, index)) {
        throw Error("\u0416\u0443\u0440\u043D\u0430\u043B \u0438 \u0438\u043D\u0434\u0435\u043A\u0441 \u043F\u0440\u0438\u043D\u0430\u0434\u043B\u0435\u0436\u0430\u0442 \u0440\u0430\u0437\u043D\u044B\u043C \u043A\u043E\u043F\u0438\u044F\u043C. \u041E\u0431\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B \u0431\u0435\u0437 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0439.");
      }
    }
    if (!found) {
      if (this.disk && !valid(index)) throw Error("\u041F\u043E\u0432\u0440\u0435\u0436\u0434\u0451\u043D \u0438\u043D\u0434\u0435\u043A\u0441 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A. \u0417\u0430\u043F\u0438\u0441\u044C \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u0430.");
      return { index: index ?? { rows: [] }, undo: [], memory: { docs: {}, anchors: {} } };
    }
    if (valid(index) && found.previous !== hash(this.disk)) found.index = index;
    for (const [path, key2] of Object.entries(found.memory.docs)) {
      delete found.memory.docs[path];
      if (!/^[a-f0-9]{64}$/.test(key2)) continue;
      const text = await localRead((0, import_node_path.join)(this.root, key2 + ".txt"));
      if (hash(text) === key2) {
        this.docs.set(path, text);
        found.memory.docs[path] = text;
      }
    }
    return found;
  }
  async save(state) {
    await this.checkRoot();
    const current = parse(this.disk);
    if (!this.owner && (!valid(current) || !(0, import_node_util.isDeepStrictEqual)(current, state.index)))
      this.owner = (0, import_node_crypto.randomUUID)();
    if (this.owner) state = { ...state, index: { ...state.index, recoveryId: this.owner } };
    const json = valid(current) && (0, import_node_util.isDeepStrictEqual)(current, state.index) ? this.disk : JSON.stringify(state.index, null, 2);
    if (await localRead(this.file) !== this.disk)
      throw Error("\u0418\u043D\u0434\u0435\u043A\u0441 \u0438\u0437\u043C\u0435\u043D\u0451\u043D \u0438\u0437\u0432\u043D\u0435. \u041F\u0435\u0440\u0435\u0437\u0430\u0433\u0440\u0443\u0437\u0438 \u043F\u043B\u0430\u0433\u0438\u043D \u043F\u0435\u0440\u0435\u0434 \u0437\u0430\u043F\u0438\u0441\u044C\u044E.");
    const refs = {};
    for (const path of this.docs.keys())
      if (!Object.hasOwn(state.memory.docs, path)) this.docs.delete(path);
    for (const [path, text] of Object.entries(state.memory.docs)) {
      const key2 = hash(text);
      if (this.docs.get(path) !== text) {
        await atomic((0, import_node_path.join)(this.root, key2 + ".txt"), text);
        this.docs.set(path, text);
      }
      refs[path] = key2;
    }
    const file = (0, import_node_path.join)(this.root, "state.json"), prev = (0, import_node_path.join)(this.root, "previous.json");
    const raw = JSON.stringify({
      ...state,
      previous: hash(this.disk),
      memory: { ...state.memory, docs: refs }
    });
    if (raw === this.saved && json === this.disk) return;
    const older = await localRead(prev);
    if (this.saved) {
      if (valid(parse(older)?.index)) await atomic((0, import_node_path.join)(this.root, "older.json"), older);
      await atomic(prev, this.saved);
    } else if (valid(parse(this.disk))) {
      await atomic(
        prev,
        JSON.stringify({ index: parse(this.disk), undo: [], memory: { anchors: {}, docs: {} } })
      );
    }
    await atomic(file, raw);
    this.saved = raw;
    if (json !== this.disk) {
      if (await localRead(this.file) !== this.disk)
        throw Error("\u0418\u043D\u0434\u0435\u043A\u0441 \u0438\u0437\u043C\u0435\u043D\u0451\u043D \u0438\u0437\u0432\u043D\u0435. \u0417\u0430\u043F\u0438\u0441\u044C \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u0430.");
      await atomic(this.file, json);
      this.disk = json;
    }
    const keep = new Set(Object.values(refs));
    for (const name of ["previous", "older"]) {
      const s = parse(await localRead((0, import_node_path.join)(this.root, name + ".json")));
      for (const k of Object.values(s?.memory?.docs ?? {})) keep.add(k);
    }
    for (const name of await import_node_fs.promises.readdir(this.root)) {
      if (/^[a-f0-9]{64}\.txt$/.test(name) && !keep.has(name.slice(0, -4)))
        await import_node_fs.promises.unlink((0, import_node_path.join)(this.root, name)).catch(() => {
        });
    }
  }
};

// recovery.ts
var import_state2 = require("@codemirror/state");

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
var locationFor = (home, locations) => locations.filter((l) => under(home, l.source)).sort((a, b) => b.source.length - a.source.length)[0];
function catalog(input) {
  const value = input.trim().replaceAll("\\", "/").replace(/\/+$/, "");
  if (!value || value.startsWith("/") || value.split("/").some((part) => !part || part === "." || part === ".." || part.startsWith(".") || /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))
    throw Error("\u0423\u043A\u0430\u0436\u0438 \u0434\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u044B\u0439 \u043F\u0443\u0442\u044C \u043A \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0443 \u0432\u043D\u0443\u0442\u0440\u0438 \u0445\u0440\u0430\u043D\u0438\u043B\u0438\u0449\u0430.");
  return value;
}
function directory(home, folder = false, archived = false, locations = []) {
  const location = locationFor(home, locations);
  if (location) {
    const relative2 = home.slice(location.source.length).replace(/^\//, "");
    const parts2 = relative2 ? relative2.split("/") : [];
    if (!folder && parts2.length) parts2[parts2.length - 1] = stem(home);
    return [location.target, ...archived ? [ARCHIVE] : [], ...parts2].join("/");
  }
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

// recovery.ts
var key = (s) => typography(s).key;
var unique = (doc, needle) => !!needle && doc.indexOf(needle) >= 0 && doc.indexOf(needle) === doc.lastIndexOf(needle);
function evidence(p, doc) {
  const { path, from, to, stamp: s } = p;
  if (doc === void 0)
    return {
      path,
      from,
      to,
      stamp: s,
      quote: p.quote,
      left: p.left,
      right: p.right,
      unique: false,
      partial: to - from > p.quote.length
    };
  const quote = doc.slice(from, to);
  const start = from ? doc.lastIndexOf("\n", from - 1) + 1 : 0;
  const end = doc.indexOf("\n", to);
  const block = doc.slice(start, end < 0 ? void 0 : end);
  const scope = block.length >= 12 && block.length <= quote.length + 1800 && unique(doc, block) ? { block, offset: from - start } : {};
  return {
    ...scope,
    path,
    from,
    to,
    stamp: s,
    quote,
    left: doc.slice(Math.max(0, from - 420), from),
    right: doc.slice(to, to + 420),
    unique: unique(doc, quote)
  };
}
function target(e) {
  if (e.quote) return { text: e.quote, offset: 0 };
  const text = e.left + e.right;
  const range = wordRanges(text, e.left.length).find(
    (r) => r.from < e.left.length && e.left.length < r.to
  );
  if (!range) return { text: "", offset: 0 };
  return { text: text.slice(range.from, range.to), offset: e.left.length - range.from };
}
function set(p, doc, pos, path = p.path) {
  delete p.removed;
  delete p.boundary;
  delete p.missing;
  delete p.title;
  Object.assign(p, place(path, doc, pos.from, pos.to, p.id));
}
function inBlock(e, doc) {
  if (!e.block || e.offset === void 0) return;
  const old = typography(e.block), now = typography(doc);
  if (!unique(now.key, old.key)) return;
  const i = now.key.indexOf(old.key), a = old.edges.indexOf(e.offset), b = old.edges.indexOf(e.offset + e.quote.length);
  if (a >= 0 && b >= 0) return { from: now.edges[i + a], to: now.edges[i + b] };
}
function words(before, after) {
  const split = (s) => s.match(/[\p{L}\p{M}\p{N}]+|[ \t]+|[^\p{L}\p{M}\p{N}]/gu) ?? [];
  const chunks = diffArrays(split(before), split(after), { maxEditLength: 600, timeout: 80 });
  if (!chunks) return;
  let from = 0, to = 0, insert = "";
  const edits = [];
  function flush() {
    if (from !== to || insert) edits.push({ from, to, insert });
    from = to;
    insert = "";
  }
  for (const chunk of chunks) {
    const str = chunk.value.join("");
    if (chunk.added) insert += str;
    else if (chunk.removed) to += str.length;
    else {
      flush();
      from = to += str.length;
    }
  }
  flush();
  return import_state2.ChangeSet.of(edits, before.length);
}
function wordBoundary(s, pos) {
  const alpha = /[\p{L}\p{M}\p{N}]/u;
  return !alpha.test(s[pos - 1] ?? "") || !alpha.test(s[pos] ?? "");
}
function locate(e, doc, allowBare) {
  if (e.partial) return;
  const block = inBlock(e, doc);
  if (block) return block;
  const token = target(e);
  const norm2 = typography(doc), needle = typography(token.text);
  const len = needle.key.length;
  const start = needle.edges.indexOf(token.offset);
  if (start < 0) return;
  const left = key(e.left.slice(0, e.left.length - token.offset));
  const right = key(e.right.slice(e.quote ? 0 : token.text.length - token.offset));
  const pos = (i) => ({
    from: norm2.edges[i + start],
    to: norm2.edges[i + (e.quote ? len : start)]
  });
  const matches = /* @__PURE__ */ new Map();
  const prevSentence = left.match(/[^.!?…\n]+[.!?…]?\s*$/u)?.[0] ?? "";
  const nextSentence = right.match(/^\s*[^.!?…\n]+[.!?…]?/u)?.[0] ?? "";
  if (prevSentence.length >= 8 && nextSentence.length >= 8 && unique(norm2.key, prevSentence + needle.key + nextSentence)) {
    return pos(norm2.key.indexOf(prevSentence + needle.key + nextSentence) + prevSentence.length);
  }
  for (const n of [180, 80, 40, 20, 10]) {
    const l = left.slice(-n), r = right.slice(0, n);
    const both = l + needle.key + r;
    if (l.length + r.length >= Math.min(16, left.length + right.length) && l.length + r.length && unique(norm2.key, both))
      return pos(norm2.key.indexOf(both) + l.length);
    for (const [a, b] of [
      [l, ""],
      ["", r]
    ]) {
      const part = a + needle.key + b;
      if (a.length + b.length >= 16 && unique(norm2.key, part)) {
        const i = norm2.key.indexOf(part) + a.length;
        matches.set(i, pos(i));
      }
    }
  }
  if (matches.size === 1) return [...matches.values()][0];
  if (!matches.size && allowBare && len && unique(norm2.key, needle.key))
    return pos(norm2.key.indexOf(needle.key));
}
function bracket(e, doc) {
  const t = target(e);
  if (!t.text || e.partial) return;
  const l = e.left.slice(0, e.left.length - t.offset).slice(-48);
  const r = e.right.slice(e.quote ? 0 : t.text.length - t.offset).slice(0, 48);
  if (l.length + r.length < 6 || l && !unique(doc, l) || r && !unique(doc, r)) return;
  const from = l ? doc.indexOf(l) + l.length : 0, to = r ? doc.indexOf(r) : doc.length;
  const middle = doc.slice(from, to);
  if (!middle.trim() || middle.length > Math.max(t.text.length * 3, 24) || !t.text.includes("\n") && middle.includes("\n"))
    return;
  if (!e.quote) {
    if (!/^[\p{L}\p{M}\p{N}-]+$/u.test(middle)) return;
    const at = from + Math.min(t.offset, Math.max(0, middle.length - 1));
    return { from: at, to: at };
  }
  return { from, to };
}
var Recovery = class {
  constructor(memory = { docs: {}, anchors: {} }) {
    __publicField(this, "memory");
    this.memory = memory;
  }
  get docs() {
    return this.memory.docs;
  }
  remember(p, doc, move = false) {
    if (p.title) return;
    const table = this.memory.anchors;
    const item = table[p.id];
    if (!item) {
      const initial = evidence(p, doc);
      table[p.id] = { original: initial, last: initial, history: [] };
      return;
    }
    if (doc === void 0 || p.lost) return;
    const last = item.last;
    if (item.original.partial && item.original.stamp === p.stamp && item.original.from === p.from && item.original.to === p.to) {
      item.original = evidence(p, doc);
    }
    if (last.stamp === p.stamp && last.path === p.path && last.from === p.from && last.to === p.to && !last.partial && !move)
      return;
    if (move || last.path !== p.path || Math.abs(last.from - p.from) >= 24) {
      item.history.push(last);
    }
    item.last = evidence(p, doc);
    delete item.erased;
  }
  manual(old, p, doc) {
    this.remember(old);
    p.id = old.id;
    this.remember(p, doc, true);
  }
  rename(old, next) {
    for (const path of Object.keys(this.docs)) {
      const now = renamed(path, old, next);
      if (now !== path) {
        this.docs[now] = this.docs[path];
        delete this.docs[path];
      }
    }
  }
  observe(path, ps, doc, previous, changes) {
    const before = previous ?? this.docs[path];
    const local = ps.filter((p) => p.path === path && !p.title && !p.missing);
    if (!local.length) return;
    const sig = stamp(doc);
    const points = local.filter((p) => {
      if (!p.id) p.id = crypto.randomUUID();
      if (p.stamp !== sig) return true;
      const trace = this.memory.anchors[p.id];
      const last = trace?.last;
      if (!exact(p, doc, sig) || last && !last.partial && last.stamp === sig && last.from === p.from && last.to === p.to && last.quote !== doc.slice(p.from, p.to)) {
        p.lost = true;
        return false;
      }
      resolve(p, doc, sig);
      if (trace) delete trace.erased;
      this.remember(p, doc);
      return false;
    });
    if (!points.length) {
      this.docs[path] = doc;
      return;
    }
    const prior = before === void 0 ? "" : stamp(before);
    const changed = before !== void 0 && before !== doc;
    const edits = changed ? changes ?? import_state2.ChangeSet.of({ from: 0, to: before.length, insert: doc }, before.length) : void 0;
    let bulk = !changes;
    edits?.iterChangedRanges((a, b, c, d) => {
      if (b - a > 1 && d - c > 0) bulk = true;
    });
    const diff = edits && bulk ? changesInside(before, doc, edits) : edits;
    let wordDiff;
    let oldKey, newKey;
    const saved = points.map((p) => ({ ...p }));
    for (const p of points) {
      if (before !== void 0 && exact(p, before, prior)) this.remember(p, before);
      else this.remember(p);
    }
    if (edits) follow(points, before, doc, edits);
    else for (const p of points) resolve(p, doc, sig);
    for (const [i, p] of points.entries()) {
      const old = saved[i], trace = this.memory.anchors[p.id];
      const was = trace.last;
      let moved = false;
      const direct = before !== void 0 && exact(old, before, prior) && !old.lost;
      const token = target(was);
      if (edits && direct && !was.partial) {
        const oldFrom = old.from - token.offset, oldTo = oldFrom + token.text.length;
        let replaced = false, cut = false, wide = false;
        edits.iterChangedRanges((a, b, c, d) => {
          if (a <= oldFrom && b >= oldTo && b > a) {
            if (c === d) cut = true;
            else if (a === oldFrom && b === oldTo) replaced = true;
            else wide = true;
          }
        });
        if (replaced && !wide && token.text && (oldFrom > 0 || oldTo < before.length)) {
          const start = edits.mapPos(oldFrom, -1), end = edits.mapPos(oldTo, 1);
          const mid = doc.slice(start, end);
          if (mid.trim() && (was.quote || /^[\p{L}\p{M}\p{N}-]+$/u.test(mid))) {
            const caret = start + Math.min(token.offset, mid.length - 1);
            set(p, doc, was.quote ? { from: start, to: end } : { from: caret, to: caret });
          }
        }
        if (wide && token.text) {
          const t = key(token.text), prev = oldKey ?? (oldKey = key(before)), now = newKey ?? (newKey = key(doc));
          if (prev !== now) {
            const single = unique(prev, t);
            const countChanged = !single && now.includes(t) && prev.split(t).length > now.split(t).length;
            const wordAligned = wordBoundary(before, oldFrom) && wordBoundary(before, oldTo);
            const original = key(was.left.slice(-48) + was.quote + was.right.slice(0, 48));
            const duplicated = original && now.indexOf(original) !== now.lastIndexOf(original);
            let match = locate(
              was,
              doc,
              single && (t.length >= 10 || !!was.quote && !p.lost && !p.removed)
            );
            if (match && wordAligned && was.quote && (!wordBoundary(doc, match.from) || !wordBoundary(doc, match.to)))
              match = void 0;
            if (countChanged || duplicated || !single && !match && !unique(prev, original)) {
              Object.assign(p, old, { lost: true });
              delete p.removed;
            } else if (match && (single || !p.lost) && !duplicated) {
              moved = p.lost || p.from !== match.from;
              set(p, doc, match);
            } else if (!now.includes(t) || wordAligned && !match) {
              const bounds = bracket(was, doc);
              const tokens = wordDiff ?? (wordDiff = words(before, doc));
              let replacement;
              let crosses = false;
              tokens?.iterChangedRanges((a, b, c, d) => {
                if (a >= oldTo || b <= oldFrom) return;
                if (a < oldFrom || b > oldTo) crosses = true;
                if (a === oldFrom && b === oldTo && c < d && (a > 0 || b < before.length) && (!doc.slice(c, d).includes("\n") || token.text.includes("\n")) && doc.slice(c, d).trim()) {
                  const at = c + Math.min(token.offset, d - c - 1);
                  replacement = was.quote ? { from: c, to: d } : { from: at, to: at };
                }
              });
              if (bounds && !p.removed) set(p, doc, bounds);
              else if (replacement && wordAligned && !crosses) set(p, doc, replacement);
              else if (wordAligned && (crosses || !p.lost && was.quote && (!wordBoundary(doc, p.from) || !wordBoundary(doc, p.to)))) {
                Object.assign(p, old, { lost: true });
                if (!p.removed) delete p.removed;
              } else if (tokens && wordAligned && was.quote && !p.removed) {
                const from = tokens.mapPos(oldFrom, 1), to = tokens.mapPos(oldTo, -1);
                if (from < to && !crosses && doc.slice(from, to).length <= Math.max(24, token.text.length * 3) && (before.slice(Math.max(0, oldFrom - 12), oldFrom) === doc.slice(Math.max(0, from - 12), from) || before.slice(oldTo, oldTo + 12) === doc.slice(to, to + 12)) && token.text.match(/[\p{L}\p{N}]+/gu)?.some((w) => doc.slice(from, to).includes(w))) {
                  set(p, doc, { from, to });
                }
              }
            }
          }
        }
        if (cut && token.text) {
          const match = locate(was, doc, unique(before, token.text) && token.text.length >= 5);
          if (match && unique(before, token.text) && unique(doc, token.text)) {
            set(p, doc, match);
            moved = true;
          } else {
            Object.assign(p, old, { lost: true, removed: true });
          }
        }
      }
      if (old.lost && old.stamp !== sig && !old.missing) {
        if (old.ambiguous && old.to - old.from <= old.quote.length) {
          Object.assign(p, old, { lost: true });
        } else if (p.stamp !== sig) {
          const evidence2 = trace.erased ?? trace.last;
          const t = target(evidence2).text;
          const added = before !== void 0 && !!t && !key(before).includes(key(t));
          const reinserted = edits && old.removed && added && evidence2.unique && t.length >= 3;
          const match = locate(evidence2, doc, !!reinserted);
          if (match && (added || !old.removed || !t) && (!evidence2.quote || !added || wordBoundary(doc, match.from) && wordBoundary(doc, match.to))) {
            set(p, doc, match);
            moved = true;
          }
        }
      }
      if (p.lost) {
        const removed = p.removed;
        Object.assign(p, old, { lost: true });
        if (removed) {
          p.removed = true;
          trace.erased ?? (trace.erased = trace.last);
        } else delete p.removed;
        const gap = old.boundary ?? old.from;
        p.boundary = diff ? diff.mapPos(Math.min(gap, before.length), -1) : Math.min(gap, doc.length);
      } else {
        delete p.boundary;
        delete p.removed;
        if (old.lost) delete trace.erased;
        this.remember(p, doc, moved);
      }
    }
    this.docs[path] = doc;
  }
  // The caller must supply a complete, stable snapshot of the same manuscript.
  isNew(p, before) {
    const e = this.memory.anchors[p.id]?.erased;
    const q = e && (e.quote.length >= 12 ? e.quote : e.block);
    return !!q && !key(before).includes(key(q));
  }
  transfer(p, chapters, added) {
    if (!p.lost || !p.removed || p.missing || p.title) return false;
    const e = this.memory.anchors[p.id]?.erased;
    const source = chapters.get(p.path);
    if (!e || e.partial || source === void 0 || source !== this.docs[p.path]) return false;
    const useQuote = e.quote.length >= 12 && e.unique;
    const needle = key(useQuote ? e.quote : e.block ?? "");
    if (needle.length < 12 || !/\p{L}/u.test(needle) || key(source).includes(needle)) return false;
    let dest;
    for (const [path, doc2] of chapters) {
      const text = key(doc2);
      if (!text.includes(needle)) continue;
      if (dest || !unique(text, needle)) return false;
      dest = path;
    }
    if (!dest || !added.has(dest)) return false;
    const doc = chapters.get(dest);
    const match = useQuote ? locate(e, doc, true) : inBlock(e, doc);
    if (!match) return false;
    set(p, doc, match, dest);
    this.docs[dest] = doc;
    this.remember(p, doc, true);
    return true;
  }
};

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
var rowGap = 4;
function previews(rows, room) {
  const heights = rows.map((row) => Math.max(...row.map((c) => c.full)));
  const lines = rows.map((row) => row.map(() => 0));
  let excess = heights.reduce((sum, h) => sum + h + rowGap, 0) - room;
  for (const limit of [2, 1]) {
    if (excess <= 0) break;
    const key2 = limit === 2 ? "two" : "one";
    const options = rows.map((row, i) => {
      const height = Math.max(...row.map((c) => c[key2]));
      return { i, height, saving: heights[i] - height };
    }).sort((a, b) => b.saving - a.saving);
    for (const { i, height, saving } of options) {
      if (excess <= 0 || !saving) break;
      heights[i] = height;
      excess -= saving;
      rows[i].forEach((card, j) => {
        if (card.full > height) lines[i][j] = card.two <= height ? 2 : limit;
      });
    }
  }
  return lines;
}

// store.ts
var import_node_crypto2 = require("node:crypto");
function record(c) {
  const { text, base, problem, timer, editing, ...row } = c;
  return structuredClone(row);
}
var digest = (text) => (0, import_node_crypto2.createHash)("sha256").update(text).digest("hex");
var samePath = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
var Notebook = class {
  constructor(io, alert) {
    __publicField(this, "cards", []);
    __publicField(this, "undo", []);
    __publicField(this, "locations", []);
    __publicField(this, "migration");
    __publicField(this, "pending", Promise.resolve());
    __publicField(this, "timer");
    __publicField(this, "io");
    __publicField(this, "alert");
    __publicField(this, "creating", /* @__PURE__ */ new Set());
    this.io = io;
    this.alert = alert;
  }
  async load(rows, undo = [], locations = [], migration) {
    this.locations = structuredClone(locations);
    this.migration = migration && structuredClone(migration);
    this.undo = structuredClone(undo);
    rows = structuredClone(rows);
    for (const step of this.migration?.entries ?? []) {
      const row = rows.find((r) => r.path === step.from);
      if (!row || this.io.exists?.(step.from) || !this.io.exists?.(step.to)) continue;
      try {
        if (digest(await this.io.read(step.to)) !== step.hash) continue;
        row.path = step.to;
        row.mirrored = true;
      } catch {
      }
    }
    rows = rows.filter((r) => {
      const item = this.undo.find(
        (d) => d.row.id ? d.row.id === r.id : d.row.path === r.path && d.row.created === r.created
      );
      if (!item) return true;
      if (this.io.exists && !this.io.exists(r.path)) return false;
      this.undo.splice(this.undo.indexOf(item), 1);
      return true;
    });
    this.cards = await Promise.all(
      rows.map(async (saved) => {
        const row = {
          ...saved,
          kind: saved.kind === "\u041F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u044F" ? "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" : saved.kind
        };
        for (const ms of [0, 120, 400, 1200]) {
          if (ms) await new Promise((r) => setTimeout(r, ms));
          try {
            const text = await this.io.read(row.path);
            if (typeof text === "string") return { ...row, text, base: text };
          } catch {
          }
        }
        return { ...row, text: "", base: "", problem: "\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D" };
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
    const dir = kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438" ? "\u041C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B/" + kind : directory(home, folder, false, this.locations);
    const title = safeName(name ?? "") || date + " " + crypto.randomUUID().slice(0, 8);
    let path = dir + "/" + title + ".md";
    for (let i = 2; this.io.exists?.(path) || this.cards.some((c) => c.path === path); i++)
      path = dir + "/" + title + " (" + i + ").md";
    const card = {
      id: crypto.randomUUID(),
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
    this.locations = this.locations.map((l) => ({ source: renamed(l.source, old, next), target: renamed(l.target, old, next) }));
    if (this.migration) {
      const m = this.migration;
      m.source = renamed(m.source, old, next);
      if (m.target) m.target = renamed(m.target, old, next);
      for (const step of m.entries) {
        if (step.from !== old) step.from = renamed(step.from, old, next);
        if (step.to !== old) step.to = renamed(step.to, old, next);
      }
    }
    const moved = [];
    for (const { row } of this.undo) {
      row.home = renamed(row.home, old, next);
      row.path = renamed(row.path, old, next);
      for (const p of row.places) p.path = renamed(p.path, old, next);
    }
    for (const c of this.cards) {
      c.path = renamed(c.path, old, next);
      if (c.archived && old.includes("/") && !under(c.home, old)) continue;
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
      for (const p of c.places)
        if (under(p.path, path)) {
          p.lost = true;
          p.missing = true;
        }
      if (c.archived || !c.mirrored || !under(c.home, path)) continue;
      const next = c.places.find((p) => !p.missing);
      if (next) c.home = next.path;
      else c.archived = true;
      moved.push(c);
    }
    if (moved.length) this.relocate(moved);
    else this.schedule();
  }
  reappeared(path) {
    const moved = [];
    for (const c of this.cards) {
      const found = c.places.filter((p) => p.path === path && p.missing);
      for (const p of found) {
        delete p.missing;
        if (p.title) p.lost = false;
      }
      if (c.archived && (found.length || c.home === path)) {
        delete c.archived;
        c.home = path;
        moved.push(c);
      }
    }
    if (moved.length) this.relocate(moved);
  }
  relocate(cards) {
    return this.enqueue(async () => {
      for (const c of cards) {
        if (!c.mirrored || !this.cards.includes(c)) continue;
        const target2 = directory(c.home, c.folder, c.archived, this.locations) + "/" + leaf(c.path);
        if (target2 === c.path) continue;
        if (c.base === null) c.path = target2;
        else if (this.io.move) {
          try {
            c.path = await this.io.move(c.path, target2);
          } catch {
            this.alert("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0444\u0430\u0439\u043B \xAB" + c.path + "\xBB.");
          }
        }
      }
      await this.writeIndex();
    });
  }
  // Explicit storage changes are journaled before touching any Markdown file.
  // Conflicts are detected for the whole plan before a single rename.
  async changeLocation(scope, destination) {
    const source = catalog(scope), target2 = destination === null ? null : catalog(destination);
    await this.flush();
    return this.enqueue(async () => {
      if (this.migration) {
        if (this.migration.source !== source || this.migration.target !== target2)
          throw Error("\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0437\u0430\u0432\u0435\u0440\u0448\u0438 \u043F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439 \u043F\u0435\u0440\u0435\u043D\u043E\u0441 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A.");
        await this.finishLocationMove();
        return;
      }
      if (!this.io.moveStrict || !this.io.exists) throw Error("\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u043E\u0432 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D.");
      const inside = (a, b) => under(a.toLocaleLowerCase(), b.toLocaleLowerCase());
      const next = this.locations.filter((l) => l.source !== source);
      if (target2) {
        if (inside(source, target2) || next.some((l) => inside(target2, l.target) || inside(l.target, target2) || inside(l.source, target2) || inside(source, l.target)))
          throw Error("\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A \u043F\u0435\u0440\u0435\u0441\u0435\u043A\u0430\u0435\u0442\u0441\u044F \u0441 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u043E\u043C \u0440\u0443\u043A\u043E\u043F\u0438\u0441\u0438 \u0438\u043B\u0438 \u0434\u0440\u0443\u0433\u043E\u0439 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u043E\u0439.");
        next.push({ source, target: target2 });
      }
      const inScope = (row) => row.kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" && under(row.home, source) && !next.some((l) => l.source !== source && under(l.source, source) && under(row.home, l.source));
      const destinationOf = (row) => directory(row.home, row.folder, row.archived, next) + "/" + leaf(row.path);
      const entries = [], targets = /* @__PURE__ */ new Set();
      const rows = this.cards.filter(inScope);
      if (target2 && this.cards.some((c) => !inScope(c) && inside(c.path, target2)))
        throw Error("\u0412 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u043C \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435 \u0443\u0436\u0435 \u043D\u0430\u0445\u043E\u0434\u044F\u0442\u0441\u044F \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438 \u0434\u0440\u0443\u0433\u043E\u0433\u043E \u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F \u0438\u043B\u0438 \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438.");
      for (const c of rows) {
        if (c.problem || c.editing || c.text !== c.base || c.base === null)
          throw Error("\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u0438 \u0438 \u0437\u0430\u043A\u0440\u043E\u0439 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443 \xAB" + leaf(c.path) + "\xBB.");
        const to = destinationOf(c);
        if (c.path === to) continue;
        if (samePath(c.path, to) || this.io.exists(to) || [...targets].some((p) => inside(to, p) || inside(p, to)) || this.cards.some((other) => other !== c && samePath(other.path, to)))
          throw Error("\u041F\u0443\u0442\u044C \u0443\u0436\u0435 \u0437\u0430\u043D\u044F\u0442: \xAB" + to + "\xBB. \u041D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043F\u0435\u0440\u0435\u043D\u0435\u0441\u0435\u043D\u043E.");
        this.io.checkTarget?.(to);
        if (await this.io.read(c.path) !== c.base)
          throw Error("\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0430 \u0438\u0437\u0432\u043D\u0435: \xAB" + c.path + "\xBB. \u041D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043F\u0435\u0440\u0435\u043D\u0435\u0441\u0435\u043D\u043E.");
        targets.add(to.toLocaleLowerCase());
        entries.push({ from: c.path, to, hash: digest(c.base) });
      }
      const oldLocations = this.locations, oldUndo = structuredClone(this.undo);
      const marked = rows.map((c) => [c, c.mirrored]);
      this.locations = next;
      for (const c of rows) c.mirrored = true;
      for (const { row } of this.undo) if (inScope(row)) {
        row.path = destinationOf(row);
        row.mirrored = true;
      }
      this.migration = { source, target: target2, entries };
      try {
        await this.writeIndex();
      } catch (e) {
        this.locations = oldLocations;
        this.undo = oldUndo;
        this.migration = void 0;
        for (const [c, flag] of marked) if (flag) c.mirrored = true;
        else delete c.mirrored;
        throw e;
      }
      await this.finishLocationMove();
    });
  }
  resumeLocationMove() {
    return this.enqueue(() => this.finishLocationMove());
  }
  async finishLocationMove() {
    const m = this.migration;
    if (!m) return;
    if (!this.io.moveStrict || !this.io.exists) throw Error("\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u043E\u0432 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D.");
    while (m.entries.length) {
      const step = m.entries[0];
      const c = this.cards.find((r) => r.path === step.from || r.path === step.to);
      if (!c || c.problem || c.editing || c.text !== c.base)
        throw Error("\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D: \u043F\u0440\u043E\u0432\u0435\u0440\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443 \xAB" + step.from + "\xBB.");
      if (this.io.exists(step.from)) {
        if (this.io.exists(step.to)) throw Error("\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D: \u043F\u0443\u0442\u044C \u0437\u0430\u043D\u044F\u0442 \xAB" + step.to + "\xBB.");
        const text = await this.io.read(step.from);
        if (text !== c.base || c.path !== step.from)
          throw Error("\u0424\u0430\u0439\u043B \u0438\u0437\u043C\u0435\u043D\u0451\u043D \u043F\u043E\u0441\u043B\u0435 \u043D\u0430\u0447\u0430\u043B\u0430 \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u0430: \xAB" + step.from + "\xBB.");
        const currentHash = digest(text);
        if (currentHash !== step.hash) {
          const previousHash = step.hash;
          step.hash = currentHash;
          try {
            await this.writeIndex();
          } catch (e) {
            step.hash = previousHash;
            throw e;
          }
        }
        this.io.checkTarget?.(step.to);
        await this.io.moveStrict(step.from, step.to, text);
      } else if (!this.io.exists(step.to) || digest(await this.io.read(step.to)) !== step.hash) {
        throw Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u043F\u0443\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438 \xAB" + step.from + "\xBB.");
      }
      c.path = step.to;
      c.mirrored = true;
      m.entries.shift();
      try {
        await this.writeIndex();
      } catch (e) {
        m.entries.unshift(step);
        throw e;
      }
    }
    this.migration = void 0;
    try {
      await this.writeIndex();
    } catch (e) {
      this.migration = m;
      throw e;
    }
  }
  enqueue(fn) {
    const job = this.pending.then(fn);
    this.pending = job.catch((e) => this.alert(String(e)));
    return job;
  }
  writeIndex() {
    const rows = this.cards.filter((c) => c.base !== null).map(record);
    return this.io.index(rows, structuredClone(this.undo), structuredClone(this.locations), this.migration && structuredClone(this.migration));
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
  discardEmpty(c) {
    if (c.base !== null || c.problem || c.kind !== "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" || c.text.trim() || this.creating.has(c) || !this.cards.includes(c))
      return false;
    clearTimeout(c.timer);
    this.cards.splice(this.cards.indexOf(c), 1);
    return true;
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
          this.creating.add(c);
          try {
            await this.io.create(c.path, text);
            c.base = text;
          } finally {
            this.creating.delete(c);
          }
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
  async remove(c, state = {}) {
    if (!this.cards.includes(c)) return;
    await this.save(c);
    await this.enqueue(async () => {
      if (!this.cards.includes(c)) return;
      if (c.problem || c.editing || c.base !== null && c.text !== c.base)
        throw Error("\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430 \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0430\u0441\u044C \u0438\u043B\u0438 \u043D\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0435\u0451 \u043F\u0435\u0440\u0435\u0434 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435\u043C.");
      const entry = { ...state, row: record(c), text: c.text, at: this.cards.indexOf(c) };
      this.undo.push(entry);
      try {
        await this.writeIndex();
        if (c.editing || c.text !== entry.text || c.path !== entry.row.path || c.problem)
          throw Error("\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430 \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0430\u0441\u044C \u0432\u043E \u0432\u0440\u0435\u043C\u044F \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u044F. \u0424\u0430\u0439\u043B \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D.");
        if (c.base !== null) await this.io.trash(c.path, c.base);
      } catch (e) {
        this.undo.pop();
        await this.writeIndex();
        throw e;
      }
      this.cards.splice(this.cards.indexOf(c), 1);
      await this.writeIndex();
    });
  }
  async restore() {
    let restored;
    await this.enqueue(async () => {
      const entry = this.undo.at(-1);
      if (!entry) return;
      const { row, text, at } = entry;
      if (this.cards.some(
        (c) => c.path === row.path || row.id && row.id === c.id || c.places.some((p) => row.places.some((a) => a.id === p.id))
      ))
        throw Error("\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u0438\u043B\u0438 \u0435\u0451 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0430 \u0443\u0436\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041A\u043E\u043F\u0438\u044F \u043E\u0441\u0442\u0430\u043B\u0430\u0441\u044C \u0432 \u0436\u0443\u0440\u043D\u0430\u043B\u0435.");
      if (this.io.exists?.(row.path)) {
        if (await this.io.read(row.path) !== text)
          throw Error(
            "\u041F\u0443\u0442\u044C \u0437\u0430\u043D\u044F\u0442 \u0434\u0440\u0443\u0433\u0438\u043C \u0444\u0430\u0439\u043B\u043E\u043C. \u041E\u0441\u0432\u043E\u0431\u043E\u0434\u0438 \u0435\u0433\u043E \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438 \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u0435. \u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430 \u043E\u0441\u0442\u0430\u043B\u0430\u0441\u044C \u0432 \u0436\u0443\u0440\u043D\u0430\u043B\u0435."
          );
      } else await this.io.create(row.path, text);
      const card = { ...structuredClone(row), text, base: text };
      this.cards.splice(at, 0, card);
      this.undo.pop();
      try {
        await this.writeIndex();
      } catch (e) {
        this.undo.push(entry);
        this.cards.splice(this.cards.indexOf(card), 1);
        throw e;
      }
      restored = { card, state: entry };
    });
    return restored;
  }
  flush() {
    for (const c of this.cards.slice()) {
      if (!this.discardEmpty(c) && c.text !== c.base) this.save(c);
    }
    return this.sync();
  }
  refresh(c) {
    return this.enqueue(async () => {
      try {
        const other = await this.io.read(c.path);
        if (typeof other !== "string") throw Error("\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D");
        if (other === c.base && !c.problem) return;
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
  \u0427\u0430\u0441\u0442\u044C: "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438 \u043A \u044D\u0442\u043E\u0439 \u0447\u0430\u0441\u0442\u0438"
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
var redraw = import_state3.StateEffect.define();
var cmOf = (v) => v.editor?.cm;
var norm = (s) => s.replace(/\r\n?/g, "\n");
function drawIcon(b, icon) {
  if (icon === "relink" || icon === "extract" || icon === "link-add") {
    const svg = b.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [name, value] of Object.entries({
      viewBox: "0 0 24 24",
      width: "16",
      height: "16",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.8",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true"
    }))
      svg.setAttribute(name, value);
    const path = b.ownerDocument.createElementNS(svg.namespaceURI, "path");
    path.setAttribute(
      "d",
      icon === "extract" ? "M15 5V3H3v18h12v-2 M3 8h2m3 0h2m3 0h2 M3 16h2m3 0h2m3 0h2 M9 12h13m-4-4 4 4-4 4" : icon === "link-add" ? "M9 10 5 14a4 4 0 0 0 5.7 5.7l3-3 M11 13l5-5 M14 6l1-1a4 4 0 0 1 5.7 5.7L18 13 M3 5h8 M7 1v8" : "M8 11 5 14a4 4 0 0 0 5.7 5.7l3-3 M11 13l5-5 M14 6l1-1a4 4 0 0 1 5.7 5.7L18 13 M3 9a7 7 0 0 1 8-7 M8 1l3 1-1 3"
    );
    svg.append(path);
    b.append(svg);
  } else (0, import_obsidian.setIcon)(b, icon);
}
function action(parent2, label, icon, fn) {
  const b = parent2.createEl("button", {
    cls: "clickable-icon",
    attr: { "aria-label": label, title: label }
  });
  drawIcon(b, icon);
  b.onclick = (e) => {
    e.stopPropagation();
    fn(e);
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
    __publicField(this, "compact", false);
    __publicField(this, "selected");
    __publicField(this, "origin");
    __publicField(this, "kind", "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438");
    // Only an explicit card action changes the target of the link command.
    __publicField(this, "highlights", /* @__PURE__ */ new Map());
    __publicField(this, "navigating", false);
    __publicField(this, "pending");
    __publicField(this, "bindingBadge");
    __publicField(this, "bindingDocument");
    __publicField(this, "bindingPosition");
    __publicField(this, "bindingPointer", (e) => {
      this.bindingPosition = { x: e.clientX, y: e.clientY };
      this.positionBindingBadge();
    });
    __publicField(this, "bindingKey", (e) => {
      if (e.key !== "Escape" || !this.pending) return;
      e.preventDefault();
      e.stopPropagation();
      this.cancelBinding();
    });
    __publicField(this, "bindingTitle", (e) => {
      const target2 = e.target;
      if (!this.pending || !this.current() || !this.view?.containerEl.contains(target2)) return;
      if (!target2.closest?.(".inline-title, .view-header-title")) return;
      this.pending.candidate = titlePlace(this.path);
      this.panel?.prompt();
    });
    __publicField(this, "pointerStarted", false);
    __publicField(this, "pointerDown", () => {
      this.pointerStarted = true;
    });
    __publicField(this, "pointerUp", () => {
      if (!this.pointerStarted) return;
      this.pointerStarted = false;
      const cm = this.cm, pending = this.pending;
      requestAnimationFrame(() => {
        if (cm && this.cm === cm && this.panel && cm.hasFocus && this.pending === pending)
          this.cursor(cm, true);
      });
    });
    __publicField(this, "pointerCancel", () => {
      this.pointerStarted = false;
    });
    __publicField(this, "panel");
    __publicField(this, "width", 320);
    __publicField(this, "placesOpen", false);
    __publicField(this, "preview");
    __publicField(this, "frame", 0);
    __publicField(this, "titleFocus");
    __publicField(this, "trackFocus", (e) => {
      const target2 = e.target;
      if (target2.matches(".inline-title, .view-header-title")) {
        this.titleFocus = target2;
        this.panel?.foldOutside(-1);
      } else if (target2.closest(".cm-content")) this.titleFocus = void 0;
    });
    __publicField(this, "sources", /* @__PURE__ */ new Map());
    __publicField(this, "recovery", new Recovery());
    __publicField(this, "ready");
    __publicField(this, "stopped", false);
    __publicField(this, "retry");
    __publicField(this, "scan");
    __publicField(this, "generation", 0);
    __publicField(this, "additions", /* @__PURE__ */ new Map());
    __publicField(this, "loaded", false);
    __publicField(this, "retryStartup");
    // editorInfoField may reference a mutable MarkdownView. Track the immutable
    // document and file we actually verified, not the view's previous file getter.
    __publicField(this, "trusted", /* @__PURE__ */ new WeakMap());
    __publicField(this, "reading", 0);
    __publicField(this, "destination");
    __publicField(this, "retryDoc");
    __publicField(this, "reads", /* @__PURE__ */ new WeakMap());
    __publicField(this, "removing", /* @__PURE__ */ new Set());
    __publicField(this, "removals", Promise.resolve());
    __publicField(this, "savingSpare", false);
  }
  positionBindingBadge() {
    const badge = this.bindingBadge, point = this.bindingPosition;
    if (!badge || !point) return;
    const win = badge.ownerDocument.defaultView;
    badge.style.left = Math.max(0, Math.min(point.x + 14, (win?.innerWidth ?? 1e4) - 24)) + "px";
    badge.style.top = Math.max(0, Math.min(point.y + 14, (win?.innerHeight ?? 1e4) - 24)) + "px";
  }
  removeBindingBadge() {
    const doc = this.bindingDocument;
    doc?.removeEventListener("pointermove", this.bindingPointer, true);
    doc?.removeEventListener("keydown", this.bindingKey, true);
    doc?.removeEventListener("pointerup", this.bindingTitle, true);
    this.bindingBadge?.remove();
    this.bindingBadge = void 0;
    this.bindingDocument = void 0;
  }
  showBindingBadge(event) {
    if (!this.pending) return;
    const doc = this.view?.containerEl.ownerDocument ?? this.bindingDocument;
    if (!doc) return;
    if (event) this.bindingPosition = { x: event.clientX, y: event.clientY };
    if (this.bindingDocument !== doc || !this.bindingBadge) {
      this.removeBindingBadge();
      this.bindingDocument = doc;
      this.bindingBadge = doc.body.createDiv("mm-binding-cursor");
      this.bindingBadge.setAttribute("aria-hidden", "true");
      doc.addEventListener("pointermove", this.bindingPointer, true);
      doc.addEventListener("keydown", this.bindingKey, true);
      doc.addEventListener("pointerup", this.bindingTitle, true);
    }
    this.bindingBadge.empty();
    drawIcon(this.bindingBadge, this.pending.old ? "relink" : "link-add");
    this.positionBindingBadge();
  }
  cancelBinding() {
    this.pending = void 0;
    this.pointerStarted = false;
    this.removeBindingBadge();
    this.panel?.prompt();
    this.panel?.layout();
  }
  searchBinding() {
    if (!this.pending) return;
    this.pending = { card: this.pending.card, old: this.pending.old };
    this.pointerStarted = false;
    this.panel?.prompt();
    this.cm?.contentDOM.focus({ preventScroll: true });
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
  onload() {
    this.app.workspace.onLayoutReady(() => {
      if (this.stopped) return;
      this.ready = this.start().catch((err) => {
        new import_obsidian.Notice("\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438 \u043D\u0435 \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u044B. " + String(err), 1e4);
      });
    });
  }
  async start() {
    const vault = this.app.vault, ws = this.app.workspace;
    const adapter = vault.adapter;
    const disk = adapter && "getBasePath" in adapter && typeof adapter.getBasePath === "function" ? new Journal(
      adapter.getBasePath(),
      this.manifest.dir ?? vault.configDir + "/plugins/" + this.manifest.id
    ) : void 0;
    const snapshot2 = disk ? await disk.load() : void 0;
    const data = snapshot2?.index ?? await this.loadData() ?? { rows: [] };
    if (snapshot2) this.recovery = new Recovery(snapshot2.memory);
    if (this.stopped) return;
    this.shown = data.shown !== false;
    this.compact = this.shown && data.compact === true;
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
        checkTarget: (path) => {
          for (const dir of folders(path)) {
            const f = vault.getAbstractFileByPath(dir);
            if (f && !(f instanceof import_obsidian.TFolder)) throw Error("\u041D\u0443\u0436\u0435\u043D \u043A\u0430\u0442\u0430\u043B\u043E\u0433, \u043D\u043E \u043F\u0443\u0442\u044C \u0437\u0430\u043D\u044F\u0442 \u0444\u0430\u0439\u043B\u043E\u043C: \xAB" + dir + "\xBB.");
          }
        },
        moveStrict: async (from, to, base) => {
          const file = this.file(from);
          checkVersion(file, await vault.read(file), base);
          await ensure(to);
          if (vault.getAbstractFileByPath(to) || file.path !== from) throw Error("\u041F\u0443\u0442\u044C \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0441\u044F \u0438\u043B\u0438 \u0437\u0430\u043D\u044F\u0442: \xAB" + to + "\xBB.");
          await vault.rename(file, to);
          if (file.path !== to) throw Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u043F\u0435\u0440\u0435\u043D\u043E\u0441: \xAB" + to + "\xBB.");
          await cleanup(from);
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
        index: async (rows, undo, locations, migration) => {
          const index = { ...data, rows };
          if (locations.length) index.locations = locations;
          else delete index.locations;
          if (migration) index.locationMove = migration;
          else delete index.locationMove;
          if (!this.shown || data.shown !== void 0) index.shown = this.shown;
          if (this.compact || data.compact !== void 0) index.compact = this.compact;
          if (this.width !== 320 || data.width !== void 0) index.width = this.width;
          if (managed.size || data.managed !== void 0) index.managed = [...managed];
          if (disk) await disk.save({ index, undo, memory: structuredClone(this.recovery.memory) });
          else await this.saveData({ ...index, undo });
        }
      },
      (message) => {
        new import_obsidian.Notice(message, 8e3);
        this.panel?.render();
      }
    );
    await this.book.load(data?.rows ?? [], snapshot2?.undo ?? data.undo ?? [], data.locations, data.locationMove);
    if (this.book.migration) {
      try {
        await this.book.resumeLocationMove();
      } catch (e) {
        new import_obsidian.Notice("\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A \u043D\u0435 \u0437\u0430\u0432\u0435\u0440\u0448\u0451\u043D. \u041E\u0442\u043A\u0440\u043E\u0439 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0443 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 \u0434\u043B\u044F \u043F\u043E\u0432\u0442\u043E\u0440\u0430. " + String(e), 1e4);
      }
    }
    if (this.stopped) return;
    this.loaded = true;
    this.retryUnavailable();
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
              host.cursor(u.view, false, !u.startState.selection.eq(u.state.selection));
            if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || u.startState.field(import_obsidian.editorLivePreviewField, false) !== u.state.field(import_obsidian.editorLivePreviewField, false) || u.transactions.some((t) => t.effects.some((e) => e.is(redraw))))
              this.decorations = host.marks(u.view);
            if (u.view === host.cm && (u.docChanged || u.selectionSet || u.geometryChanged || u.viewportChanged))
              host.panel?.layout();
          }
        },
        { decorations: (p) => p.decorations }
      )
    );
    this.registerEvent(ws.on("active-leaf-change", () => this.switchView()));
    this.registerEvent(ws.on("file-open", () => this.switchView()));
    this.registerEvent(ws.on("layout-change", () => this.switchView()));
    this.registerEvent(
      vault.on("create", (f) => {
        if (f instanceof import_obsidian.TFile) {
          const c = this.book.cards.find((c2) => c2.path === f.path);
          if (c?.problem === "\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D")
            void this.book.refresh(c).then(() => this.panel?.render());
          else void this.checkClosed(f);
        }
      })
    );
    this.registerEvent(
      vault.on("modify", (f) => {
        const c = this.book.cards.find((c2) => c2.path === f.path);
        if (c)
          this.book.refresh(c).then(() => {
            this.retryUnavailable();
            this.panel?.render();
          });
        else if (f instanceof import_obsidian.TFile) {
          if (f.path === this.path) this.resolvePlaces();
          else void this.checkClosed(f);
        }
      })
    );
    this.registerEvent(
      vault.on("rename", (f, old) => {
        this.generation++;
        this.recovery.rename(old, f.path);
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
        this.generation++;
        this.book.deleted(f.path);
        managed.delete(f.path);
        if (this.pending && (!this.book.cards.includes(this.pending.card) || this.pending.card.archived || under(this.pending.card.path, f.path))) this.cancelBinding();
        else if (this.pending?.candidate && under(this.pending.candidate.path, f.path)) this.searchBinding();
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
          if (!v?.file || v.getMode() !== "source" || !cmOf(v) || this.isRecord(v.file.path))
            return false;
          if (!checking) {
            const panelWasMissing = !this.panel;
            this.attach(v);
            if (id === "toggle" && panelWasMissing && this.panel) return true;
            if (id === "toggle" || this.current()) fn();
          }
          return true;
        }
      });
    };
    command("add", "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443", () => this.add());
    command("toggle", "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0438\u043B\u0438 \u0441\u043A\u0440\u044B\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", () => this.toggle());
    command("compact", "\u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u0438\u043B\u0438 \u0440\u0430\u0437\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", () => this.setCompact(!this.compact));
    command("link", "\u0421\u0432\u044F\u0437\u0430\u0442\u044C \u0441 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u043E\u0439", () => this.link());
    command("cut", "\u0421\u043D\u044F\u0442\u044C \u0432 \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438", () => this.spare(true));
    command("copy", "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0432 \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438 \u043F\u0435\u0440\u0435\u0434 \u043F\u0440\u0430\u0432\u043A\u043E\u0439", () => this.spare(false));
    this.addCommand({
      id: "restore",
      name: "\u0412\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u0443\u0434\u0430\u043B\u0451\u043D\u043D\u0443\u044E \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443",
      checkCallback: (checking) => {
        if (!this.book.undo.length && !this.removing.size) return false;
        if (!checking) void this.restore();
        return true;
      }
    });
    this.restoreStartupPanel();
    const paths = new Set(this.book.cards.flatMap((c) => c.places.map((p) => p.path)));
    for (const path of paths) {
      if (this.stopped) return;
      const f = vault.getAbstractFileByPath(path);
      if (f instanceof import_obsidian.TFile && path !== this.path) await this.checkClosed(f);
    }
  }
  retryUnavailable() {
    clearTimeout(this.retry);
    if (this.stopped || !this.book.cards.some((c) => c.problem === "\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D")) return;
    this.retry = window.setTimeout(async () => {
      for (const c of this.book.cards)
        if (!this.stopped && c.problem === "\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D") await this.book.refresh(c);
      this.panel?.render();
      this.retryUnavailable();
    }, 5e3);
  }
  owns(v, cm, file) {
    const info = cm.state.field(import_obsidian.editorInfoField, false);
    return v.file === file && v.getMode() === "source" && cmOf(v) === cm && info?.file === file && (!info.editor || info.editor === v.editor) && this.app.vault.getAbstractFileByPath(file.path) === file;
  }
  verified(v, file) {
    const cm = cmOf(v);
    const known = this.trusted.get(cm);
    return known?.file === file && known.doc === cm.state.doc && this.owns(v, cm, file);
  }
  current() {
    const v = this.view;
    return !this.stopped && !!v?.file && v.file.path === this.path && this.verified(v, v.file);
  }
  live(path) {
    if (path === this.path) return this.current() ? this.cm.state.doc.toString() : void 0;
    for (const l of this.app.workspace.getLeavesOfType("markdown")) {
      const v = l.view;
      if (v instanceof import_obsidian.MarkdownView && v.file?.path === path && v.getMode() === "source" && this.verified(v, v.file))
        return cmOf(v).state.doc.toString();
    }
  }
  async checkClosed(file) {
    const path = file.path;
    if (this.stopped || path === this.path || this.isRecord(path)) return;
    if (!this.book.cards.some((c) => c.places.some((p) => p.path === path))) return;
    const version = /* @__PURE__ */ Symbol();
    this.reads.set(file, version);
    try {
      const cached = this.recovery.docs[path];
      const text = norm(await this.app.vault.read(file));
      if (this.stopped || version !== this.reads.get(file) || this.app.vault.getAbstractFileByPath(path) !== file || path !== file.path || path === this.path || this.recovery.docs[path] !== cached)
        return;
      const ps = this.book.cards.flatMap((c) => c.places.filter((p) => p.path === path));
      for (const leaf2 of this.app.workspace.getLeavesOfType("markdown")) {
        const view = leaf2.view;
        if (view instanceof import_obsidian.MarkdownView && view.file === file && view.getMode() === "source" && this.verified(view, file) && cmOf(view).state.doc.toString() !== text)
          this.trusted.delete(cmOf(view));
      }
      this.book.reappeared(path);
      this.recovery.observe(path, ps, text);
      this.track(path, cached, text);
      this.book.schedule();
      if (this.sources.size) this.syncSources(true);
      this.panel?.render();
    } catch {
    }
  }
  track(path, before, after) {
    this.generation++;
    if (before !== void 0 && before !== after) {
      if (!this.additions.has(path)) this.additions.set(path, before);
    }
    clearTimeout(this.scan);
    this.scan = window.setTimeout(() => void this.findMoves(this.generation), 550);
  }
  async findMoves(version) {
    const changes = new Map(this.additions);
    if (version !== this.generation) return;
    const lost = this.book.cards.flatMap((c) => c.places).filter((p) => p.removed && p.lost && !p.missing);
    if (!changes.size || !lost.length || !this.app.vault.getMarkdownFiles) {
      this.additions.clear();
      return;
    }
    const root = (p) => parent(p) ? p.split("/")[0] : "";
    for (const dir of new Set(lost.map((p) => root(p.path)))) {
      const docs = /* @__PURE__ */ new Map();
      const candidates = lost.filter(
        (p) => root(p.path) === dir && [...changes].some(([path, before]) => {
          if (path === p.path || root(path) !== dir) return false;
          const after = this.live(path) ?? this.recovery.docs[path];
          return after !== void 0 && this.recovery.isNew(p, before) && !this.recovery.isNew(p, after);
        })
      );
      if (!candidates.length) continue;
      try {
        for (const f of this.app.vault.getMarkdownFiles()) {
          if (this.stopped || version !== this.generation) return;
          if (root(f.path) !== dir || this.isRecord(f.path)) continue;
          docs.set(f.path, this.live(f.path) ?? norm(await this.app.vault.read(f)));
        }
      } catch {
        continue;
      }
      if (this.stopped || version !== this.generation) return;
      for (const p of candidates) {
        const added = /* @__PURE__ */ new Set();
        for (const [path, before] of changes) if (this.recovery.isNew(p, before)) added.add(path);
        if (this.recovery.transfer(p, docs, added)) {
          this.book.schedule();
          this.panel?.render();
          this.syncSources(true);
        }
      }
    }
    if (this.generation === version) this.additions.clear();
  }
  isRecord(path) {
    return path.split("/")[0].endsWith(SUFFIX) || path.startsWith(ROOT + "/") || this.book.locations.some((l) => under(path, l.target)) || this.book.cards.some((c) => c.path === path);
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
      const doc = this.live(p.path) ?? norm(await this.app.vault.read(f));
      if (!box.parentElement) return;
      const q = { ...p };
      if (doc === this.recovery.docs[p.path] && p.lost || !resolve(q, doc)) {
        box.createDiv({
          text: (p.removed ? "\u0424\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u0443\u0434\u0430\u043B\u0451\u043D, \u0441\u0432\u044F\u0437\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430" : "\u041D\u0443\u0436\u043D\u0430 \u043F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0430") + " \xB7 " + shortQuote(p)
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
      const columns = Math.max(18, Math.floor((box.clientWidth || this.width - 88) / 7.4));
      const n = mode === "source" ? 320 : mode === "preview" ? 450 : Math.max(columns, Math.round((columns * 5 - (q.to - q.from)) / 2));
      const limit = mode === "source" ? 240 : Infinity;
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
      this.destination = { card, p };
      this.resolvePlaces();
    } catch {
      new import_obsidian.Notice("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0433\u043B\u0430\u0432\u0443 \xAB" + p.path + "\xBB.");
    }
  }
  // The workspace can announce its layout before the active markdown view
  // has been reconstructed. Retry discovery without overriding a deliberate close.
  restoreStartupPanel(attempt = 0) {
    clearTimeout(this.retryStartup);
    if (this.stopped) return;
    this.switchView();
    if (!this.shown || this.panel || this.view?.file || attempt >= 60) return;
    this.retryStartup = window.setTimeout(() => this.restoreStartupPanel(attempt + 1), 250);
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
    if (this.view === v && this.path === path && (!this.panel || this.panel.el.isConnected && this.panel.cm === this.cm)) {
      if (v && this.cm) {
        if (!this.current()) this.resolvePlaces();
        else if (this.shown && !this.panel) this.show(false);
      }
      return;
    }
    this.reading++;
    this.destination = void 0;
    if (v?.file) this.reads.delete(v.file);
    clearTimeout(this.retryDoc);
    const old = this.panel?.cm ?? this.cm;
    this.unwatch();
    this.highlights.clear();
    if (this.pending) this.pending = { card: this.pending.card, old: this.pending.old };
    this.placesOpen = false;
    this.detachTitle();
    this.panel?.destroy();
    this.panel = void 0;
    this.book.flush();
    this.view = v;
    this.showBindingBadge();
    v?.containerEl.addEventListener("focusin", this.trackFocus);
    this.path = path;
    this.preview = void 0;
    if (this.selected && !this.book.cards.includes(this.selected)) this.selected = void 0;
    this.origin = this.selected?.places.filter((p) => p.path === path && !p.lost).sort(comparePlaces)[0];
    if (old && old !== this.cm) this.repaint(old);
    if (!v) return;
    this.resolvePlaces();
  }
  unwatch() {
    this.pointerStarted = false;
    const cm = this.panel?.cm ?? this.cm;
    cm?.contentDOM.removeEventListener("pointerdown", this.pointerDown, true);
    cm?.contentDOM.removeEventListener("pointerup", this.pointerUp, true);
    cm?.contentDOM.removeEventListener("pointercancel", this.pointerCancel, true);
  }
  resolvePlaces(attempt = 0) {
    const v = this.view, cm = this.cm, file = v?.file, path = this.path;
    const version = ++this.reading;
    clearTimeout(this.retryDoc);
    if (this.stopped || !v || !file || file.path !== path) return;
    const retry = () => {
      if (version === this.reading && !this.stopped && attempt < 32)
        this.retryDoc = window.setTimeout(() => this.resolvePlaces(attempt + 1), Math.min(500, 40 * 2 ** attempt));
    };
    if (!cm || !this.owns(v, cm, file)) return retry();
    const doc = cm.state.doc;
    const text = doc.toString();
    const accept = () => {
      if (this.stopped || version !== this.reading || this.view !== v || this.path !== path || file.path !== path || cm.state.doc !== doc || !this.owns(v, cm, file))
        return retry();
      cm.contentDOM.addEventListener("pointerdown", this.pointerDown, true);
      cm.contentDOM.addEventListener("pointerup", this.pointerUp, true);
      cm.contentDOM.addEventListener("pointercancel", this.pointerCancel, true);
      this.trusted.set(cm, { file, doc });
      this.book.reappeared(path);
      const places = this.here();
      if (places.length) {
        const was = this.recovery.docs[path];
        this.recovery.observe(path, places, text);
        this.track(path, was, text);
        this.book.schedule();
      }
      const destination = this.destination;
      this.destination = void 0;
      if (destination && destination.p.path === path && destination.card.places.includes(destination.p)) {
        const { card, p } = destination;
        this.panel?.reset();
        this.kind = card.kind;
        this.choose(card, p);
        this.show();
        if (p.lost) new import_obsidian.Notice("\u041C\u0435\u0441\u0442\u043E \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E. \u041D\u0430\u0436\u043C\u0438 \xAB\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C\xBB, \u0437\u0430\u0442\u0435\u043C \u0443\u043A\u0430\u0436\u0438 \u043C\u0435\u0441\u0442\u043E.");
        else this.jump(card, p);
        this.panel?.reveal(card);
      } else if (this.shown && !this.panel) this.show(false);
      else {
        this.panel?.render();
        this.repaint();
      }
    };
    if (this.current() && (this.recovery.docs[path] === void 0 || this.recovery.docs[path] === text))
      return accept();
    void this.app.vault.read(file).then((raw) => {
      if (typeof raw === "string" && norm(raw) === text) accept();
      else retry();
    }).catch(retry);
  }
  here() {
    return this.book.here(this.path).flatMap((c) => c.places.filter((p) => p.path === this.path));
  }
  changed(u) {
    if (this.stopped || u.view !== this.cm || !this.path) return;
    const file = this.view?.file, known = this.trusted.get(u.view);
    const edited = u.transactions.some(
      (t) => t.docChanged && ["input", "delete", "undo", "redo", "move"].some((kind) => t.isUserEvent(kind))
    );
    if (!file || file.path !== this.path || !this.owns(this.view, u.view, file) || u.startState.field(import_obsidian.editorInfoField, false)?.file !== file || known?.file !== file || known.doc !== u.startState.doc || !edited) {
      this.resolvePlaces();
      return;
    }
    this.reading++;
    clearTimeout(this.retryDoc);
    this.trusted.set(u.view, { file, doc: u.state.doc });
    if (this.pending) {
      this.pending = { card: this.pending.card, old: this.pending.old };
      this.panel?.prompt();
    }
    const places = this.here().filter((p) => !p.title);
    const before = u.startState.doc.toString(), after = u.state.doc.toString();
    if (before === after) return;
    this.track(this.path, before, after);
    if (!places.length) return;
    this.recovery.observe(this.path, places, after, before, u.changes);
    this.panel?.foldOutside(u.state.selection.main.head);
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
  cursor(cm, pointer, selectionChanged = false) {
    if (!this.panel || this.navigating || this.cm !== cm || !this.current()) return;
    const { head, empty, from, to } = cm.state.selection.main;
    this.panel.foldOutside(head);
    if (this.pending) {
      if (pointer || selectionChanged) {
        this.pending.candidate = place(this.path, cm.state.doc.toString(), from, to);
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
      if (panel !== this.panel || hits !== this.highlights) return;
      if (!(this.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438" && (!empty || this.pointerStarted)) && hits.size && ![...hits.keys()].some((c) => panel.rows.has(c))) {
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
    if (!this.panel || cm !== this.cm || !this.highlights.size || !this.current())
      return import_view.Decoration.none;
    const mark = import_view.Decoration.mark({ class: "mm-highlight" });
    const current = import_view.Decoration.mark({ class: "mm-highlight mm-current" });
    const ranges = /* @__PURE__ */ new Map();
    for (const [card, primary] of this.highlights) {
      for (const p of card.places) {
        if (p.path !== this.path) continue;
        for (const r of spans(p, cm)) {
          const key2 = r.from + ":" + r.to;
          if (p === primary || !ranges.has(key2))
            ranges.set(key2, (p === primary ? current : mark).range(r.from, r.to));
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
      const content = cm.contentDOM.getBoundingClientRect();
      pos = cm.posAtCoords({ x: content.left + content.width / 2, y: box.top + box.height / 2 }) ?? cm.viewport.from;
      y = cm.coordsAtPos(pos)?.top;
    }
    let pending = 0;
    const target2 = y, doc = cm.state.doc, selection = cm.state.selection;
    return () => {
      if (target2 == null) return;
      cancelAnimationFrame(pending);
      let passes = 3;
      const adjust = () => {
        if (this.cm !== cm || cm.state.doc !== doc || !cm.state.selection.eq(selection) || !cm.dom.isConnected)
          return;
        cm.requestMeasure();
        const rect = cm.coordsAtPos(pos);
        if (rect && Math.abs(rect.top - target2) > 1) cm.scrollDOM.scrollTop += rect.top - target2;
        if (--passes) pending = requestAnimationFrame(adjust);
      };
      adjust();
    };
  }
  show(expand = true) {
    if (expand && this.compact) {
      this.setCompact(false);
      return;
    }
    if (!this.shown) {
      this.shown = true;
      void this.book.sync();
    }
    if (!this.panel) {
      const restore = this.rememberViewport();
      this.panel = new Panel(this, this.view, this.cm);
      restore();
    }
    this.panel.render();
    this.repaint();
  }
  setCompact(value) {
    if (!this.current()) return;
    if (!this.panel) {
      this.compact = value;
      this.show(false);
      this.book.schedule();
      return;
    }
    if (this.compact === value) return;
    const restore = this.rememberViewport();
    this.panel.el.querySelector(".mm-card textarea:focus")?.blur();
    this.compact = value;
    this.placesOpen = false;
    this.book.schedule();
    this.panel.render();
    this.book.flush();
    this.cm?.focus();
    restore();
    this.repaint();
  }
  toggle() {
    if (!this.panel || !this.shown) {
      if (this.current()) this.show();
      else {
        this.shown = true;
        this.compact = false;
        void this.book.sync();
        this.resolvePlaces();
      }
      return;
    }
    const cm = this.cm, restore = this.rememberViewport();
    this.cancelBinding();
    this.shown = false;
    this.compact = false;
    this.panel?.el.querySelector(".mm-card textarea:focus")?.blur();
    this.destination = void 0;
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
    this.selected = c;
    this.highlights.clear();
    this.origin = p ?? c?.places.filter((a) => a.path === this.path && !a.lost).sort(comparePlaces)[0];
    if (c && this.origin && !this.origin.lost) {
      this.panel?.foldOutside(this.origin.title ? -1 : this.origin.from);
      this.highlights.set(c, this.origin);
    }
    this.preview = void 0;
    this.panel?.active();
    this.repaint();
  }
  registerPlace(p) {
    if (!p.title && this.cm) {
      const doc = this.cm.state.doc.toString();
      this.recovery.remember(p, doc);
      this.recovery.docs[p.path] = doc;
    }
  }
  add(p = this.selection()) {
    if (this.pending) return;
    this.registerPlace(p);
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
    if (c.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438" || c.folder || c.archived)
      return new import_obsidian.Notice("\u0412\u044B\u0431\u0435\u0440\u0438 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443 \u043A \u0433\u043B\u0430\u0432\u0435.");
    if (this.pending) return;
    const p = this.selection();
    this.registerPlace(p);
    c.places.push(p);
    this.book.sync();
    this.syncSources(true);
    this.kind = c.kind;
    this.panel?.reset();
    this.choose(c, p);
    this.show();
    this.panel?.reveal(c);
  }
  startMove(card, old, event) {
    if (card.kind !== "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" || card.folder || card.archived || card.problem || !this.book.cards.includes(card) || this.removing.has(card) || old && !card.places.includes(old)) return;
    this.cancelBinding();
    this.choose(card, old ?? this.panel?.primary(card));
    this.pending = { card, old };
    this.showBindingBadge(event);
    this.panel?.prompt();
    this.panel?.layout();
    this.panel?.reveal(card);
  }
  confirmMove() {
    const state = this.pending;
    if (!state?.candidate || !this.cm || !this.current()) return;
    const { card, old, candidate } = state;
    if (candidate.path !== this.path || !this.book.cards.includes(card) || card.archived || card.problem || this.removing.has(card) || !candidate.title && candidate.stamp !== stamp(this.cm.state.doc.toString()))
      return;
    if (old) {
      const index = card.places.indexOf(old);
      if (index < 0) return;
      this.recovery.manual(old, candidate, this.cm.state.doc.toString());
      card.places[index] = candidate;
    } else card.places.push(candidate);
    this.registerPlace(candidate);
    if (old && old.path !== candidate.path) this.updateHome(card);
    this.cancelBinding();
    this.kind = card.kind;
    this.choose(card, candidate);
    void this.book.sync();
    this.syncSources(true);
    this.show();
    this.jump(card, candidate);
    this.panel?.reveal(card);
    requestAnimationFrame(() => {
      if (this.selected === card) this.panel?.reveal(card);
    });
  }
  removeCard(c) {
    if (this.removing.has(c) || c.problem) return;
    if (this.pending?.card === c) this.cancelBinding();
    const row = this.panel?.rows.get(c);
    const state = {
      selected: this.selected === c,
      origin: this.origin?.id,
      open: this.placesOpen,
      collapsed: row?.el.hasClass("mm-collapsed")
    };
    row?.input?.blur();
    this.removing.add(c);
    if (state.selected) this.choose();
    this.panel?.render();
    this.panel?.el.focus({ preventScroll: true });
    this.removals = this.removals.then(async () => {
      try {
        await this.book.remove(c, state);
      } catch {
      } finally {
        this.removing.delete(c);
        this.syncSources(true);
        this.panel?.render();
        if (!this.book.cards.includes(c)) this.panel?.showUndo();
      }
    });
  }
  async restore() {
    await this.removals;
    try {
      const result = await this.book.restore();
      if (!result) return;
      const { card, state } = result;
      if (this.cm) this.resolvePlaces();
      for (const p of card.places) {
        if (p.path === this.path) continue;
        const f = this.app.vault.getAbstractFileByPath(p.path);
        if (f instanceof import_obsidian.TFile) await this.checkClosed(f);
      }
      this.panel?.render();
      const row = this.panel?.rows.get(card);
      if (row) {
        if (card.folder) row.collapse(!!state.collapsed);
        if (state.selected) {
          this.choose(
            card,
            card.places.find((p) => p.id === state.origin)
          );
          this.placesOpen = !!state.open;
          this.panel?.active();
        }
        this.panel?.reveal(card);
      }
      this.panel?.showUndo();
      this.syncSources(true);
    } catch {
    }
  }
  updateHome(c) {
    if (c.places.some((p) => p.path === c.home)) return;
    c.home = c.places[0]?.path ?? this.path;
    this.book.relocate([c]);
  }
  unlink(c, p) {
    if (this.pending?.old === p) this.cancelBinding();
    c.places = c.places.filter((q) => q !== p);
    this.updateHome(c);
    this.choose(c);
    this.book.sync();
    this.syncSources(true);
    this.panel?.render();
  }
  jump(c, p) {
    if (!this.current() || p.lost || p.path !== this.path || !this.cm || p.to > this.cm.state.doc.length)
      return;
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
  // Don't select nearest words across whitespace or punctuation: without an
  // explicit range, the caret must be inside or touch exactly one word.
  spareRange() {
    const cm = this.cm;
    if (!cm || this.inTitle()) return void 0;
    const { from, to, head } = cm.state.selection.main;
    if (from !== to) return { from, to };
    const line = cm.state.doc.lineAt(head);
    return wordRanges(line.text, head, line.from).find((r) => r.from <= head && head <= r.to);
  }
  async spare(cut) {
    if (this.pending || this.savingSpare || !this.cm || !this.current()) return;
    if (this.inTitle()) return new import_obsidian.Notice("\u0412\u044B\u0434\u0435\u043B\u0438 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u0440\u0443\u043A\u043E\u043F\u0438\u0441\u0438.");
    this.savingSpare = true;
    try {
      await this.captureSpare(cut);
    } finally {
      this.savingSpare = false;
    }
  }
  async captureSpare(cut) {
    const cm = this.cm, doc = cm.state.doc, path = this.path;
    const { kind, panel } = this;
    const selection = cm.state.selection;
    const range = this.spareRange();
    if (!range) return new import_obsidian.Notice("\u041F\u043E\u0441\u0442\u0430\u0432\u044C \u043A\u0443\u0440\u0441\u043E\u0440 \u043D\u0430 \u0441\u043B\u043E\u0432\u043E \u0438\u043B\u0438 \u0432\u044B\u0434\u0435\u043B\u0438 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u0440\u0443\u043A\u043E\u043F\u0438\u0441\u0438.");
    const { from, to } = range;
    const p = place(path, doc.toString(), from, to);
    const raw = await this.app.vault.read(this.file(path)).catch(() => null);
    if (!this.current() || raw === null || this.cm !== cm || this.path !== path || !doc.eq(cm.state.doc) || !selection.eq(cm.state.selection))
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
    c.spareMode = "copy";
    this.registerPlace(c.places[0]);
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
      if (!this.current() || this.cm !== cm || this.path !== path || !cm.state.doc.eq(doc) || !cm.state.selection.eq(selection) || !this.book.cards.includes(c) || this.removing.has(c) || c.text !== text || c.problem || this.view?.file?.path !== path)
        return new import_obsidian.Notice("\u041A\u043E\u043F\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430. \u0413\u043B\u0430\u0432\u0430 \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0430\u0441\u044C, \u0442\u0435\u043A\u0441\u0442 \u043E\u0441\u0442\u0430\u0432\u043B\u0435\u043D \u043D\u0430 \u043C\u0435\u0441\u0442\u0435.");
      cm.dispatch({
        changes: { from, to },
        selection: { anchor: from },
        userEvent: "delete.selection"
      });
      if (cm.state.doc.toString() === doc.sliceString(0, from) + doc.sliceString(to)) {
        c.spareMode = "cut";
        await this.book.sync();
      }
    }
    if (this.kind !== kind || this.panel !== panel) {
      this.panel?.render();
      return;
    }
    if (this.current() && this.path === path && this.cm === cm) {
      this.kind = c.kind;
      this.panel?.reset();
      this.choose(c, c.places[0]);
      this.show();
      this.panel?.reveal(c);
    }
  }
  onunload() {
    this.pending = void 0;
    this.removeBindingBadge();
    this.stopped = true;
    clearTimeout(this.retry);
    clearTimeout(this.retryDoc);
    clearTimeout(this.retryStartup);
    clearTimeout(this.scan);
    if (!this.loaded) return;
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
    __publicField(this, "controls");
    __publicField(this, "list");
    __publicField(this, "stage");
    __publicField(this, "plus");
    __publicField(this, "captureTools");
    __publicField(this, "spareTools");
    __publicField(this, "message");
    __publicField(this, "tabs", /* @__PURE__ */ new Map());
    __publicField(this, "rows", /* @__PURE__ */ new Map());
    __publicField(this, "undo");
    __publicField(this, "partPlus");
    __publicField(this, "raf", 0);
    __publicField(this, "observer");
    __publicField(this, "rail");
    __publicField(this, "railHeader");
    __publicField(this, "railMarkers");
    __publicField(this, "markerButtons", /* @__PURE__ */ new Map());
    __publicField(this, "tail", 0);
    __publicField(this, "releaseTail", () => {
      if (this.tail) this.setHeight(this.tail);
    });
    this.host = host;
    this.cm = cm;
    this.parent = v.contentEl;
    this.parent.addClass("mm-split");
    const scroller = cm.scrollDOM;
    scroller.style.setProperty("--mm-margin", getComputedStyle(scroller).paddingRight || "0px");
    scroller.addClass("mm-scroll");
    this.el = scroller.createDiv("mm-panel");
    this.setWidth();
    const handle = this.el.createDiv("mm-handle");
    handle.onpointerdown = (e) => {
      const restore = host.rememberViewport();
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (event) => {
        host.width = Math.max(
          235,
          Math.min(
            this.parent.clientWidth * 0.65,
            scroller.getBoundingClientRect().left + scroller.clientWidth - event.clientX
          )
        );
        this.setWidth();
        restore();
        this.positionRows();
      };
      handle.onlostpointercapture = () => {
        handle.onpointermove = null;
        host.book.schedule();
      };
    };
    this.el.tabIndex = -1;
    for (const type of ["pointerdown", "mousedown", "click", "dblclick"])
      this.el.addEventListener(type, (e) => e.stopPropagation());
    this.el.addEventListener(
      "keydown",
      (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== "KeyZ" && e.key.toLowerCase() !== "z")
          return;
        if (e.target.closest(
          "input,textarea,[contenteditable=true],.mm-card .cm-editor"
        ))
          return;
        if (!host.book.undo.length && !host.removing.size) return;
        e.stopPropagation();
        e.preventDefault();
        void host.restore();
      },
      true
    );
    this.el.addEventListener("click", (e) => {
      if (!e.composedPath().some(
        (node) => node instanceof this.el.ownerDocument.defaultView.Element && node.matches(".mm-card,button,.mm-place,.mm-prompt,.mm-undo,.mm-handle")
      )) {
        host.choose();
        this.el.focus({ preventScroll: true });
      }
    });
    let original;
    this.captureTools = this.el.createDiv("mm-capture-tools");
    this.plus = action(this.captureTools, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443", "plus", () => {
      const p = original;
      original = void 0;
      if (p && (p.path !== host.path || !p.title && p.stamp !== stamp(cm.state.doc.toString())))
        return;
      if (host.current() && host.panel === this && !host.pending && host.kind !== "\u0427\u0430\u0441\u0442\u044C") host.add(p);
    });
    this.plus.addClass("mm-floating");
    this.plus.removeAttribute("title");
    this.plus.removeAttribute("aria-label");
    const label = this.plus.createSpan({ cls: "mm-sr-only", text: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443" });
    label.id = "mm-add-" + crypto.randomUUID();
    this.plus.setAttribute("aria-labelledby", label.id);
    this.plus.onpointercancel = () => {
      original = void 0;
    };
    this.plus.onmousedown = (e) => {
      original = host.selection();
      e.preventDefault();
    };
    const tools = this.spareTools = this.captureTools.createDiv("mm-spare-tools");
    tools.hidden = true;
    for (const cut of [true, false]) {
      let pressed;
      const button = action(
        tools,
        cut ? "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u0432 \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438" : "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0432 \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438",
        cut ? "extract" : "copy",
        () => {
          const snapshot2 = pressed;
          pressed = void 0;
          if (snapshot2 && (snapshot2.doc !== cm.state.doc || !snapshot2.selection.eq(cm.state.selection)))
            return;
          if (host.panel === this && host.kind !== "\u0427\u0430\u0441\u0442\u044C" && !host.pending && !tools.hidden && host.spareRange())
            void host.spare(cut);
        }
      );
      button.onmousedown = (e) => {
        pressed = cm.state;
        e.preventDefault();
      };
      button.onpointercancel = () => {
        pressed = void 0;
      };
    }
    const controls = this.controls = this.el.createDiv("mm-controls");
    const tabs = controls.createDiv("mm-tabs");
    for (const k of Object.keys(tabsLabels)) {
      const b = tabs.createEl("button", { text: tabsLabels[k] });
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => {
        if (host.kind === k) return;
        this.el.querySelector(".mm-card textarea:focus")?.blur();
        this.reset();
        host.kind = k;
        host.choose();
        host.book.flush();
        this.render();
      };
      this.tabs.set(k, b);
    }
    const settings = action(tabs, "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A", "settings", () => this.configureLocation());
    settings.onmousedown = (e) => e.preventDefault();
    const fold = action(tabs, "\u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", "panel-right-close", () => host.setCompact(true));
    const close = action(tabs, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", "x", () => host.toggle());
    fold.onmousedown = close.onmousedown = (e) => e.preventDefault();
    this.rail = this.el.createDiv("mm-rail");
    this.railHeader = this.rail.createDiv("mm-rail-header");
    const unfold = action(this.railHeader, "\u0420\u0430\u0437\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", "panel-right-open", () => host.setCompact(false));
    const railClose = action(this.railHeader, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", "x", () => host.toggle());
    unfold.onmousedown = railClose.onmousedown = (e) => e.preventDefault();
    this.railMarkers = this.rail.createDiv("mm-rail-markers");
    this.rail.hidden = !host.compact;
    this.upper = controls.createDiv("mm-upper");
    this.partPlus = action(
      controls,
      "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443 \u043A \u044D\u0442\u043E\u0439 \u0447\u0430\u0441\u0442\u0438",
      "plus",
      () => this.addFolder()
    );
    this.partPlus.addClass("mm-part-plus");
    this.undo = controls.createDiv("mm-undo");
    this.undo.hidden = true;
    this.message = controls.createDiv("mm-prompt");
    this.list = this.el.createDiv("mm-list");
    this.stage = this.list.createDiv("mm-stage");
    this.observer = new ResizeObserver(() => this.layout());
    this.observer.observe(this.list);
    this.observer.observe(cm.scrollDOM);
    this.observer.observe(tabs);
    this.observer.observe(this.railHeader);
    this.observer.observe(cm.contentDOM);
    scroller.addEventListener("scroll", this.releaseTail, { passive: true });
  }
  get folder() {
    const dirs = folders(this.host.path);
    return this.host.kind === "\u0427\u0430\u0441\u0442\u044C" && dirs.length >= 2 ? parent(this.host.path) : "";
  }
  showUndo() {
    this.undo.empty();
    this.undo.hidden = !this.host.book.undo.length;
    if (this.undo.hidden) return;
    this.undo.createSpan({
      text: this.host.book.undo.at(-1)?.row.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438" ? "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u044C \u0443\u0434\u0430\u043B\u0435\u043D\u0430" : "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0430 \u0443\u0434\u0430\u043B\u0435\u043D\u0430"
    });
    const button = this.undo.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C" });
    button.onclick = () => {
      button.disabled = true;
      this.el.focus({ preventScroll: true });
      void this.host.restore().finally(() => {
        button.disabled = false;
      });
    };
  }
  setHeight(height) {
    const scroller = this.cm.scrollDOM;
    const bottom = Math.ceil(scroller.scrollTop + scroller.clientHeight);
    this.tail = bottom > height ? height : 0;
    this.el.style.height = Math.max(height, bottom) + "px";
  }
  setWidth() {
    const scroller = this.cm.scrollDOM;
    const width = this.host.compact ? 48 : Math.min(this.host.width, scroller.clientWidth * 0.65);
    scroller.style.setProperty("--mm-width", width + "px");
  }
  foldOutside(pos) {
    const doc = this.cm.state.doc;
    const line = (at) => at < 0 ? -1 : doc.lineAt(Math.min(at, doc.length)).number;
    for (const row of this.rows.values()) {
      if (!row.open) continue;
      const p = this.primary(row.c);
      if (p && line(p.title ? -1 : p.boundary ?? p.from) === line(pos)) continue;
      row.open = false;
      this.layout();
    }
  }
  destroy() {
    this.cm.scrollDOM.removeEventListener("scroll", this.releaseTail);
    this.cm.scrollDOM.removeClass("mm-scroll");
    this.cm.scrollDOM.style.removeProperty("--mm-width");
    this.cm.scrollDOM.style.removeProperty("--mm-margin");
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    for (const row of this.rows.values()) row.destroy();
    this.el.remove();
    this.parent.removeClass("mm-split");
  }
  reset() {
    if (this.folder) this.list.scrollTop = 0;
    this.host.placesOpen = false;
  }
  prompt() {
    const h = this.host;
    const state = h.pending;
    this.message.empty();
    this.message.hidden = !state;
    if (!state) return;
    const origin = state.old ?? state.card.places[0];
    const label = origin ? shortQuote(origin) : stem(state.card.path);
    const position = state.old ? [...state.card.places].sort(comparePlaces).indexOf(state.old) + 1 : 0;
    this.message.createDiv({
      text: (state.old ? "\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C " + (position ? "\u2116 " + position + " " : "") : "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0443 \u043A ") + "\xAB" + label + "\xBB"
    });
    this.message.createDiv({
      text: state.candidate ? "\u041D\u043E\u0432\u043E\u0435 \u043C\u0435\u0441\u0442\u043E: " + stem(state.candidate.path) + " \xB7 " + shortQuote(state.candidate) : "\u0429\u0451\u043B\u043A\u043D\u0438 \u0432 \u0442\u0435\u043A\u0441\u0442\u0435 \u0438\u043B\u0438 \u0432\u044B\u0434\u0435\u043B\u0438 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442."
    });
    const confirm = this.message.createEl("button", { text: "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C" });
    confirm.disabled = !state.candidate;
    confirm.onmousedown = (e) => e.preventDefault();
    confirm.onclick = () => {
      if (h.pending === state) h.confirmMove();
    };
    const next = this.message.createEl("button", { text: "\u0418\u0441\u043A\u0430\u0442\u044C \u0434\u0430\u043B\u044C\u0448\u0435" });
    next.onmousedown = (e) => e.preventDefault();
    next.onclick = () => {
      if (h.pending === state) h.searchBinding();
    };
    const cancel = this.message.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430" });
    cancel.onmousedown = (e) => e.preventDefault();
    cancel.onclick = () => {
      if (h.pending === state) h.cancelBinding();
    };
  }
  configureLocation() {
    const h = this.host, chapter = h.path, vault = h.app.vault;
    const ancestors = folders(chapter);
    if (!ancestors.length) {
      new import_obsidian.Notice("\u0414\u043B\u044F \u0432\u044B\u0431\u043E\u0440\u0430 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A \u043F\u043E\u043C\u0435\u0441\u0442\u0438 \u0440\u0443\u043A\u043E\u043F\u0438\u0441\u044C \u0432 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u044B\u0439 \u043A\u0430\u0442\u0430\u043B\u043E\u0433.");
      return;
    }
    this.el.querySelector(".mm-card textarea:focus")?.blur();
    const dialog = new import_obsidian.Modal(h.app);
    dialog.titleEl.setText("\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A");
    const form = dialog.contentEl.createEl("form", { cls: "mm-location-form" });
    form.createEl("label", { text: "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F" });
    const scope = form.createEl("select", { attr: { "aria-label": "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F" } });
    for (const dir of ancestors) scope.createEl("option", { text: dir, attr: { value: dir } });
    const pending = h.book.migration;
    scope.value = pending?.source && ancestors.includes(pending.source) ? pending.source : locationFor(chapter, h.book.locations)?.source ?? parent(chapter);
    const current = form.createDiv({ cls: "setting-item-description" });
    form.createEl("label", { text: "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A" });
    const listId = "mm-dirs-" + crypto.randomUUID();
    const dest = form.createEl("input", { attr: { "aria-label": "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A", list: listId, placeholder: "\u041F\u0443\u0442\u044C \u0432\u043D\u0443\u0442\u0440\u0438 \u0445\u0440\u0430\u043D\u0438\u043B\u0438\u0449\u0430" } });
    const options = form.createEl("datalist", { attr: { id: listId } });
    for (const dir of vault.getAllLoadedFiles().filter((f) => f instanceof import_obsidian.TFolder && !f.isRoot()).map((f) => f.path).sort(order.compare)) {
      options.createEl("option", { attr: { value: dir } });
    }
    form.createDiv({ cls: "setting-item-description", text: "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438 \u044D\u0442\u043E\u0433\u043E \u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F \u0431\u0443\u0434\u0443\u0442 \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438 \u043F\u0435\u0440\u0435\u043D\u0435\u0441\u0435\u043D\u044B. \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438 \u0438 \u0434\u0440\u0443\u0433\u0438\u0435 \u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F \u043E\u0441\u0442\u0430\u043D\u0443\u0442\u0441\u044F \u043D\u0430 \u043C\u0435\u0441\u0442\u0435." });
    const message = form.createDiv({ cls: "setting-item-description", attr: { role: "status" } });
    const buttons = form.createDiv("modal-button-container");
    const reset = buttons.createEl("button", { text: "\u0421\u0442\u0430\u043D\u0434\u0430\u0440\u0442\u043D\u044B\u0439 \u043F\u0443\u0442\u044C", attr: { type: "button" } });
    const cancel = buttons.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430", attr: { type: "button" } });
    const save = buttons.createEl("button", { text: "\u041F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u044C", cls: "mod-cta", attr: { type: "submit" } });
    const changed = () => {
      current.setText("\u0421\u0435\u0439\u0447\u0430\u0441: " + directory(scope.value, true, false, h.book.locations));
      dest.value = h.book.locations.find((l) => l.source === scope.value)?.target ?? scope.value + "/\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438";
      reset.disabled = !h.book.locations.some((l) => l.source === scope.value);
      if (pending) {
        scope.disabled = dest.disabled = reset.disabled = true;
        if (scope.value !== pending.source) {
          message.setText("\u041E\u0442\u043A\u0440\u043E\u0439 \u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u0435 \xAB" + pending.source + "\xBB, \u0447\u0442\u043E\u0431\u044B \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C \u043F\u0435\u0440\u0435\u043D\u043E\u0441.");
          save.disabled = true;
        } else {
          dest.value = pending.target ?? directory(scope.value, true, false, h.book.locations);
          save.setText("\u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C \u043F\u0435\u0440\u0435\u043D\u043E\u0441");
        }
      }
    };
    changed();
    scope.onchange = changed;
    cancel.onclick = () => dialog.close();
    const apply = async (target2) => {
      if (h.path !== chapter || h.panel !== this || !(vault.getAbstractFileByPath(scope.value) instanceof import_obsidian.TFolder)) {
        message.setText("\u0420\u0443\u043A\u043E\u043F\u0438\u0441\u044C \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0430\u0441\u044C. \u041E\u0442\u043A\u0440\u043E\u0439 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0443 \u0437\u0430\u043D\u043E\u0432\u043E.");
        return;
      }
      const source = scope.value;
      scope.disabled = dest.disabled = reset.disabled = cancel.disabled = save.disabled = true;
      message.setText("\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A\u2026");
      try {
        if (target2 !== null) {
          target2 = catalog(target2);
          const existing = vault.getAbstractFileByPath(target2);
          if (existing && !(existing instanceof import_obsidian.TFolder)) throw Error("\u041F\u0443\u0442\u044C \u0437\u0430\u043D\u044F\u0442 \u0444\u0430\u0439\u043B\u043E\u043C: \xAB" + target2 + "\xBB.");
          if (vault.getMarkdownFiles().some((f) => under(f.path, target2) && !h.isRecord(f.path)))
            throw Error("\u0412 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u043C \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435 \u0435\u0441\u0442\u044C \u043E\u0431\u044B\u0447\u043D\u044B\u0435 \u0437\u0430\u043C\u0435\u0442\u043A\u0438. \u0412\u044B\u0431\u0435\u0440\u0438 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u044B\u0439 \u043A\u0430\u0442\u0430\u043B\u043E\u0433 \u0434\u043B\u044F \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A.");
        }
        await h.book.changeLocation(source, target2);
        dialog.close();
        new import_obsidian.Notice("\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u043E\u0434\u043A\u043B\u0435\u0435\u043A \u043E\u0431\u043D\u043E\u0432\u043B\u0451\u043D.");
        h.panel?.render();
        h.syncSources(true);
      } catch (e) {
        message.setText(e instanceof Error ? e.message : String(e));
        cancel.disabled = false;
        save.disabled = false;
        if (h.book.migration) {
          save.setText("\u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C \u043F\u0435\u0440\u0435\u043D\u043E\u0441");
        } else {
          scope.disabled = dest.disabled = false;
          reset.disabled = !h.book.locations.some((l) => l.source === source);
        }
      }
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      void apply(h.book.migration ? h.book.migration.target : dest.value);
    };
    reset.onclick = () => void apply(null);
    dialog.open();
    dest.focus();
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
    return c.places.filter((p) => p.path === this.host.path).sort((a, b) => Number(!!a.lost) - Number(!!b.lost) || comparePlaces(a, b))[0];
  }
  render() {
    const h = this.host;
    this.el.toggleClass("mm-compact", h.compact);
    this.rail.hidden = !h.compact;
    this.setWidth();
    if (h.compact) {
      this.layout();
      return;
    }
    const local = h.book.here(h.path).filter((c) => !h.removing.has(c));
    const part = folders(h.path).length >= 2 ? h.book.inFolder(parent(h.path)).filter((c) => !h.removing.has(c)) : [];
    const groups = {
      \u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438: local.filter((c) => c.kind === "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438"),
      \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438: local.filter((c) => c.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438"),
      \u0427\u0430\u0441\u0442\u044C: part
    };
    const cards = groups[h.kind];
    const separate = h.kind === "\u0427\u0430\u0441\u0442\u044C" || !cards.length && h.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438";
    const owner = separate ? this.controls : this.el;
    if (this.list.parentElement !== owner) owner.append(this.list);
    this.controls.toggleClass("mm-static-list", separate);
    this.list.toggleClass("mm-part", !!this.folder);
    this.el.toggleClass("mm-chapter", h.kind !== "\u0427\u0430\u0441\u0442\u044C");
    this.captureTools.hidden = h.kind === "\u0427\u0430\u0441\u0442\u044C" || !!h.pending;
    this.captureTools.toggleClass("mm-capture-spares", h.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438");
    this.spareTools.hidden = true;
    this.plus.hidden = false;
    this.partPlus.hidden = !this.folder;
    for (const [k, b] of this.tabs) {
      const label = tabsLabels[k] + " (" + groups[k].length + ")";
      if (b.textContent !== label) b.setText(label);
      b.toggleClass("is-active", h.kind === k);
      b.setAttribute("aria-pressed", String(h.kind === k));
    }
    for (const [c, row] of this.rows)
      if (!cards.includes(c)) {
        row.destroy();
        this.rows.delete(c);
      }
    this.stage.querySelector(".mm-empty")?.remove();
    if (!cards.length && h.kind !== "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438")
      this.stage.createDiv({
        cls: "mm-empty",
        text: h.kind === "\u0427\u0430\u0441\u0442\u044C" ? this.folder ? "\u041D\u0430\u0436\u043C\u0438 \xAB+\xBB, \u0447\u0442\u043E\u0431\u044B \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443 \u043A \u044D\u0442\u043E\u0439 \u0447\u0430\u0441\u0442\u0438." : "\u0423 \u0433\u043B\u0430\u0432\u044B \u043D\u0435\u0442 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 \u0447\u0430\u0441\u0442\u0438." : "\u041F\u043E\u0441\u0442\u0430\u0432\u044C \u043A\u0443\u0440\u0441\u043E\u0440 \u043D\u0430 \u0441\u043B\u043E\u0432\u043E \u0438\u043B\u0438 \u0432\u044B\u0434\u0435\u043B\u0438 \u0442\u0435\u043A\u0441\u0442 \u0438 \u043D\u0430\u0436\u043C\u0438 \xAB\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u0432 \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438\xBB \u0438\u043B\u0438 \xAB\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0432 \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438\xBB."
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
    if (h.compact) {
      this.layout();
      return;
    }
    for (const [c, r] of this.rows) {
      r.el.toggleClass("is-active", c === h.selected);
      r.el.toggleClass("mm-hit", h.highlights.has(c));
      r.heading();
    }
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
    header.createEl("strong", { text: "\u0412\u0441\u0435 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0438" });
    action(header, "\u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C", "chevron-up", () => {
      h.placesOpen = false;
      h.preview = void 0;
      this.related();
    });
    for (const p of [...c.places].sort(comparePlaces)) {
      const item = this.upper.createDiv("mm-place");
      const a = item.createDiv("mm-place-text");
      const local = p.path === h.path;
      item.toggleClass("mm-origin", this.primary(c) === p);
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
      }
      action(tools, "\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C", "relink", (e) => h.startMove(c, p, e));
      action(tools, "\u0423\u0431\u0440\u0430\u0442\u044C \u044D\u0442\u0443 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0443", "unlink", () => h.unlink(c, p));
    }
  }
  edit(c) {
    this.rows.get(c)?.edit();
    this.reveal(c);
  }
  reveal(c) {
    this.layout();
    if (!c.folder) return;
    requestAnimationFrame(() => {
      const r = this.rows.get(c);
      if (!r || !this.folder) return;
      const y = r.el.offsetTop;
      if (y < this.list.scrollTop || y + r.el.offsetHeight > this.list.scrollTop + this.list.clientHeight)
        this.list.scrollTop = Math.max(0, y - 16);
    });
  }
  layout() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.positionRows();
    });
  }
  positionMarkers(top, base) {
    const h = this.host, cm = this.cm;
    const anchors = [];
    const inset = this.railHeader.offsetHeight + 3;
    for (const c of h.book.here(h.path)) {
      if (c.kind !== "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438" || h.removing.has(c)) continue;
      for (const p of c.places) {
        if (p.path !== h.path) continue;
        let y;
        if (p.title) {
          const title = cm.scrollDOM.querySelector(".inline-title");
          y = title?.getClientRects().length ? title.getBoundingClientRect().top - top : inset;
        } else {
          const at = p.lost ? p.boundary : p.from;
          if (at === void 0 || at < 0 || at > cm.state.doc.length) continue;
          const rect = cm.coordsAtPos(at);
          y = rect ? (rect.top + rect.bottom) / 2 - top - 8 : base + cm.lineBlockAt(at).top;
        }
        if (Number.isFinite(y)) anchors.push({ c, p, y: Math.max(inset, y) });
      }
    }
    anchors.sort((a, b) => a.y - b.y || comparePlaces(a.p, b.p));
    const groups = [];
    for (const a of anchors) {
      const prev = groups.at(-1);
      if (prev && a.y - prev[0].y < 18) prev.push(a);
      else groups.push([a]);
    }
    const keys = /* @__PURE__ */ new Set();
    for (const group of groups) {
      const key2 = group.map(({ p }) => p.id).join("|");
      keys.add(key2);
      let b = this.markerButtons.get(key2);
      const label = group.map(({ p }) => (p.lost ? "\u041D\u0443\u0436\u043D\u0430 \u043F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0430: " : "") + shortQuote(p)).join("\n");
      if (!b) {
        b = action(this.railMarkers, label, "message-square", () => {
        });
        b.onmousedown = (e) => e.preventDefault();
        b.addClass("mm-rail-marker");
        if (group.length > 1) b.createSpan({ text: String(group.length), cls: "mm-rail-count" });
        this.markerButtons.set(key2, b);
      }
      b.onclick = (event) => {
        event.stopPropagation();
        if (!h.current() || h.panel !== this || !h.compact) return;
        const { c, p } = group[0];
        if (!h.book.cards.includes(c) || !c.places.includes(p) || p.path !== h.path) return;
        h.kind = "\u041F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0438";
        if (group.length === 1) h.choose(c, p);
        h.setCompact(false);
        if (group.length === 1) h.panel?.reveal(c);
      };
      b.title = label;
      b.setAttribute("aria-label", label);
      b.style.top = group[0].y + "px";
      b.toggleClass("mm-rail-hit", group.some(({ c }) => h.highlights.has(c)));
      b.toggleClass("mm-rail-lost", group.some(({ p }) => p.lost));
    }
    for (const [key2, b] of this.markerButtons)
      if (!keys.has(key2)) {
        b.remove();
        this.markerButtons.delete(key2);
      }
  }
  positionRows() {
    if (!this.el.isConnected) return;
    this.setWidth();
    const cm = this.cm, scroller = cm.scrollDOM;
    const viewport = scroller.clientHeight;
    this.el.style.setProperty("--mm-viewport", viewport + "px");
    const style = getComputedStyle(scroller);
    this.controls.style.top = this.railHeader.style.top = -(parseFloat(style.paddingTop) || 0) + "px";
    const contentHeight = cm.contentHeight;
    const top = this.el.getBoundingClientRect().top;
    const base = cm.documentTop - top;
    const height = Math.max(viewport, base + contentHeight + (parseFloat(style.paddingBottom) || 0));
    if (this.host.compact) {
      this.positionMarkers(top, base);
      this.setHeight(height);
      return;
    }
    const host = this.host;
    const range = cm.state.selection.main;
    const rect = host.kind !== "\u0427\u0430\u0441\u0442\u044C" && !host.pending && host.current() ? cm.coordsAtPos(range.head, range.empty || range.head !== range.to ? 1 : -1) : null;
    this.captureTools.hidden = !rect;
    this.captureTools.toggleClass("mm-capture-spares", host.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438");
    const selected = !!host.spareRange();
    this.spareTools.hidden = !rect || host.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438" && !selected;
    for (const button of this.spareTools.querySelectorAll("button")) button.disabled = !selected;
    if (rect) {
      const y = (rect.top + rect.bottom) / 2 - top;
      this.captureTools.style.top = y + "px";
    }
    if (this.list.parentElement === this.controls) {
      this.setHeight(height);
      this.stage.style.height = "";
      return;
    }
    const inset = this.controls.firstElementChild.offsetHeight + 6;
    const width = Math.max(1, this.stage.clientWidth - 18);
    const items = Array.from(this.rows, ([c, row]) => {
      const p = this.primary(c);
      let y = Infinity;
      let line = null;
      const at = p?.lost ? p.boundary : p?.from;
      if (p && at !== void 0 && at <= cm.state.doc.length) {
        if (p.title) {
          line = -1;
          const inline = cm.scrollDOM.querySelector(".inline-title");
          y = inline?.getClientRects().length ? inline.getBoundingClientRect().top - top : inset;
        } else {
          line = cm.state.doc.lineAt(at).number;
          const rect2 = cm.coordsAtPos(at);
          const blockTop = base + cm.lineBlockAt(at).top;
          if (rect2) row.lineOffset = rect2.top - top - blockTop;
          y = blockTop + row.lineOffset;
        }
      }
      return {
        row,
        y,
        line,
        at: line === null ? Infinity : p?.title ? -1 : at ?? Infinity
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
        if (row.el.style.width !== w + "px") {
          row.el.style.width = w + "px";
          row.sizeInput();
        }
      });
    }
    const sizes = rows.map((b) => b.items.map((item) => item.row.measure()));
    let end = inset;
    for (let i = 0; i < rows.length; ) {
      const first = rows[i].items[0];
      let next = i + 1;
      while (next < rows.length && rows[next].items[0].line === first.line && Math.abs(rows[next].items[0].y - first.y) <= cm.defaultLineHeight * 0.45)
        next++;
      end = Math.max(end, Number.isFinite(first.y) ? first.y : inset);
      const room = Math.min(
        viewport - inset,
        Math.min(height, rows[next]?.items[0].y ?? Infinity) - end
      );
      const limits = previews(sizes.slice(i, next), room);
      const start = i;
      for (; i < next; i++) {
        let tallest = 0;
        rows[i].items.forEach(({ row }, j) => {
          row.el.style.top = end + "px";
          const shown = row.preview(limits[i - start][j]);
          const size = sizes[i][j];
          tallest = Math.max(tallest, shown === 1 ? size.one : shown === 2 ? size.two : size.full);
        });
        end += tallest + rowGap;
      }
    }
    this.setHeight(Math.max(height, end));
  }
};
var Row = class {
  constructor(panel, c) {
    __publicField(this, "panel");
    __publicField(this, "c");
    __publicField(this, "el");
    __publicField(this, "title");
    __publicField(this, "badge");
    __publicField(this, "body");
    __publicField(this, "warning");
    __publicField(this, "rebind");
    __publicField(this, "other");
    __publicField(this, "count");
    __publicField(this, "expand");
    __publicField(this, "open", false);
    __publicField(this, "lineOffset", 0);
    __publicField(this, "input");
    __publicField(this, "component");
    __publicField(this, "last");
    this.panel = panel;
    this.c = c;
    const h = panel.host;
    this.el = panel.stage.createDiv("mm-card");
    const head = this.el.createDiv("mm-heading");
    if (c.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438") {
      this.badge = head.createSpan({ cls: "mm-spare-mode", attr: { role: "img" } });
      this.badge.onmousedown = (e) => e.preventDefault();
      this.badge.onclick = (e) => e.stopPropagation();
    }
    this.title = head.createDiv("mm-title");
    if (c.folder) {
      const collapsed = h.book.inFolder(c.home).length > 1;
      this.el.addClass("mm-folder-card");
      this.el.toggleClass("mm-collapsed", collapsed);
      this.expand = action(
        this.el,
        "\u0420\u0430\u0437\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u0438\u043B\u0438 \u0441\u0432\u0435\u0440\u043D\u0443\u0442\u044C",
        collapsed ? "chevron-right" : "chevron-down",
        () => this.collapse(!this.el.hasClass("mm-collapsed"))
      );
      this.expand.setAttribute("aria-expanded", String(!collapsed));
      this.title.onclick = () => this.expand?.click();
    } else {
      this.expand = action(this.el, "\u0420\u0430\u0437\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443", "chevron-right", () => {
        this.open = !this.open;
        h.choose(c, panel.primary(c));
        panel.layout();
      });
      this.expand.hidden = true;
      this.title.onclick = (e) => {
        e.stopPropagation();
        const p = panel.primary(c);
        if (p && !p.lost) h.jump(c, p);
        else h.choose(c, p);
      };
      if (c.kind !== "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438") {
        this.other = action(head, "\u0412\u0441\u0435 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0438", "list-tree", () => {
          if (c.places.length < 2) return;
          const open = h.selected !== c || !h.placesOpen;
          h.choose(c, panel.primary(c));
          h.placesOpen = open;
          panel.related();
        });
        this.count = this.other.createSpan("mm-count");
        const addLink = action(
          head,
          "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0443",
          "link-add",
          (e) => h.startMove(c, void 0, e)
        );
        this.rebind = action(
          head,
          "\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C",
          "relink",
          (e) => h.startMove(c, panel.primary(c), e)
        );
        addLink.onmousedown = this.rebind.onmousedown = (e) => e.preventDefault();
      }
    }
    this.expand.addClass("mm-expand");
    action(head, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0432 \u0441\u043E\u0441\u0435\u0434\u043D\u0435\u0439 \u043F\u0430\u043D\u0435\u043B\u0438", "columns-2", () => void this.openNote(true));
    action(head, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u0439 \u0432\u043A\u043B\u0430\u0434\u043A\u043E\u0439", "external-link", () => void this.openNote(false));
    action(
      head,
      c.kind === "\u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438" ? "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u044C" : "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443",
      "trash-2",
      () => h.removeCard(c)
    );
    this.warning = this.el.createDiv("mm-warning");
    this.body = this.el.createDiv("mm-body");
    this.body.addEventListener(
      "click",
      (e) => {
        const a = e.target.closest("a.internal-link");
        const target2 = a?.getAttribute("data-href");
        if (target2) {
          e.stopPropagation();
          e.preventDefault();
          void h.app.workspace.openLinkText(target2, c.path, e.ctrlKey || e.metaKey);
        }
      },
      true
    );
    this.body.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("a,button")) return;
      const cm = panel.cm, scroller = cm.scrollDOM;
      const top = scroller.scrollTop, doc = cm.state.doc;
      if (!top) return;
      requestAnimationFrame(() => {
        if (h.panel === panel && cm.state.doc === doc && this.el.isConnected && scroller.scrollTop === 0)
          scroller.scrollTop = top;
      });
    });
    this.el.addEventListener("focusin", (e) => {
      if (e.target === this.input && (h.selected !== c || !h.highlights.has(c)))
        h.choose(c, panel.primary(c));
    });
    this.el.onclick = (e) => {
      if (e.target.closest("button")) return;
      if (h.selected !== c || !c.folder && !h.highlights.has(c)) h.choose(c, panel.primary(c));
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
  async openNote(side) {
    const { panel, c } = this, h = panel.host, view = h.view;
    if (!view || h.panel !== panel) return;
    this.input?.blur();
    try {
      await h.book.save(c);
      if (h.panel !== panel || h.view !== view || h.removing.has(c) || !h.book.cards.includes(c) || c.problem)
        return;
      if (c.base === null) return new import_obsidian.Notice("\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043D\u0430\u043F\u0438\u0448\u0438 \u0442\u0435\u043A\u0441\u0442 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438.");
      const file = h.file(c.path);
      const ws = h.app.workspace;
      const target2 = side ? ws.createLeafBySplit(view.leaf, "vertical") : ws.getLeaf("tab");
      await target2.openFile(file, { active: true });
    } catch {
      new import_obsidian.Notice("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443.");
    }
  }
  measure() {
    const chrome = this.el.offsetHeight - this.body.offsetHeight;
    const full = chrome + Math.max(this.body.offsetHeight, this.body.scrollHeight);
    const style = getComputedStyle(this.body);
    const line = parseFloat(style.lineHeight) || 20;
    const pad = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const cap = (n) => {
      const clipped = chrome + Math.round(line * n + pad);
      return this.input || clipped >= full - 1 ? full : clipped;
    };
    return { full, two: cap(2), one: cap(1) };
  }
  preview(lines) {
    const button = this.expand;
    if (!lines && !this.input) this.open = false;
    const visible = this.open ? 0 : lines;
    button.hidden = !lines;
    if (lines && button.getAttribute("aria-expanded") !== String(this.open)) {
      button.setAttribute("aria-expanded", String(this.open));
      button.title = this.open ? "\u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443" : "\u0420\u0430\u0437\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443";
      button.setAttribute("aria-label", button.title);
      (0, import_obsidian.setIcon)(button, this.open ? "chevron-down" : "chevron-right");
    }
    this.body.style.maxHeight = visible ? "calc(" + visible + "lh + 8px)" : "";
    this.body.toggleClass("mm-preview", !!visible);
    return visible;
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
    if (this.badge) {
      const source = c.places.length === 1 ? c.places[0] : void 0;
      const origin = source && !source.title ? panel.host.recovery.memory.anchors[source.id]?.original ?? source : void 0;
      let mode = c.spareMode ?? (source?.title ? "cut" : void 0);
      if (!mode && origin) {
        if (origin.from === origin.to && origin.quote === "") mode = "cut";
        else if (origin.to > origin.from && origin.quote) mode = "copy";
      }
      this.badge.hidden = !mode;
      if (mode && this.badge.dataset.mode !== mode) {
        this.badge.dataset.mode = mode;
        this.badge.empty();
        drawIcon(this.badge, mode === "cut" ? "extract" : "copy");
        (0, import_obsidian.setTooltip)(this.badge, mode === "cut" ? "\u0412\u044B\u0440\u0435\u0437\u0430\u043D\u043E" : "\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u043E", { placement: "top" });
      }
    }
    this.title.setText(c.folder ? stem(c.path) : p ? shortQuote(p) : "\u0411\u0435\u0437 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0438");
    this.title.title = this.title.getText();
    if (this.other && this.count) {
      this.other.disabled = c.places.length < 2;
      this.count.setText(String(c.places.length));
    }
    if (this.rebind) this.rebind.hidden = !p;
  }
  render() {
    const { c, panel } = this, h = panel.host;
    this.heading();
    this.warning.empty();
    const local = c.places.filter((p) => p.path === h.path).sort(comparePlaces);
    for (const [i, p] of local.entries()) {
      if (!p.lost) continue;
      const box = this.warning.createDiv();
      const reason = p.removed ? "\u0424\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u0443\u0434\u0430\u043B\u0451\u043D, \u0441\u0432\u044F\u0437\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430" : "\u041D\u0443\u0436\u043D\u0430 \u043F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0430";
      box.createDiv({ text: reason + " \xB7 " + (i + 1) + " \xB7 \xAB" + shortQuote(p) + "\xBB" });
      action(box, "\u041F\u0435\u0440\u0435\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C", "relink", (e) => h.startMove(c, p, e));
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
    if (c.problem && !c.text) {
      this.body.empty();
      return;
    }
    this.last = c.text;
    this.component?.unload();
    this.body.empty();
    if (!c.text) {
      this.body.setText("\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443\u2026");
      return;
    }
    this.component = new import_obsidian.Component();
    this.component.load();
    const target2 = this.body.createDiv("markdown-rendered");
    void import_obsidian.MarkdownRenderer.render(h.app, c.text, target2, c.path, this.component);
  }
  edit(offset) {
    if (this.c.problem) return;
    const { panel, c } = this, h = panel.host;
    if (h.selected !== c || !h.highlights.has(c)) h.choose(c, panel.primary(c));
    if (this.input) return;
    if (c.folder) {
      this.collapse(false);
      this.expand.hidden = true;
    } else {
      this.body.style.maxHeight = "";
      this.body.removeClass("mm-preview");
    }
    this.component?.unload();
    this.body.empty();
    this.last = void 0;
    c.editing = true;
    const input = this.input = this.body.createEl("textarea", {
      attr: { rows: "1", placeholder: "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u043E\u0434\u043A\u043B\u0435\u0439\u043A\u0443\u2026" }
    });
    input.value = c.text;
    input.oninput = () => {
      const value = c.text.includes("\r\n") ? input.value.replace(/\n/g, "\r\n") : input.value;
      h.book.edit(c, value);
      this.sizeInput();
      panel.layout();
    };
    input.onblur = () => {
      c.editing = false;
      this.input = void 0;
      if (c.folder) this.expand.hidden = false;
      h.book.save(c);
      if (!c.text.trim() && c.base === null && !c.problem)
        queueMicrotask(() => {
          if (!c.editing && h.book.discardEmpty(c)) {
            if (h.selected === c) h.choose();
            h.panel?.render();
          }
        });
      this.render();
      panel.layout();
    };
    input.focus({ preventScroll: true });
    if (offset != null) input.setSelectionRange(offset, offset);
    this.sizeInput();
    panel.layout();
  }
  sizeInput() {
    if (!this.input) return;
    this.input.style.height = "auto";
    this.input.style.height = this.input.scrollHeight + 2 + "px";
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
