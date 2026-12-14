/**
 * The hero carousel's grain dissolve: the pictures at the two ends of the carousel are drawn as a
 * grain of their own pixels, coming apart towards the window's edge, rather than faded out.
 *
 * **One number per picture says how far it has gone** (its dissolve: 0 is the picture itself, 1 is
 * nothing at all), and everything is worked out from that number and the picture's own grain. The
 * carousel gives each picture a target — 0 for the front and the ones beside it that fit on the
 * window, `EDGE_DISSOLVE` for the first one past them on each side, 1 beyond — and each picture
 * travels to its target over time, on its own schedule (`plan`). So a picture slides to the edge
 * whole and comes apart once it is there, the one leaving at the far end flies off, and the one
 * arriving gathers itself as it slides in.
 *
 * **The grain.** A picture is cut into square cells, about a sixtieth of its height (`cellSize`),
 * and each cell is a WebGL point that draws its own piece of the picture, so a cell at rest is the
 * picture exactly and the hand-over from the `<img>` to the canvas cannot be seen. How far a cell
 * has gone is a field across the picture: the dissolve, pushed further on the side facing out
 * (`SPREAD`), so a picture at the edge is mostly there on its inner side and a scatter of dots on
 * its outer one. Each cell drops out once the field passes its own random threshold, and before it
 * does it shrinks, rounds into a dot, pales and drifts away from the picture — outwards, and up or
 * down from the picture's middle. All of it is in the vertex shader, worked out per frame from the
 * one number, so nothing is stored per cell and a picture costs one draw call.
 *
 * **What the page keeps.** The pictures stay as they were: links, laid out and moved by CSS. The
 * canvas lies over the track and draws only the pictures that are part-way gone, reading where each
 * one is from the page on every frame it draws, so it follows the slides' own transitions. While
 * the canvas draws a picture, the picture itself is hidden (`data-dissolved`, in `Hero.module.css`);
 * a picture at 1 is also out of the way of the pointer (`data-dissolved="gone"`). Nothing is drawn
 * while nothing moves: the canvas keeps its last frame, so a carousel at rest costs nothing.
 *
 * **Its pixels have to be the page's own.** A texture can only be made from a same-origin picture,
 * which every picture here is (`/media/` in development, `/cdn-cgi/image/` in production). A
 * picture that is not loaded yet waits: its clock does not start until its texture exists, so it is
 * never seen arriving from nothing it has not got.
 */

/** How far into its dissolve a picture at the end of the carousel rests. */
export const EDGE_DISSOLVE = 0.53;

/** A picture the carousel wants drawn: its slide, its target, and which way is out. */
export type ParticleEntry = {
  id: string;
  element: HTMLElement;
  target: number;
  /** -1 if the window's edge is to its left, 1 to its right. */
  side: number;
};

export type ParticleStage = {
  /** The pictures and their targets, after a step or a resize. */
  update(entries: ParticleEntry[], options: { instant: boolean; settled: boolean }): void;
  /** The canvas changed size. */
  resize(): void;
  destroy(): void;
};

/**
 * How long the slides take to arrive after a step, from `.slide`'s transition: the canvas follows
 * the pictures it draws for that long after every update, since they are moving under it.
 */
const SLIDE_TRANSITION_MS = 950;

/** After a picture has gathered itself, the canvas keeps drawing it while the `<img>` fades back in. */
const HANDOVER_MS = 200;

const easeIn = (t: number) => t * t;
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * When and how a picture travels from one dissolve to another. A picture arriving at the edge
 * waits until the slide has nearly stopped and then comes apart, slowly at first; one leaving
 * at the far end goes at once and gathers speed; one coming in from the edge gathers itself as it
 * slides; and a new one at the edge appears once the step has settled.
 */
function plan(from: number, to: number) {
  if (to > from) {
    return from <= 0.001
      ? { delay: 260, duration: 720, ease: easeInOut }
      : { delay: 0, duration: 520, ease: easeIn };
  }
  return from >= 0.999
    ? { delay: 300, duration: 760, ease: easeOut }
    : { delay: 0, duration: 560, ease: easeOut };
}

/** A cell is about a sixtieth of the picture's height, kept between 3 and 7 CSS pixels. */
const cellSize = (height: number) => Math.min(7, Math.max(3, height / 60));

const VERTEX = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 u_canvas;
uniform vec4 u_rect;
uniform int u_cols;
uniform float u_cell;
uniform float u_dissolve;
uniform float u_side;
uniform uint u_seed;

out vec2 v_centre;
out float v_alpha;
out float v_round;

// How much further gone the outer side is than the inner, and how long a cell takes to drop out.
const float SPREAD = 0.45;
const float FADE = 0.08;
// How far a cell drifts, in picture heights, once it is nearly gone.
const float DRIFT = 0.45;

float hash(uint x, uint y) {
  uint h = (x * 0x27d4eb2du) ^ (y * 0x165667b1u) ^ (u_seed * 0x9e3779b9u);
  h = (h ^ (h >> 15u)) * 0x85ebca6bu;
  h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
  h ^= h >> 16u;
  return float(h) * (1.0 / 4294967296.0);
}

void main() {
  uint id = uint(gl_VertexID);
  uint cols = uint(u_cols);
  uint col = id % cols;
  uint row = id / cols;
  vec2 centre = (vec2(float(col), float(row)) + 0.5) * u_cell;

  float across = clamp(centre.x / u_rect.z, 0.0, 1.0);
  float outward = u_side < 0.0 ? 1.0 - across : across;
  float field = u_dissolve * (1.0 + SPREAD) - SPREAD * (1.0 - outward);
  float gone = clamp(field, 0.0, 1.0);

  float threshold = gone * (1.0 + FADE) - FADE;
  float alive = smoothstep(threshold, threshold + FADE, hash(col, row));
  if (alive <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 1.0;
    return;
  }

  v_round = smoothstep(0.55, 0.95, gone);
  v_alpha = alive * (1.0 - 0.45 * smoothstep(0.5, 1.0, gone));

  float drift = max(field - 0.45, 0.0);
  drift *= drift;
  float height = u_rect.w;
  vec2 heading = vec2(
    u_side * (0.2 + 0.8 * hash(row + 7919u, col)),
    (centre.y / height - 0.5) * 1.6 + hash(col + 104729u, row + 31u) - 0.5
  );
  vec2 position = u_rect.xy + centre + heading * height * DRIFT * drift;

  v_centre = centre;
  gl_PointSize = u_cell * (1.0 - 0.62 * smoothstep(0.5, 1.0, gone));
  vec2 clip = position / u_canvas * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

const FRAGMENT = `#version 300 es
precision highp float;

uniform sampler2D u_image;
uniform vec4 u_crop;
uniform vec2 u_size;
uniform float u_radius;
uniform float u_cell;

in vec2 v_centre;
in float v_alpha;
in float v_round;

out vec4 colour;

void main() {
  vec2 at = gl_PointCoord - 0.5;
  // A square at rest, so neighbouring cells meet without a seam; a dot as it goes.
  float shape = mix(max(abs(at.x), abs(at.y)), length(at), v_round) * 2.0;
  float soft = max(fwidth(shape), 1e-4);
  float inside = mix(1.0, 1.0 - smoothstep(1.0 - soft, 1.0, shape), smoothstep(0.0, 0.25, v_round));

  // The cell's own piece of the picture, cut to the picture's rounded corners.
  vec2 local = v_centre + at * u_cell;
  vec2 q = abs(local - u_size * 0.5) - (u_size * 0.5 - u_radius);
  float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_radius;
  float a = v_alpha * inside * clamp(0.5 - edge, 0.0, 1.0);
  if (a <= 0.0) discard;
  colour = texture(u_image, local / u_size * u_crop.xy + u_crop.zw) * a;
}
`;

type Slide = {
  element: HTMLElement;
  side: number;
  seed: number;
  from: number;
  to: number;
  /** When the current travel was asked for, or when its texture arrived if it had to wait. */
  start: number;
  delay: number;
  duration: number;
  ease: (t: number) => number;
  /** When it last came to rest whole, for the hand-over back to the `<img>`; -1 while it is not. */
  wholeAt: number;
  marked: string | null;
  texture: WebGLTexture | null;
  source: string;
  ratio: number;
};

/** A fixed seed per picture, so each comes apart in its own pattern and the same one every time. */
function seedOf(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

function compile(gl: WebGL2RenderingContext) {
  const shader = (type: number, source: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vertex = shader(gl.VERTEX_SHADER, VERTEX);
  const fragment = shader(gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** The stage for this canvas, or null where WebGL 2 is not available and the CSS fade stays. */
export function createParticleStage(canvas: HTMLCanvasElement, onLost: () => void): ParticleStage | null {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const program = compile(gl);
  if (!program) return null;
  const vao = gl.createVertexArray();
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const u = {
    canvas: uniform('u_canvas'),
    rect: uniform('u_rect'),
    cols: uniform('u_cols'),
    cell: uniform('u_cell'),
    dissolve: uniform('u_dissolve'),
    side: uniform('u_side'),
    seed: uniform('u_seed'),
    image: uniform('u_image'),
    crop: uniform('u_crop'),
    size: uniform('u_size'),
    radius: uniform('u_radius'),
  };

  const slides = new Map<string, Slide>();
  let raf = 0;
  let followUntil = 0;
  let instant = false;
  let ratio = 1;
  const host = canvas.parentElement;

  const valueOf = (slide: Slide, now: number) => {
    if (instant) return slide.to;
    if (!slide.texture) return slide.from;
    const t = Math.min(1, Math.max(0, (now - slide.start - slide.delay) / slide.duration));
    return slide.from + (slide.to - slide.from) * slide.ease(t);
  };

  /** Makes, or remakes, a picture's texture from its `<img>` once that has something to give. */
  const sync = (slide: Slide) => {
    const image = slide.element.querySelector('img');
    if (!image || !image.complete || !image.naturalWidth) return;
    const source = image.currentSrc || image.src;
    if (slide.texture && slide.source === source) return;
    const texture = slide.texture ?? gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    } catch {
      // A picture from another origin cannot be read; it stays as it is, an ordinary picture.
      gl.deleteTexture(texture);
      slide.texture = null;
      return;
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    // A picture that was waiting for its pixels starts its travel now, not when it was asked to.
    if (!slide.texture) slide.start = performance.now();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    slide.texture = texture;
    slide.source = source;
    slide.ratio = image.naturalWidth / image.naturalHeight;
  };

  const mark = (slide: Slide, value: number) => {
    const marked = value >= 0.999 ? 'gone' : value > 0 ? '' : null;
    if (marked === slide.marked) return;
    slide.marked = marked;
    if (marked === null) delete slide.element.dataset.dissolved;
    else slide.element.dataset.dissolved = marked;
  };

  const frame = (now: number) => {
    raf = 0;
    let active = now < followUntil;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(u.canvas, canvas.width, canvas.height);
    gl.uniform1i(u.image, 0);
    gl.activeTexture(gl.TEXTURE0);
    const box = canvas.getBoundingClientRect();

    for (const slide of slides.values()) {
      sync(slide);
      const value = valueOf(slide, now);
      // A picture still waiting for its pixels does not keep the canvas running: its load wakes it.
      if (slide.texture && value !== slide.to) active = true;
      mark(slide, value);
      if (value <= 0) {
        if (slide.wholeAt === -1) slide.wholeAt = now;
        if (now - slide.wholeAt >= HANDOVER_MS) continue;
        active = true;
      } else {
        slide.wholeAt = -1;
      }
      if (!slide.texture || value >= 0.999) continue;

      // The picture's face, inside the slide's 1px border, in the canvas's device pixels.
      const rect = slide.element.getBoundingClientRect();
      const x = (rect.left + 1 - box.left) * ratio;
      const y = (rect.top + 1 - box.top) * ratio;
      const width = (rect.width - 2) * ratio;
      const height = (rect.height - 2) * ratio;
      if (width <= 0 || height <= 0) continue;
      const cell = Math.max(2, Math.round(cellSize(height / ratio) * ratio));
      const cols = Math.ceil(width / cell);
      const rows = Math.ceil(height / cell);
      // The picture is `object-fit: cover`: the part of the texture its face shows.
      const face = width / height;
      const crop = slide.ratio > face
        ? [face / slide.ratio, 1, (1 - face / slide.ratio) / 2, 0]
        : [1, slide.ratio / face, 0, (1 - slide.ratio / face) / 2];
      const radius = parseFloat(getComputedStyle(slide.element).borderTopLeftRadius) || 0;

      gl.bindTexture(gl.TEXTURE_2D, slide.texture);
      gl.uniform4f(u.rect, x, y, width, height);
      gl.uniform1i(u.cols, cols);
      gl.uniform1f(u.cell, cell);
      gl.uniform1f(u.dissolve, value);
      gl.uniform1f(u.side, slide.side);
      gl.uniform1ui(u.seed, slide.seed);
      gl.uniform4f(u.crop, crop[0], crop[1], crop[2], crop[3]);
      gl.uniform2f(u.size, width, height);
      gl.uniform1f(u.radius, Math.max(0, radius - 1) * ratio);
      gl.drawArrays(gl.POINTS, 0, cols * rows);
    }
    if (active) raf = requestAnimationFrame(frame);
  };

  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  const fit = () => {
    ratio = Math.min(window.devicePixelRatio || 1, 3);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  };

  const lost = (event: Event) => {
    event.preventDefault();
    onLost();
  };
  canvas.addEventListener('webglcontextlost', lost);
  // A picture finishing loading is what lets a waiting one start, so it wakes the canvas.
  host?.addEventListener('load', kick, true);
  fit();

  return {
    update(entries, options) {
      instant = options.instant;
      const now = performance.now();
      const seen = new Set<string>();
      for (const entry of entries) {
        seen.add(entry.id);
        let slide = slides.get(entry.id);
        if (!slide) {
          // A picture new to the carousel starts whole if it is wanted whole, and otherwise from
          // nothing, so a picture at the edge gathers itself in — unless the opening has already
          // played, where it is simply there.
          const start = entry.target === 0 || options.settled ? entry.target : 1;
          slide = {
            element: entry.element, side: entry.side, seed: seedOf(entry.id),
            from: start, to: start, start: now, delay: 0, duration: 1, ease: easeOut,
            wholeAt: -Infinity, marked: null, texture: null, source: '', ratio: 1,
          };
          slides.set(entry.id, slide);
        }
        slide.element = entry.element;
        slide.side = entry.side;
        if (entry.target !== slide.to) {
          const from = valueOf(slide, now);
          Object.assign(slide, { from, to: entry.target, start: now }, plan(from, entry.target));
        }
      }
      for (const [id, slide] of slides) {
        if (seen.has(id)) continue;
        if (slide.texture) gl.deleteTexture(slide.texture);
        delete slide.element.dataset.dissolved;
        slides.delete(id);
      }
      followUntil = now + SLIDE_TRANSITION_MS;
      kick();
    },
    resize() {
      fit();
      followUntil = Math.max(followUntil, performance.now());
      kick();
    },
    destroy() {
      cancelAnimationFrame(raf);
      raf = 0;
      canvas.removeEventListener('webglcontextlost', lost);
      host?.removeEventListener('load', kick, true);
      for (const slide of slides.values()) {
        if (slide.texture) gl.deleteTexture(slide.texture);
        delete slide.element.dataset.dissolved;
      }
      slides.clear();
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
  };
}
