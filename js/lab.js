"use strict";
// Clémentine Garoche's Lab: an Unreal render of a workshop where each object leads to a project.
// Scene coordinates are pixels of the 2400 x 1600 render (base.webp). Data: zones.js, content.js.

// ---------------------------------------------------------------- helpers

const $ = (id) => document.getElementById(id);
const SVG_NS = "http://www.w3.org/2000/svg";
const SCENE_W = 2400;
const SCENE_H = 1600;
const isTouch = matchMedia("(hover: none)").matches;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const portraitPhone = matchMedia("(orientation: portrait) and (max-width: 700px)");
const phoneWidth = matchMedia("(max-width: 700px)");
const viewW = () => document.documentElement.clientWidth;
const viewH = () => document.documentElement.clientHeight;
const smallScreen = () => viewW() <= 640 || viewH() <= 560;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const bookIsOpen = () => $("book").classList.contains("on");

const stage = $("stage");
const sceneScale = () => stage.offsetWidth / SCENE_W; // css px per scene px

function hrefOf(key) {
  if (EXTRAS[key]) return EXTRAS[key].href;
  const link = PROJECTS[key].link;
  return link.startsWith("http") ? link : "https://www.artstation.com/artwork/" + link;
}
const titleOf = (key) => (EXTRAS[key] || PROJECTS[key]).title;
const actionOf = (key) => (EXTRAS[key] ? EXTRAS[key].action : "Open the project");

function setLinkTarget(a, url) {
  a.setAttribute("href", url);
  if (!url.startsWith("mailto")) {
    a.setAttribute("target", "_blank");
    a.setAttribute("rel", "noopener");
  }
}

function openUrl(url) {
  const a = document.createElement("a");
  setLinkTarget(a, url);
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function playSafe(video) {
  const p = video.play();
  if (p) p.catch(() => {});
}

// WebGL: a program drawing one full-screen quad, and textures from images
function quadProgram(gl, fragmentSource) {
  const compile = (type, source) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, `
    attribute vec2 p;
    varying vec2 vUv;
    void main() { vUv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  return program;
}

function loadTexture(gl, unit, src, { nearest = false, onload } = {}) {
  const tex = gl.createTexture();
  const filter = nearest ? gl.NEAREST : gl.LINEAR;
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  const img = new Image();
  img.onload = () => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (onload) onload(img);
  };
  img.src = src;
}

function fitCanvas(canvas, maxRatio, maxWidth = Infinity) {
  const r = canvas.getBoundingClientRect();
  const ratio = Math.min(maxRatio, devicePixelRatio || 1);
  const w = Math.min(maxWidth, Math.round(r.width * ratio));
  const h = Math.round((w * r.height) / r.width) || 0;
  if (w > 0 && (canvas.width !== w || canvas.height !== h)) {
    canvas.width = w;
    canvas.height = h;
  }
}

// Soft round sprite, tinted on demand (dust motes and the VFX book aura)
const glowSprite = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.18, "rgba(255,255,255,.75)");
  r.addColorStop(0.45, "rgba(255,255,255,.14)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return c;
})();
const tintCache = {};
function tintedSprite(rgb) {
  const key = rgb.map((v) => (v >> 3) << 3).join();
  if (!tintCache[key]) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.drawImage(glowSprite, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = `rgb(${key})`;
    g.fillRect(0, 0, 64, 64);
    tintCache[key] = c;
  }
  return tintCache[key];
}

// ---------------------------------------------------------------- scene objects

// Per interactive object: outline (svg path), occluder (path masking the outline),
// zone (svg link), word (side list link), anim (hover animation).
const items = {};
let manifest = {};
let current = null; // object under the cursor or selected
let armed = null; // touch: object tapped once, a second tap opens it

function createHoverAnim(key) {
  const name = (PROJECTS[key] || EXTRAS[key]).hover;
  const m = manifest[name];
  if (!m) return null;
  const el = document.createElement("div");
  el.className = "ov";
  Object.assign(el.style, {
    left: (m.x / SCENE_W) * 100 + "%",
    top: (m.y / SCENE_H) * 100 + "%",
    width: (m.w / SCENE_W) * 100 + "%",
    height: (m.h / SCENE_H) * 100 + "%",
  });
  if (m.mask) el.style.webkitMaskImage = el.style.maskImage = `url(${m.mask})`;
  const fullFrame = m.w >= SCENE_W;
  if (fullFrame) el.classList.add("full");
  const timing = HOVER_TIMING[name] || {};
  const anim = { key, m, el, fullFrame, want: false, start: (timing.startFrame || 0) / 24 };

  if (m.type === "S") {
    // sprite sheet, played frame by frame forward on hover and backward on leave
    const c = document.createElement("canvas");
    c.width = m.tw;
    c.height = m.th;
    el.appendChild(c);
    Object.assign(anim, { ctx: c.getContext("2d"), frame: 0, returnFrame: timing.returnFrame, img: new Image() });
    anim.img.decoding = "async";
    anim.img.onload = () => drawFrame(anim);
    anim.img.src = m.file;
  } else {
    // video: "L" loops while hovered, "O" plays once to the end
    const v = document.createElement("video");
    Object.assign(v, { muted: true, loop: m.type === "L", playsInline: true, preload: "auto", src: m.file });
    v.setAttribute("muted", "");
    el.appendChild(v);
    anim.video = v;
    if (m.type === "O")
      v.addEventListener("ended", () => {
        anim.playing = false;
        el.classList.remove("on");
        el.style.opacity = "";
        setOutline(anim, 0);
        setTimeout(() => !anim.playing && (v.currentTime = 0), 260);
      });
  }
  stage.insertBefore(el, $("lines"));
  return anim;
}

// Outline of the object for a given animation frame (animated objects change shape)
function setOutline(anim, frame) {
  const item = items[anim.key];
  const moving = anim.m.outl && frame > 0;
  const d = moving ? anim.m.outl[frame] : ZONES[anim.key].o;
  const occ = moving && anim.m.occ ? anim.m.occ[frame] : ZONES[anim.key].occ || "";
  if (anim.outlineD !== d) item.outline.setAttribute("d", (anim.outlineD = d));
  if (anim.occD !== occ) item.occluder.setAttribute("d", (anim.occD = occ));
}

function blit(anim, frame, alpha) {
  const { m, ctx, img } = anim;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, (frame % m.cols) * m.tw, Math.floor(frame / m.cols) * m.th, m.tw, m.th, 0, 0, m.tw, m.th);
  ctx.globalAlpha = 1;
}

function drawFrame(anim) {
  if (!anim.img.complete || !anim.img.naturalWidth) return;
  blit(anim, anim.frame, 1);
  setOutline(anim, anim.frame);
}

// 24 fps clock for sprite sheets, one-shot fades and animated outlines
let lastTick = 0;
function tick(t) {
  requestAnimationFrame(tick);
  if (t - lastTick < 1000 / 24 - 2) return;
  lastTick = t;
  for (const item of Object.values(items)) {
    const a = item.anim;
    if (!a) continue;
    if (a.ctx) stepSprite(a);
    else {
      if (a.m.type === "O" && a.playing) a.el.style.opacity = clamp((a.m.n - 1 - a.video.currentTime * 24) / 12, 0, 1);
      if (a.m.outl) setOutline(a, a.want || a.playing ? Math.floor(a.video.currentTime * 24) % a.m.n : 0);
    }
  }
}

function stepSprite(a) {
  const target = a.want ? a.m.n - 1 : 0;
  if (a.fade != null && a.want) {
    // hovered again during the return cross-fade: resume from where it was
    a.frame = a.fadeFrom;
    a.fade = null;
    drawFrame(a);
  }
  if (!a.want && a.returnFrame != null && a.frame > a.returnFrame) {
    if (a.fade == null) {
      a.fade = 0;
      a.fadeFrom = a.frame;
      setOutline(a, a.returnFrame);
    }
    a.fade++;
    if (a.img.complete) {
      blit(a, a.fadeFrom, 1);
      blit(a, a.returnFrame, a.fade / 5);
    }
    if (a.fade >= 5) {
      a.frame = a.returnFrame;
      a.fade = null;
      drawFrame(a);
    }
  } else if (a.frame !== target) {
    a.frame += a.frame < target ? 1 : -1;
    drawFrame(a);
  }
  a.el.classList.toggle("on", a.want || a.frame > 0);
}

function startAnim(a) {
  a.want = true;
  if (!a.video) return;
  if (a.m.type === "O") {
    if (a.playing) return;
    a.playing = true;
    a.video.currentTime = a.start;
  } else a.video.currentTime = 0;
  playSafe(a.video);
  a.el.classList.add("on");
}

function stopAnim(a) {
  a.want = false;
  if (!a.video || a.m.type === "O") return;
  a.el.classList.remove("on");
  setTimeout(() => !a.want && a.video.pause(), 250);
}

// Stops an animation at once (another object is hovered)
function resetAnim(a) {
  a.want = false;
  a.playing = false;
  a.el.style.opacity = "";
  if (!a.fullFrame) a.el.classList.add("cut");
  a.el.classList.remove("on");
  if (a.fullFrame && a.video) {
    setTimeout(() => {
      if (a.playing || a.want) return;
      a.video.pause();
      a.video.currentTime = 0;
    }, 260);
    return;
  }
  if (a.video) {
    a.video.pause();
    a.video.currentTime = 0;
  } else {
    a.frame = 0;
    a.fade = null;
    drawFrame(a);
  }
  setOutline(a, 0);
  requestAnimationFrame(() => requestAnimationFrame(() => a.el.classList.remove("cut")));
}

function enter(key) {
  if (current && current !== key) leave(current);
  for (const [k, item] of Object.entries(items)) {
    const a = item.anim;
    if (k !== key && a && (a.frame > 0 || a.playing || a.el.classList.contains("on"))) resetAnim(a);
  }
  current = key;
  const item = items[key];
  $("lines").classList.add("hov");
  item.outline.classList.add("on");
  if (item.word) {
    item.word.classList.add("on");
    scrollListTo(item.word);
  }
  if (item.anim) startAnim(item.anim);
  showTip(key);
}

function leave(key) {
  const item = items[key];
  item.outline.classList.remove("on");
  if (item.word) item.word.classList.remove("on");
  if (item.anim) stopAnim(item.anim);
  if (current === key) {
    current = null;
    $("lines").classList.remove("hov");
    $("tip").classList.remove("show");
  }
}

// Hover, focus and tap behaviour shared by the zones of the scene and the words of the list
function bindTarget(el, key, { fromList = false } = {}) {
  if (!isTouch) {
    el.addEventListener("mouseenter", () => enter(key));
    el.addEventListener("mouseleave", () => leave(key));
  }
  el.addEventListener("focus", () => enter(key));
  el.addEventListener("blur", () => {
    if (!(fromList && isTouch && armed === key)) leave(key); // closing the list sheet keeps the tapped object selected
  });
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    if (isTouch && armed !== key) {
      // first tap selects, the second opens
      e.preventDefault();
      armed = key;
      if (fromList) {
        if (phoneWidth.matches) setListOpen(false);
        enter(key);
        revealInScene(key);
      } else enter(key);
      return;
    }
    armed = null;
    if (key === "grimoire") {
      e.preventDefault();
      openBook();
    }
  });
}

function buildScene() {
  const lines = $("lines");
  const defs = lines.querySelector("defs");
  for (const [key, zone] of Object.entries(ZONES)) {
    if (!PROJECTS[key] && !EXTRAS[key]) continue;
    const item = (items[key] = {});

    const outline = document.createElementNS(SVG_NS, "path");
    outline.setAttribute("class", EXTRAS[key] ? "ol sp" : "ol");
    outline.setAttribute("d", zone.o);
    outline.setAttribute("mask", `url(#m_${key})`);
    lines.appendChild(outline);

    // parts of the outline hidden by objects in front
    const mask = document.createElementNS(SVG_NS, "mask");
    mask.id = "m_" + key;
    for (const [k, v] of Object.entries({ maskUnits: "userSpaceOnUse", x: 0, y: 0, width: SCENE_W, height: SCENE_H })) mask.setAttribute(k, v);
    mask.innerHTML = `<rect width="${SCENE_W}" height="${SCENE_H}" fill="#fff"/><path d="${zone.occ || ""}" fill="#000"/>`;
    defs.appendChild(mask);

    const link = document.createElementNS(SVG_NS, "a");
    const url = hrefOf(key);
    if (url) setLinkTarget(link, url);
    else link.setAttribute("tabindex", "0");
    link.setAttribute("aria-label", `${titleOf(key)}, ${actionOf(key)}`);
    const area = document.createElementNS(SVG_NS, "path");
    area.setAttribute("d", zone.d);
    area.setAttribute("class", "z");
    link.appendChild(area);
    $("hit").appendChild(link);
    bindTarget(link, key);
    link.addEventListener("keydown", (e) => e.key === "Enter" && key === "grimoire" && openBook());

    Object.assign(item, { outline, occluder: mask.lastChild, zone: link, anim: createHoverAnim(key) });
  }
  buildList();
  for (const key in PROJECTS) new Image().src = `thumbs/${key}.webp`; // tooltips ready before the first hover
  requestAnimationFrame(tick);
  scene.refresh();
}

// ---------------------------------------------------------------- tooltip

function animBounds(a) {
  if (!a.bounds) {
    const b = [1e9, 1e9, -1e9, -1e9];
    for (const d of a.m.outl) {
      const v = d.match(/-?\d+/g) || [];
      for (let i = 0; i < v.length; i += 2) {
        b[0] = Math.min(b[0], +v[i]);
        b[1] = Math.min(b[1], +v[i + 1]);
        b[2] = Math.max(b[2], +v[i]);
        b[3] = Math.max(b[3], +v[i + 1]);
      }
    }
    a.bounds = b;
  }
  return a.bounds;
}

function sceneRect(x0, y0, x1, y1) {
  const s = stage.getBoundingClientRect();
  const f = s.width / SCENE_W;
  return { left: s.left + x0 * f, top: s.top + y0 * f, right: s.left + x1 * f, bottom: s.top + y1 * f, width: (x1 - x0) * f, height: (y1 - y0) * f };
}

function showTip(key) {
  const tip = $("tip");
  const [thumb, title, action] = tip.children;
  const isProject = !!PROJECTS[key];
  tip.classList.toggle("th", isProject);
  if (isProject) {
    const src = `thumbs/${key}.webp`;
    if (thumb.getAttribute("src") !== src) thumb.src = src;
    thumb.alt = PROJECTS[key].title;
  }
  title.textContent = titleOf(key);
  action.textContent = isTouch ? "Tap again to open" : actionOf(key);

  // the box to point at: the whole animation if it moves, else the outline
  const item = items[key];
  let r = item.outline.getBoundingClientRect();
  if (item.anim && item.anim.m.outl) r = sceneRect(...animBounds(item.anim));
  let place = TIP_PLACEMENT[key];
  if (place === "below-rest") r = item.outline.getBoundingClientRect();
  if (place && typeof place === "object") {
    const p = sceneRect(place.at[0], place.at[1], place.at[0], place.at[1]);
    r = p;
    place = place.dir;
  }
  if (place === "books") {
    const s = stage.getBoundingClientRect();
    place = s.top + 211 * (s.width / SCENE_W) - (smallScreen() ? 150 : 190) > 60 ? "above" : "below";
  }

  let x = r.left + r.width / 2;
  let y = r.top;
  let below = false;
  const side = place === "left" || place === "right" ? place : null;
  if (side) {
    y = r.top + r.height / 2;
    x = side === "left" ? r.left - 12 : r.right + 12;
  } else if (place === "below" || place === "below-rest") {
    y = r.bottom;
    below = true;
  } else if (place !== "above" && place !== "center" && y < (isProject ? (smallScreen() ? 175 : 212) : 120)) {
    y = r.bottom; // no room above
    below = true;
  }
  tip.classList.toggle("below", below);
  tip.classList.toggle("left", side === "left");
  tip.classList.toggle("right", side === "right");
  tip.classList.toggle("mid", place === "center");
  tip.style.left = (side ? x : clamp(x, 130, viewW() - 130)) + "px";
  tip.style.top = y + "px";
  tip.classList.add("show");
  keepTipOnScreen(tip);
}

function keepTipOnScreen(tip) {
  const vv = window.visualViewport;
  if (!vv) return;
  const q = tip.getBoundingClientRect();
  const left = vv.offsetLeft + 8, top = vv.offsetTop + 8;
  const right = left + vv.width - 16, bottom = top + vv.height - 16;
  const dx = q.left < left ? left - q.left : q.right > right ? right - q.right : 0;
  const dy = q.top < top ? top - q.top : q.bottom > bottom ? bottom - q.bottom : 0;
  if (dx) tip.style.left = parseFloat(tip.style.left) + dx + "px";
  if (dy) tip.style.top = parseFloat(tip.style.top) + dy + "px";
}

// ---------------------------------------------------------------- side list

function setListOpen(open) {
  $("side").classList.toggle("open", open);
  $("stog").setAttribute("aria-expanded", open);
}

function scrollListTo(word) {
  const list = $("olist");
  if (list.scrollHeight <= list.clientHeight + 1) return;
  const lr = list.getBoundingClientRect();
  const wr = word.getBoundingClientRect();
  if (wr.top < lr.top + 20 || wr.bottom > lr.bottom - 20)
    list.scrollBy({ top: wr.top - lr.top - list.clientHeight / 2, behavior: "smooth" });
}

// In portrait the scene scrolls sideways: bring the object into view
function revealInScene(key) {
  if (!portraitPhone.matches) return;
  const [x, , w] = ZONES[key].bb;
  document.querySelector(".wrap").scrollTo({ left: (x + w / 2) * sceneScale() - viewW() / 2, behavior: "smooth" });
}

function buildList() {
  const list = $("olist");
  const addWord = (key, label) => {
    if (!items[key]) return;
    const a = document.createElement("a");
    a.textContent = label;
    if (EXTRAS[key]) a.className = "sp";
    const url = hrefOf(key);
    if (url) setLinkTarget(a, url);
    else a.href = "#";
    bindTarget(a, key, { fromList: true });
    list.appendChild(a);
    items[key].word = a;
  };
  for (const key in EXTRAS) addWord(key, EXTRAS[key].title);
  for (const chapter of CHAPTERS) {
    const h = document.createElement("div");
    h.className = "olh";
    h.textContent = chapter.name;
    list.appendChild(h);
    for (const key of chapter.projects) addWord(key, PROJECTS[key].list || PROJECTS[key].title);
  }

  // computer: open on a wide screen, or as the visitor left it; phone: a closed sheet
  let saved = null;
  try {
    saved = localStorage.getItem("labSide");
  } catch (e) {}
  setListOpen(!phoneWidth.matches && (saved ? saved === "1" : viewW() >= 1100));
  $("stog").addEventListener("click", (e) => {
    e.stopPropagation();
    const open = !$("side").classList.contains("open");
    setListOpen(open);
    if (!phoneWidth.matches)
      try {
        localStorage.setItem("labSide", open ? "1" : "0");
      } catch (e) {}
  });
  document.addEventListener("click", (e) => {
    if (phoneWidth.matches && $("side").classList.contains("open") && !$("side").contains(e.target)) setListOpen(false);
  });
  phoneWidth.addEventListener("change", () => setListOpen(!phoneWidth.matches && viewW() >= 1100));
}

// ---------------------------------------------------------------- blurred surround

// The edges of the render, stretched and blurred, fill the screen around the scene
const ambientImage = new Image();
ambientImage.src = "base_1200.webp";
ambientImage.addEventListener("load", drawAmbient);

function drawAmbient() {
  const im = ambientImage;
  if (!im.complete || !im.naturalWidth) return;
  const c = $("amb");
  const k = 0.25;
  const W = (c.width = Math.ceil(viewW() * k));
  const H = (c.height = Math.ceil(viewH() * k));
  const g = c.getContext("2d");
  const r = stage.getBoundingClientRect();
  const [sx, sy, sw, sh] = [r.left * k, r.top * k, r.width * k, r.height * k];
  const iw = im.naturalWidth, ih = im.naturalHeight, e = Math.round(iw * 0.05);
  const sides = sx > 0.5;
  g.filter = "blur(22px)";
  if (sides) {
    g.drawImage(im, 0, 0, e, ih, -30, sy - 10, sx + 80, sh + 20);
    g.drawImage(im, iw - e, 0, e, ih, sx + sw - 50, sy - 10, W - sx - sw + 80, sh + 20);
  }
  if (sy > 0.5) {
    g.drawImage(im, 0, 0, iw, e, sx - 10, -30, sw + 20, sy + 60);
    g.drawImage(im, 0, ih - e, iw, e, sx - 10, sy + sh - 30, sw + 20, H - sy - sh + 60);
  }
  g.filter = "none";
  const grad = sides ? g.createLinearGradient(0, 0, W, 0) : g.createLinearGradient(0, 0, 0, H);
  const edge = sides ? sx / W : sy / H;
  grad.addColorStop(0, "rgba(12,8,14,.85)");
  grad.addColorStop(Math.max(0, edge), "rgba(12,8,14,0)");
  grad.addColorStop(Math.min(1, 1 - edge), "rgba(12,8,14,0)");
  grad.addColorStop(1, "rgba(12,8,14,.85)");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- the rendered scene

// One WebGL pass draws the render and its ivy as two layers, from Unreal's passes:
//   base.webp (the render), noivy.webp (the same render with the ivy hidden), ivy.png (its coverage),
//   depth.png (red: depth of the render, green: depth without the ivy).
// On a computer every pixel shifts with the cursor according to its depth, and the layers above the
// canvas follow the depth of their object. Over the ivy area (inside wind_mask.webp) the scene shows
// wind.webm, the ivy in the wind rendered by Unreal, which plays while the cursor is over the ivy.
const scene = (() => {
  const FOCUS = 0.8; // depth that stays still (the workbench)
  const SHIFT = [70, 42]; // scene px per unit of depth, horizontal and vertical
  const state = { refresh() {} };
  const canvas = $("scene");
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return state;
  const parallax = !isTouch && !reducedMotion;

  const program = quadProgram(gl, `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D photo, bare, ivy, depth, windMask, windClip;
    uniform vec3 stirs[16];         // where the cursor stirred the ivy: x, y (uv), strength
    uniform vec2 offset;           // depth shift in uv per unit of depth
    const float F = ${FOCUS.toFixed(2)};
    const vec4 REGION = vec4(690. / 2400., 110. / 1600., 1070. / 2400., 1010. / 1600.); // area of the wind video
    const vec2 PX = vec2(3. / 2400., 3. / 1600.);

    // Marches from near to far: the first surface met along the shift is the one seen.
    // A large jump (m - d) is a gap uncovered behind an object: gap is set and the pixel beside it returned.
    vec2 march(vec2 u, vec4 channel, out bool gap) {
      gap = false;
      vec2 s = u;
      float pd = 1., pm = dot(texture2D(depth, u - offset * (1. - F)), channel);
      for (int i = 1; i <= 64; i++) {
        float d = 1. - float(i) / 64.;
        vec2 q = u - offset * (d - F);
        float m = dot(texture2D(depth, q), channel);
        if (m >= d) {
          if (m - d > .035) { gap = true; return s - normalize(offset) * PX * 1.7; }
          return u - offset * (mix(pd, d, clamp((pm - pd) / ((pm - pd) - (m - d)), 0., 1.)) - F);
        }
        pd = d; pm = m; s = q;
      }
      return s;
    }

    void main() {
      vec2 front = vUv, back = vUv;
      bool gapFront = false, gapBack = false;
      if (dot(offset, offset) > 0.) {
        front = march(vUv, vec4(1., 0., 0., 0.), gapFront);
        back = march(vUv, vec4(0., 1., 0., 0.), gapBack);
      }
      vec3 color = texture2D(photo, front).rgb;
      float ivyHere = texture2D(ivy, front).r;
      if (gapFront && !gapBack) { color = texture2D(bare, back).rgb; ivyHere = 0.; } // seen behind the ivy

      // Wind near the cursor only. The still render stays everywhere else; around the points where the
      // cursor stirred the ivy, it gives way to the wind video, drawn as a layer of its own: its leaves move,
      // so they cannot follow the depth map of the still render. Under it, the scene without the ivy; the
      // layer itself shifts with the smooth depth of the ivy (wind_mask.webp green). The video holds the
      // ivy's colour in its top half and its coverage in its bottom half.
      float w = 0.;
      for (int i = 0; i < 16; i++) {
        vec2 d = (vUv - stirs[i].xy) * vec2(1.5, 1.);
        w = max(w, stirs[i].z * smoothstep(.0105, .0025, dot(d, d)));
      }
      vec2 pv = (vUv - REGION.xy) / REGION.zw;
      if (w > 0. && pv == clamp(pv, 0., 1.)) {
        vec3 windy = color;
        vec2 pb = (back - REGION.xy) / REGION.zw;
        if (pb == clamp(pb, 0., 1.)) windy = mix(windy, texture2D(bare, back).rgb, texture2D(windMask, pb).r);
        vec2 q = vUv;
        if (dot(offset, offset) > 0.)
          for (int i = 0; i < 3; i++) q = vUv - offset * (texture2D(windMask, clamp((q - REGION.xy) / REGION.zw, 0., 1.)).g - F);
        vec2 p = (q - REGION.xy) / REGION.zw;
        if (p == clamp(p, 0., 1.)) {
          vec2 top = vec2(p.x, clamp(p.y, .001, .999) * .5);
          float a = texture2D(windClip, top + vec2(0., .5)).r * texture2D(windMask, p).r;
          windy = mix(windy, texture2D(windClip, top).rgb, a);
        }
        color = mix(color, windy, w);
      }
      gl_FragColor = vec4(color, 1.);
    }`);
  const uniform = (name) => gl.getUniformLocation(program, name);
  ["photo", "bare", "ivy", "depth", "windMask", "windClip"].forEach((name, i) => gl.uniform1i(uniform(name), i));

  // textures: the photo already shown (2400 or 1200 px, as the browser picked it), then the layers
  let loaded = 0, leafPixels = null;
  const depthOf = {}; // object key -> median depth inside its zone
  const ready = () => (++loaded, request());
  const photo = $("base");
  const usePhoto = () => loadTexture(gl, 0, photo.currentSrc || photo.src, { onload: ready });
  if (photo.complete && photo.naturalWidth) usePhoto();
  else photo.addEventListener("load", usePhoto, { once: true });
  loadTexture(gl, 1, "noivy.webp", { onload: ready });
  loadTexture(gl, 2, "ivy.png", { onload: ready });
  loadTexture(gl, 3, "depth.png", { onload: (img) => (measureObjects(img), ready()) });
  loadTexture(gl, 4, "wind_mask.webp", { onload: ready });
  {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 240;
      c.height = 160;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, 240, 160);
      leafPixels = g.getImageData(0, 0, 240, 160).data;
    };
    img.src = "ivy.png";
  }

  // the wind video (Unreal render of the SimpleGrassWind, 12 s of the ivy area played forward then backward), on texture unit 5
  const video = document.createElement("video");
  Object.assign(video, { muted: true, loop: true, playsInline: true, preload: "auto" });
  video.setAttribute("playsinline", "");
  video.innerHTML = '<source src="wind.webm?v=3" type="video/webm"><source src="wind.mp4?v=3" type="video/mp4">';
  const clipTexture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, clipTexture);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  let clipReady = false;
  const uploadClip = () => {
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, clipTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
  };
  // the still scene waits for the first frame of the video (at most 3 s), so the ivy never jumps
  const clipLoaded = () => {
    if (clipReady) return;
    clipReady = true;
    video.pause();
    uploadClip();
    if (!waited) ready();
    else request();
  };
  video.addEventListener("loadeddata", clipLoaded, { once: true });
  // phones often wait for play() before loading a video: start it muted, then stop it at its first frame
  const wake = () => video.play().then(() => clipReady || video.pause(), () => {});
  wake();
  let waited = false;
  setTimeout(() => clipReady || ((waited = true), loaded++, request()), 3000);

  function measureObjects(img) {
    const W = 600, H = 400, c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const depth = g.getImageData(0, 0, W, H).data;
    for (const [key, zone] of Object.entries(ZONES)) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.setTransform(W / SCENE_W, 0, 0, H / SCENE_H, 0, 0);
      g.fill(new Path2D(zone.d));
      const inside = g.getImageData(0, 0, W, H).data, values = [];
      for (let i = 3; i < inside.length; i += 4) if (inside[i] > 128) values.push(depth[i - 3]); // red channel
      values.sort((a, b) => a - b);
      depthOf[key] = values.length ? values[values.length >> 1] / 255 : FOCUS;
    }
  }

  // view direction (-1..1 per axis, eased towards the cursor)
  const target = [0, 0], view = [0, 0];
  // Points where the cursor stirred the ivy: x, y (uv), last time, first time. Each keeps the wind blowing around it for
  // STIR_HOLD seconds, then lets it settle over STIR_FADE seconds. No wind while an object is hovered:
  // its hover animation was rendered with the ivy still.
  const STIR_HOLD = 0.8, STIR_FADE = 0.8;
  const stirPoints = [], stirs = new Float32Array(48);
  let calm = 1, raf = 0;
  const request = () => raf || (raf = requestAnimationFrame(frame));

  function frame() {
    raf = 0;
    if (bookIsOpen() || loaded < 6) return;
    view[0] += (target[0] - view[0]) * 0.08;
    view[1] += (target[1] - view[1]) * 0.08;
    const settled = Math.abs(target[0] - view[0]) < 0.002 && Math.abs(target[1] - view[1]) < 0.002;
    if (settled) view.splice(0, 2, ...target);
    const now = performance.now() / 1000;
    calm = clamp(calm + (current ? -0.08 : 0.08), 0, 1);
    while (stirPoints.length && now - stirPoints[0][2] > STIR_HOLD + STIR_FADE) stirPoints.shift();
    stirs.fill(0);
    stirPoints.forEach(([u, v, t0, born], i) =>
      stirs.set([u, v, calm * clamp((now - born) / 0.3, 0, 1) * clamp(1 - (now - t0 - STIR_HOLD) / STIR_FADE, 0, 1)], i * 3));
    const blowing = clipReady && stirPoints.length > 0 && calm > 0;
    if (blowing) {
      if (video.paused) video.play().catch(() => {});
      uploadClip();
    } else if (clipReady && !video.paused) video.pause();
    draw();
    if (!settled || stirPoints.length) request();
  }

  function draw() {
    fitCanvas(canvas, isTouch ? 1.5 : 2, SCENE_W);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const sx = -view[0] * SHIFT[0], sy = -view[1] * SHIFT[1], f = sceneScale();
    gl.uniform2f(uniform("offset"), sx / SCENE_W, sy / SCENE_H);
    gl.uniform3fv(uniform("stirs"), clipReady ? stirs : stirs.fill(0));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!parallax) return;
    for (const [key, item] of Object.entries(items)) {
      const dz = (depthOf[key] ?? FOCUS) - FOCUS, x = sx * dz, y = sy * dz;
      const tr = `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
      item.outline.setAttribute("transform", tr);
      item.zone.setAttribute("transform", tr);
      if (item.anim) item.anim.el.style.translate = `${(x * f).toFixed(2)}px ${(y * f).toFixed(2)}px`;
    }
    const dz = (depthOf.vfx ?? FOCUS) - FOCUS;
    $("aura").style.translate = `${(sx * dz * f).toFixed(2)}px ${(sy * dz * f).toFixed(2)}px`;
  }

  const nearLeaf = (u, v) => {
    if (!leafPixels) return false;
    const R = isTouch ? 12 : 6; // a finger is less precise than a cursor
    for (let dy = -R; dy <= R; dy += 3)
      for (let dx = -R; dx <= R; dx += 3) {
        const x = Math.round(u * 240) + dx, y = Math.round(v * 160) + dy;
        if (x >= 0 && y >= 0 && x < 240 && y < 160 && leafPixels[(y * 240 + x) * 4] > 100) return true;
      }
    return false;
  };

  const stir = (e) => {
    const r = canvas.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
    if (current || !nearLeaf(u, v)) return;
    const now = performance.now() / 1000, last = stirPoints[stirPoints.length - 1];
    if (last && Math.hypot((u - last[0]) * 1.5, v - last[1]) < 0.03) last[2] = now; // still near the last point
    else {
      stirPoints.push([u, v, now, now]);
      if (stirPoints.length > 16) stirPoints.shift();
    }
    if (video.paused) video.play().catch(() => {}); // inside the touch itself, which phones require
    request();
  };

  stage.addEventListener("pointermove", stir);
  stage.addEventListener("pointerdown", stir);
  if (parallax) {
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      target[0] = clamp((e.clientX / viewW()) * 2 - 1, -1, 1);
      target[1] = clamp((e.clientY / viewH()) * 2 - 1, -1, 1);
      request();
    });
    document.documentElement.addEventListener("mouseleave", () => {
      target[0] = target[1] = 0;
      request();
    });
  }
  new ResizeObserver(request).observe(canvas);
  state.refresh = request;
  return state;
})();

// ---------------------------------------------------------------- VFX book aura

// Violet motes rise from the top of the VFX book's pages, so its poof is not missed
(() => {
  const c = $("aura"), g = c.getContext("2d");
  const X0 = 820, Y0 = 20, WIDTH = 260; // canvas area in scene px
  const COLORS = [[205, 140, 255], [235, 185, 255], [175, 130, 255]].map(tintedSprite);
  let scale = 1, last = 0;
  new ResizeObserver(() => {
    fitCanvas(c, 2);
    scale = c.width / WIDTH;
  }).observe(c);
  const mote = (anyAge) => {
    const life = 220 + Math.random() * 200;
    return {
      x: 931 + Math.random() * 30, y: 249 + Math.random() * 8, age: anyAge ? Math.random() * life : 0, life,
      vy: 0.15 + Math.random() * 0.2, phase: Math.random() * 6.28, sway: 0.012 + Math.random() * 0.02,
      amp: 4 + Math.random() * 9, r: 2.6 + Math.random() ** 2 * 3.4, twinkle: 1.5 + Math.random() * 3,
      sprite: COLORS[Math.floor(Math.random() * 3)],
    };
  };
  const motes = Array.from({ length: 22 }, () => mote(true));
  function loop(t) {
    requestAnimationFrame(loop);
    if (bookIsOpen() || document.hidden || !c.width) return;
    const dt = Math.min(50, t - (last || t)) / 16.7;
    last = t;
    c.classList.toggle("off", current === "vfx");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(scale, 0, 0, scale, -X0 * scale, -Y0 * scale);
    g.globalCompositeOperation = "lighter";
    motes.forEach((m, i) => {
      m.age += dt;
      if (m.age > m.life) return (motes[i] = mote(false));
      const k = m.age / m.life;
      const x = m.x + Math.sin(m.age * m.sway + m.phase) * m.amp, y = m.y - m.age * m.vy;
      g.globalAlpha = Math.min(1, Math.sin(Math.PI * k) * 1.6) * 0.9 * (0.55 + 0.45 * Math.sin(t * 0.001 * m.twinkle + m.phase));
      g.drawImage(m.sprite, x - m.r * 2, y - m.r * 2, m.r * 4, m.r * 4);
    });
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
  requestAnimationFrame(loop);
})();

// ---------------------------------------------------------------- floating dust

// Slow drift; the cursor leaves small swirls behind it
(() => {
  const c = $("dust"), g = c.getContext("2d");
  const GOLD = [255, 214, 150], SILVER = [222, 228, 240];
  let W = 0, H = 0, ratio = 1, size = 1, last = 0, mx = -1e4, my = -1e4;
  let motes = [], swirls = [];
  const mote = (anywhere) => ({
    x: Math.random() * W, y: anywhere ? Math.random() * H : H + 5, vx: 0, vy: 0,
    r: 1.2 + Math.random() ** 2 * 3.6, a: 0.2 + Math.random() * 0.5, phase: Math.random() * 6.28,
    speed: 0.4 + Math.random() * 0.8, twinkle: Math.random() < 0.25 ? 3 + Math.random() * 3 : 1,
    hueSpeed: 0.15 + Math.random() * 0.35, huePhase: Math.random() * 6.28,
  });
  new ResizeObserver(() => {
    const r = c.getBoundingClientRect();
    ratio = Math.min(2, devicePixelRatio || 1);
    W = r.width;
    H = r.height;
    size = clamp(W / 1500, 0.45, 1);
    c.width = W * ratio;
    c.height = H * ratio;
    const n = Math.round(Math.min(110, (W * H) / 11000));
    while (motes.length < n) motes.push(mote(true));
    motes.length = n;
  }).observe(c);

  stage.addEventListener("pointermove", (e) => {
    const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const dx = x - mx, dy = y - my, sp = Math.hypot(dx, dy);
    if (mx > -1e3 && sp > 3 && sp < 200) {
      swirls.push({ x, y, dx: dx / sp, dy: dy / sp, s: Math.min(1, sp / 30) * (swirls.length % 2 ? 1 : -1), t: 0 });
      if (swirls.length > 16) swirls.shift();
    }
    mx = x;
    my = y;
  });
  stage.addEventListener("pointerleave", () => (mx = my = -1e4));

  function loop(t) {
    requestAnimationFrame(loop);
    const dt = Math.min(50, t - (last || t)) / 16.7;
    last = t;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, W, H);
    swirls.forEach((s) => (s.t += dt));
    swirls = swirls.filter((s) => s.t < 120);
    const tt = t * 0.00012;
    g.globalCompositeOperation = "lighter";
    for (const p of motes) {
      let fx = Math.sin(p.y * 0.006 + tt * 3 + p.phase) * 0.01 + Math.cos(p.x * 0.004 - tt * 2) * 0.006;
      let fy = -0.005 * p.speed + Math.cos(p.x * 0.005 + tt * 2.6 + p.phase) * 0.008;
      for (const s of swirls) {
        const dx = p.x - s.x, dy = p.y - s.y, d2 = dx * dx + dy * dy;
        if (d2 > 32400) continue; // beyond 2 x 90 px
        const fall = Math.exp(-d2 / 8100) * (1 - s.t / 120), d = Math.sqrt(d2) + 20;
        fx += ((-dy / d) * s.s * 0.035 + s.dx * 0.012) * fall;
        fy += ((dx / d) * s.s * 0.035 + s.dy * 0.012) * fall;
      }
      p.vx = (p.vx + fx * dt) * 0.95 ** dt;
      p.vy = (p.vy + fy * dt) * 0.95 ** dt;
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 0.9) {
        p.vx *= 0.9 / sp;
        p.vy *= 0.9 / sp;
      }
      p.x += p.vx * dt + Math.sin(tt * 9 + p.phase) * 0.04;
      p.y += p.vy * dt;
      if (p.y < -8 || p.x < -8 || p.x > W + 8) {
        Object.assign(p, mote(false));
        if (Math.random() < 0.5) {
          p.y = Math.random() * H;
          p.x = Math.random() < 0.5 ? -6 : W + 6;
        }
      }
      if (p.y > H + 8) p.y = -6;
      const glow = p.twinkle > 1
        ? Math.max(0, Math.sin(t * 0.0016 * p.twinkle + p.phase)) ** 3
        : 0.65 + 0.35 * Math.sin(t * 0.002 * p.speed + p.phase);
      const k = 0.5 + 0.5 * Math.sin(t * 0.001 * p.hueSpeed + p.huePhase);
      g.globalAlpha = Math.min(1, p.a * glow);
      const s = p.r * 2 * size;
      g.drawImage(tintedSprite(GOLD.map((v, i) => Math.round(v + (SILVER[i] - v) * k))), p.x - s, p.y - s, s * 2, s * 2);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
  requestAnimationFrame(loop);
})();

// ---------------------------------------------------------------- grimoire

// An index spread, then one spread per chapter. Each page is drawn in a canvas, then laid in WebGL
// on a mesh that follows the curved paper of book.webp (2100 x 1400).
const book = (() => {
  const PAGE_W = 780, PAGE_H = 1190;
  const INK = "#3a1f2c", TEAL = "#2f6f76";
  const SERIF = '"IM Fell English",Georgia,serif';
  const BODY = '"Cormorant Garamond",Georgia,serif';
  const DIGITS = '"Libre Baskerville",Georgia,serif'; // lining figures (IM Fell's old-style ones sit low)

  const pages = [{ index: [0, 1, 2] }, { index: [3, 4, 5] }];
  const chapterSpread = {};
  for (const ch of CHAPTERS) {
    chapterSpread[ch.id] = Math.floor(pages.length / 2);
    for (let i = 0; i < ch.projects.length; i += 2) pages.push({ chapter: ch, projects: ch.projects.slice(i, i + 2), first: i === 0 });
  }
  if (pages.length % 2) pages.push({});
  const spreads = pages.length / 2;
  const spreadOf = (key) => Math.floor(pages.findIndex((p) => p.projects && p.projects.includes(key)) / 2);

  let spread = 0, dirty = true, hover = null;

  // media: images and preview videos, created on first use
  const images = {}, videos = {};
  const image = (src) => images[src] || (images[src] = Object.assign(new Image(), { src, onload: () => (dirty = true) }));
  function video(key) {
    if (!videos[key]) {
      const v = document.createElement("video");
      Object.assign(v, { src: `prev/v_${key}.mp4`, muted: true, loop: true, playsInline: true, preload: "auto" });
      videos[key] = v;
    }
    return videos[key];
  }

  // paper geometry measured on book.webp: top and bottom edges of the pages
  const TOP = [[480, 436], [520, 422], [560, 420], [600, 418], [640, 411], [680, 408], [720, 408], [760, 409], [800, 411], [840, 416], [880, 422], [920, 430], [960, 441], [1000, 452], [1040, 466], [1060, 475], [1080, 473], [1100, 465], [1140, 452], [1180, 441], [1220, 432], [1260, 424], [1300, 418], [1340, 414], [1380, 411], [1420, 411], [1460, 411], [1500, 414], [1540, 418], [1580, 421], [1620, 423]];
  const BOTTOM = [[400, 1273], [440, 1272], [480, 1269], [520, 1268], [560, 1269], [600, 1270], [640, 1269], [680, 1271], [720, 1272], [760, 1274], [800, 1275], [840, 1278], [880, 1281], [920, 1284], [960, 1289], [1000, 1295], [1040, 1298], [1062, 1299], [1080, 1298], [1120, 1292], [1160, 1291], [1200, 1288], [1240, 1285], [1280, 1283], [1320, 1280], [1360, 1278], [1400, 1277], [1440, 1277], [1480, 1277], [1520, 1277], [1560, 1278], [1600, 1279], [1640, 1280], [1680, 1281], [1740, 1281]];
  const EDGE = { L: [[500, 420], [366, 1275]], R: [[1633, 423], [1756, 1282]] }; // outer edges, shaded rim included
  const PAGE = { L: { top: [505, 1058], bottom: [384, 1060] }, R: { top: [1628, 1076], bottom: [1740, 1064] } }; // outer and spine x

  function curve(points, x) {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
    return points[points.length - 1][1];
  }
  const topAt = (side, u) => { const [a, b] = PAGE[side].top, x = a + (b - a) * u; return [x, curve(TOP, x)]; };
  const bottomAt = (side, u) => { const [a, b] = PAGE[side].bottom, x = a + (b - a) * u; return [x, curve(BOTTOM, x)]; };
  const perspective = (v) => (1.17 * v) / (1 + 0.17 * v); // rows tighten towards the far edge
  function pagePoint(side, u, v) {
    const t = topAt(side, u), b = bottomAt(side, u), w = perspective(v);
    return [t[0] + (b[0] - t[0]) * w, t[1] + (b[1] - t[1]) * w];
  }

  // ---- page drawing
  const pageCanvas = { L: document.createElement("canvas"), R: document.createElement("canvas") };
  for (const c of Object.values(pageCanvas)) {
    c.width = PAGE_W;
    c.height = PAGE_H;
  }
  const hits = { L: [], R: [] };

  function wrapText(g, text, maxW) {
    const lines = [];
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? line + " " + word : word;
      if (g.measureText(next).width > maxW && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawCover(g, src, X, Y, W, H, lit) {
    const sw = src && (src.videoWidth || src.naturalWidth), sh = src && (src.videoHeight || src.naturalHeight);
    if (!sw) return;
    const s = Math.max(W / sw, H / sh);
    g.save();
    g.beginPath();
    g.rect(X, Y, W, H);
    g.clip();
    if (lit) g.filter = "brightness(1.12) saturate(1.1)";
    g.drawImage(src, X + (W - sw * s) / 2, Y + (H - sh * s) / 2, sw * s, sh * s);
    g.restore();
  }

  function text(g, str, X, Y, style, size, family) {
    let x = X;
    for (const part of String(str).split(/(\d+)/)) {
      if (!part) continue;
      g.font = /^\d+$/.test(part) ? `${size * 0.84}px ${DIGITS}` : `${style}${size}px ${family}`;
      g.fillText(part, x, Y);
      x += g.measureText(part).width;
    }
  }

  function heading(g, str, X, Y, size) {
    const logo = image("logo_ink.png");
    let w = size;
    if (logo.naturalWidth) {
      const h = size * 0.95;
      w = (h * logo.naturalWidth) / logo.naturalHeight;
      g.globalAlpha = 0.85;
      g.drawImage(logo, X, Y - h * 0.82, w, h);
      g.globalAlpha = 1;
    }
    g.fillStyle = INK;
    text(g, str, X + w + size * 0.55, Y, "", size, SERIF);
  }

  const isLit = (side, id) => hover && hover.side === side && hover.id === id;

  function drawPage(side) {
    const g = pageCanvas[side].getContext("2d");
    const page = pages[2 * spread + (side === "R" ? 1 : 0)];
    const H = (hits[side] = []);
    g.clearRect(0, 0, PAGE_W, PAGE_H);
    if (!page) return;
    const L = side === "L" ? 34 : 52, CW = PAGE_W - 86; // margins: 34 outside, 52 at the spine
    let y = 56;
    g.textBaseline = "alphabetic";
    if (page.index) {
      if (side === "L") heading(g, "Index", L + 4, y + 44, 54);
      y += 70;
      const gap = 10;
      const rows = Math.max(...pages.slice(0, 2).map((p) => p.index.reduce((n, i) => n + Math.ceil(CHAPTERS[i].projects.length / 3), 0)));
      const s = Math.min((CW - 2 * gap) / 3, (PAGE_H - 254) / rows - gap);
      const x0 = L + (CW - (3 * s + 2 * gap)) / 2;
      for (const i of page.index) {
        const ch = CHAPTERS[i];
        g.fillStyle = "#8a4b26";
        text(g, ch.name, x0, y + 26, "italic ", 31, SERIF);
        y += 36;
        ch.projects.forEach((key, j) => {
          const X = x0 + (j % 3) * (s + gap), Y = y + Math.floor(j / 3) * (s + gap);
          drawCover(g, image(`thumbs/${key}.webp`), X, Y, s, s, isLit(side, "g" + key));
          H.push({ x: X, y: Y, w: s, h: s, go: spreadOf(key), id: "g" + key });
        });
        y += Math.ceil(ch.projects.length / 3) * (s + gap) + 4;
      }
    } else if (page.projects) {
      if (page.first) {
        heading(g, page.chapter.name, L + 4, y + 44, 50);
        y += 80;
      } else y += 10;
      const W = Math.min(CW, (((PAGE_H - 231) / 2 - 150) * 16) / 9), X = L + (CW - W) / 2, Hh = (W * 9) / 16;
      for (const key of page.projects) {
        const p = PROJECTS[key], lit = isLit(side, "e" + key);
        const v = p.video && video(key);
        drawCover(g, v && v.readyState >= 2 ? v : image(`prev/${key}.webp`), X, y, W, Hh, lit);
        g.fillStyle = lit ? TEAL : INK;
        text(g, p.bookTitle || p.title, X, y + Hh + 42, "", 36, SERIF);
        g.font = `500 27px ${BODY}`;
        g.fillStyle = "#3b2516";
        const lines = wrapText(g, p.summary, W).slice(0, 3);
        lines.forEach((l, i) => g.fillText(l, X, y + Hh + 76 + i * 29));
        const h = Hh + 76 + lines.length * 29;
        H.push({ x: X, y, w: W, h, url: hrefOf(key), id: "e" + key });
        y += h + 30;
      }
    }
    // page-turn arrow
    if (side === "L" ? spread > 0 : spread < spreads - 1) {
      const cx = side === "L" ? 44 : PAGE_W - 44, cy = PAGE_H - 78, d = side === "L" ? 1 : -1;
      g.strokeStyle = isLit(side, "nav") ? TEAL : "#7a3f22";
      g.lineWidth = 8;
      g.lineCap = g.lineJoin = "round";
      g.beginPath();
      g.moveTo(cx + 11 * d, cy - 26);
      g.lineTo(cx - 11 * d, cy);
      g.lineTo(cx + 11 * d, cy + 26);
      g.stroke();
      H.push({ x: cx - 40, y: cy - 48, w: 80, h: 96, go: spread - d, id: "nav" });
    }
  }

  // ---- WebGL: each page canvas mapped onto its curved mesh
  const canvas = $("gl");
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, alpha: true }) || canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true });
  const NU = 48, NV = 16, meshes = {};
  let program, anisotropy;
  if (gl) {
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, `
      attribute vec2 p, t;
      varying vec2 v;
      void main() { v = t; gl_Position = vec4(p.x / 1050. - 1., 1. - p.y / 700., 0., 1.); }`));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
      precision mediump float;
      varying vec2 v;
      uniform sampler2D page;
      void main() { gl_FragColor = texture2D(page, v, -.9); }`));
    gl.linkProgram(program);
    gl.useProgram(program);
    anisotropy = gl.getExtension("EXT_texture_filter_anisotropic");
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const buffer = (data, type) => {
      const b = gl.createBuffer();
      gl.bindBuffer(type, b);
      gl.bufferData(type, data, gl.STATIC_DRAW);
      return b;
    };
    for (const side of ["L", "R"]) {
      const pos = [], uv = [], idx = [];
      for (let j = 0; j <= NV; j++)
        for (let i = 0; i <= NU; i++) {
          pos.push(...pagePoint(side, i / NU, j / NV));
          uv.push(side === "L" ? i / NU : 1 - i / NU, j / NV);
        }
      for (let j = 0; j < NV; j++)
        for (let i = 0; i < NU; i++) {
          const a = j * (NU + 1) + i;
          idx.push(a, a + 1, a + NU + 1, a + 1, a + NU + 2, a + NU + 1);
        }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      meshes[side] = {
        pos: buffer(new Float32Array(pos), gl.ARRAY_BUFFER),
        uv: buffer(new Float32Array(uv), gl.ARRAY_BUFFER),
        idx: buffer(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER),
        count: idx.length,
        tex,
      };
    }
  }

  function drawGL() {
    if (!gl) return;
    fitCanvas(canvas, 2);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const ap = gl.getAttribLocation(program, "p"), at = gl.getAttribLocation(program, "t");
    for (const side of ["L", "R"]) {
      const m = meshes[side];
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pageCanvas[side]);
      if (typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (anisotropy)
          gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pos);
      gl.enableVertexAttribArray(ap);
      gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.uv);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }
  }

  // redraws while open (previews play), pauses everything when closed
  let raf = 0;
  function loop() {
    raf = 0;
    const open = bookIsOpen();
    const playing = new Set();
    for (const p of [pages[2 * spread], pages[2 * spread + 1]])
      if (p && p.projects) p.projects.filter((k) => PROJECTS[k].video).forEach((k) => playing.add(k));
    for (const [key, v] of Object.entries(videos)) {
      if (open && playing.has(key)) v.paused && v.play().catch(() => {});
      else if (!v.paused) v.pause();
    }
    if (!open) return;
    if (playing.size || dirty) {
      drawPage("L");
      drawPage("R");
      drawGL();
      dirty = false;
    }
    raf = requestAnimationFrame(loop);
  }

  // point of the page under the cursor, by inverting the mesh
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    const bx = ((e.clientX - r.left) / r.width) * 2100, by = ((e.clientY - r.top) / r.height) * 1400;
    for (const side of ["L", "R"]) {
      let lo = 0, hi = 1, u = 0.5;
      for (let i = 0; i < 30; i++) {
        u = (lo + hi) / 2;
        const t = topAt(side, u), b = bottomAt(side, u), w = (by - t[1]) / (b[1] - t[1]);
        if (t[0] + (b[0] - t[0]) * w < bx === (side === "L")) lo = u;
        else hi = u;
      }
      const t = topAt(side, u), b = bottomAt(side, u), w = (by - t[1]) / (b[1] - t[1]);
      if (u <= 0.001 || u >= 0.999 || w < 0 || w > 1) continue;
      let a = 0, c = 1, v = 0;
      for (let i = 0; i < 30; i++) {
        v = (a + c) / 2;
        if (perspective(v) < w) a = v;
        else c = v;
      }
      const px = (side === "L" ? u : 1 - u) * PAGE_W, py = v * PAGE_H;
      const h = hits[side].find((h) => px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h);
      if (h) return { side, h };
    }
    return null;
  }

  const bk = document.querySelector(".bk");
  bk.addEventListener("pointermove", (e) => {
    const q = e.target.closest(".tab") ? null : pick(e);
    const next = q ? { side: q.side, id: q.h.id } : null;
    bk.style.cursor = q ? "pointer" : "";
    if (JSON.stringify(next) !== JSON.stringify(hover)) {
      hover = next;
      dirty = true;
    }
  });
  bk.addEventListener("pointerleave", () => {
    if (hover) (hover = null), (dirty = true);
  });
  bk.addEventListener("click", (e) => {
    if (e.target.closest(".tab")) return;
    const q = pick(e);
    if (!q) return;
    e.stopPropagation();
    if (q.h.go !== undefined) goTo(q.h.go);
    else if (q.h.url) openUrl(q.h.url);
  });

  // ---- bookmark tabs: reached chapters on the left edge, coming ones on the right
  const TABS = [{ name: "Index", color: "#6b2f3a", spread: 0 }, ...CHAPTERS.map((c) => ({ name: c.name, color: c.color, spread: chapterSpread[c.id] }))];
  for (const [i, t] of TABS.entries()) {
    const b = document.createElement("button");
    b.className = "tab";
    b.dataset.go = t.spread;
    b.dataset.i = i;
    b.style.backgroundColor = t.color;
    const span = document.createElement("span");
    for (const part of t.name.split(/(\d+)/)) {
      if (!part) continue;
      if (/^\d+$/.test(part)) {
        const digit = document.createElement("i");
        digit.className = "dg";
        digit.textContent = part;
        span.appendChild(digit);
      } else span.append(part);
    }
    b.appendChild(span);
    $("tabs").appendChild(b);
  }

  // clip the paper overlay to the pages, so the tabs tuck under it
  {
    const pts = [EDGE.L[0]];
    for (let x = 520; x <= 1620; x += 10) pts.push([x, curve(TOP, x) - 2]);
    pts.push(EDGE.R[0], EDGE.R[1]);
    for (let x = 1740; x >= 380; x -= 10) pts.push([x, curve(BOTTOM, x) + 30]);
    pts.push(EDGE.L[1]);
    $("paper").style.clipPath = `polygon(${pts.map(([x, y]) => `${(x / 21).toFixed(2)}% ${(y / 14).toFixed(2)}%`).join(",")})`;
  }

  function placeTabs() {
    const s = bk.clientWidth / 2100;
    for (const b of $("tabs").children) {
      const i = +b.dataset.i, target = +b.dataset.go, left = target <= spread;
      const [[x0, y0], [x1, y1]] = left ? EDGE.L : EDGE.R;
      const f = 0.02 + i * 0.139;
      const ex = x0 + (x1 - x0) * f, ey = y0 + (y1 - y0) * f;
      const angle = (Math.atan2(x1 - x0, y1 - y0) * -180) / Math.PI;
      const cur = target === spread;
      const w = 84 * s * (cur ? 1.12 : 1), tuck = 22 * s;
      b.classList.toggle("cur", cur);
      b.classList.toggle("l", left);
      Object.assign(b.style, {
        height: Math.hypot(x1 - x0, y1 - y0) * 0.136 * s + "px",
        top: ey * s + "px",
        width: w + "px",
        left: (left ? ex * s - w + tuck : ex * s - tuck) + "px",
        paddingLeft: left ? "0" : tuck + "px",
        paddingRight: left ? tuck + "px" : "0",
        transformOrigin: left ? "100% 0" : "0 0",
        transform: `rotate(${angle}deg)`,
      });
      let fs = 18.5 * s;
      b.style.fontSize = fs + "px";
      for (let n = 0; n < 30 && (b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1); n++)
        b.style.fontSize = (fs *= 0.92) + "px";
    }
  }

  function goTo(n) {
    if (n < 0 || n >= spreads || n === spread) return;
    canvas.classList.add("fade");
    setTimeout(() => {
      spread = n;
      hover = null;
      dirty = true;
      placeTabs();
      canvas.classList.remove("fade");
      showPage("L", true);
    }, 200);
  }

  // portrait phone: the book scrolls sideways, one page at a time
  function showPage(side, smooth) {
    const b = $("book");
    if (!b.classList.contains("port")) return;
    b.scrollTo({ left: $(side === "R" ? "snR" : "snL").offsetLeft - viewW() / 2, behavior: smooth ? "smooth" : "auto" });
  }

  function fit() {
    const B = $("book"), port = portraitPhone.matches;
    bk.style.width = bk.style.left = bk.style.top = "";
    B.classList.toggle("port", port);
    if (port) {
      // 900 of the 2100 px of the photo fill the screen: one page, its tabs and the spine
      const w = Math.min((viewW() * 2100) / 900, ((viewH() - 90) * 1.5) / 0.64), h = w / 1.5;
      Object.assign(bk.style, { width: w + "px", position: "relative", left: "0", top: (viewH() - 60) / 2 - 0.607 * h + "px" });
      $("snL").style.left = (860 / 2100) * w + "px";
      $("snR").style.left = (1430 / 2100) * w + "px";
      return;
    }
    B.scrollLeft = 0;
    if (viewW() < 1000 || viewH() < 700) {
      // the pages fill 68% x 66% of the photo
      const w = Math.min((viewW() * 0.98) / 0.68, ((viewH() - (viewW() > viewH() ? 44 : 70)) / 0.66) * 1.5);
      Object.assign(bk.style, { width: w + "px", position: "relative", left: (0.5 - 0.512) * w + "px", top: ((0.5 - 0.607) * w) / 1.5 + "px" });
    }
  }

  function open() {
    $("tip").classList.remove("show");
    spread = 0;
    hover = null;
    dirty = true;
    $("book").classList.add("on");
    fit();
    placeTabs();
    showPage("L");
    Promise.all([`40px ${SERIF}`, `italic 34px ${SERIF}`, `500 28px ${BODY}`, `30px ${DIGITS}`].map((f) => document.fonts.load(f)))
      .catch(() => {})
      .finally(() => (dirty = true));
    if (!raf) raf = requestAnimationFrame(loop);
  }

  const close = () => {
    $("book").classList.remove("on");
    scene.refresh();
  };

  $("book").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-go]");
    if (tab) return goTo(+tab.dataset.go);
    if (e.target.id === "book" || e.target.id === "bclose") close();
  });
  addEventListener("keydown", (e) => {
    if (!bookIsOpen()) return;
    if (e.key === "ArrowRight") goTo(spread + 1);
    if (e.key === "ArrowLeft") goTo(spread - 1);
    if (e.key === "Escape") close();
  });
  let lastWidth = 0;
  addEventListener("resize", () => {
    if (!bookIsOpen()) return;
    const keep = $("book").scrollLeft > viewW() / 2 ? "R" : "L", widthChanged = viewW() !== lastWidth;
    lastWidth = viewW();
    fit();
    placeTabs();
    showPage(widthChanged ? "L" : keep);
    dirty = true;
  });

  return { open };
})();

function openBook() {
  book.open();
}

// ---------------------------------------------------------------- start

{
  const wrap = document.querySelector(".wrap");
  let raf = 0;
  const refresh = () => {
    drawAmbient();
    if (current) showTip(current);
  };
  addEventListener("resize", refresh);
  wrap.addEventListener("scroll", () => raf || (raf = requestAnimationFrame(() => ((raf = 0), refresh()))), { passive: true });
  // portrait phone: the scene scrolls sideways, starting centred on the workbench
  const centre = () => {
    wrap.scrollLeft = portraitPhone.matches ? (1145 / SCENE_W) * stage.offsetWidth - viewW() / 2 : 0;
    drawAmbient();
  };
  portraitPhone.addEventListener("change", () => requestAnimationFrame(centre));
  requestAnimationFrame(centre);

  if (isTouch)
    document.addEventListener("click", () => {
      if (current) leave(current);
      armed = null;
    });

  fetch("hover/manifest.json")
    .then((r) => r.json())
    .then((m) => (manifest = m))
    .catch(() => {})
    .finally(buildScene);
}
