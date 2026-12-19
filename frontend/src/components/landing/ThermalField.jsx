import React, { useEffect, useRef } from 'react';
import { heatColor } from '../../lib/risk';
import { useTheme } from '../../context/ThemeContext';
import useReducedMotion from '../../hooks/useReducedMotion';

/**
 * Full-viewport thermal background.
 *
 * Draws the real ward polygons (from the forecast API) as additive heat glow,
 * like looking at the city through a thermal camera. It reacts to:
 *   - day      : wards ease to that day's risk score
 *   - focusId  : the camera eases in on a single ward
 *   - pointer  : the cursor (or a finger) acts as a heat source
 *
 * If the API has not answered (or fails) an abstract generated pattern is
 * drawn instead; it is decorative and is not presented as data.
 *
 * Performance: one canvas, DPR capped at 2, work is ~48 gradients and ~48
 * polygons per frame, loop stops when the tab is hidden.
 * Reduced motion: a single still frame, redrawn only when inputs change.
 */

const TAU = Math.PI * 2;
const BASE_ROT = -0.21;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- colour ---------- */

const rgbCache = new Map();
function heatRGB(t) {
  const key = Math.round(clamp(t, 0, 1) * 100);
  let c = rgbCache.get(key);
  if (!c) {
    const n = parseInt(heatColor(key / 100).slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(key, c);
  }
  return c;
}

/* ---------- geometry ---------- */

function simplify(points, maxPts = 140) {
  if (points.length <= maxPts) return points;
  const step = Math.ceil(points.length / maxPts);
  const out = [];
  for (let i = 0; i < points.length; i += step) out.push(points[i]);
  return out;
}

function outerRings(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates[0]];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.map((p) => p[0]);
  return [];
}

/** Real wards, projected from lon/lat into flat world units (north up). */
function buildReal(grid) {
  const feats = grid?.features0 || [];
  if (!feats.length) return null;

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  const raw = feats.map((f) => {
    const rings = outerRings(f.geometry);
    rings.forEach((ring) =>
      ring.forEach(([lon, lat]) => {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }),
    );
    return { f, rings };
  });
  if (!Number.isFinite(minLon)) return null;

  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const project = ([lon, lat]) => [(lon - minLon) * k, maxLat - lat];

  const byId = {};
  (grid.rows || []).forEach((r) => {
    byId[r.ward_id] = r;
  });

  const wards = raw
    .map(({ f, rings }, idx) => {
      if (!rings.length) return null;
      const id = f.properties?.ward_id;
      const projected = rings.map((ring) => simplify(ring).map(project));
      const main = projected.reduce((a, b) => (b.length > a.length ? b : a), projected[0]);
      let cx = 0;
      let cy = 0;
      main.forEach(([x, y]) => {
        cx += x;
        cy += y;
      });
      cx /= main.length;
      cy /= main.length;
      let rad = 0;
      main.forEach(([x, y]) => {
        rad += Math.hypot(x - cx, y - cy);
      });
      rad = Math.max(rad / main.length, 1e-4);

      const fallbackScore = f.properties?.risk_score || 0;
      const scores = [0, 1, 2, 3, 4].map((d) => byId[id]?.days?.[d]?.risk_score ?? fallbackScore);
      return { id, rings: projected, cx, cy, rad, scores, shown: scores[0], heat: 0, phase: idx * 0.7 };
    })
    .filter(Boolean);

  if (!wards.length) return null;
  return { wards, W: (maxLon - minLon) * k, H: maxLat - minLat, real: true };
}

/** Abstract hexagon field, used until (or without) real data. */
function buildFallback() {
  const cols = 12;
  const rows = 9;
  const rr = 0.58;
  const wards = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cx = c + (r % 2) * 0.5 + 0.5;
      const cy = r * 0.866 + 0.6;
      const ring = Array.from({ length: 6 }, (_, i) => {
        const a = (TAU * i) / 6 + Math.PI / 6;
        return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
      });
      const scores = [0, 1, 2, 3, 4].map((d) =>
        clamp(48 + 40 * Math.sin(c * 0.55 + r * 0.42 + d * 0.9) * Math.cos(r * 0.5 - c * 0.2 - d * 0.4), 4, 96),
      );
      wards.push({
        id: `fb-${r}-${c}`,
        rings: [ring],
        cx,
        cy,
        rad: rr,
        scores,
        shown: scores[0],
        heat: 0,
        phase: (r * cols + c) * 0.7,
      });
    }
  }
  return { wards, W: cols + 1, H: rows * 0.866 + 1.2, real: false };
}

/* ---------- engine ---------- */

function createEngine(canvas, ctx, live) {
  const st = {
    data: buildFallback(),
    vw: 0,
    vh: 0,
    dpr: 1,
    s: 1,
    cam: { zoom: 1, x: 0, y: 0, rot: BASE_ROT },
    ptr: { x: 0, y: 0, active: false },
    layerAlpha: 0,
    t: 0,
    last: 0,
    raf: 0,
    running: false,
  };

  const camTarget = () => {
    const wide = st.vw >= 900;
    const base = { zoom: 1, x: wide ? st.vw * 0.1 : 0, y: 0, rot: BASE_ROT };
    const { focusId } = live.current;
    if (!focusId) return base;
    const w = st.data.wards.find((x) => x.id === focusId);
    if (!w) return base;
    const zoom = clamp((0.36 * Math.min(st.vw, st.vh)) / (w.rad * 2 * st.s), 1.5, 7);
    const S = st.s * zoom;
    const dx = (w.cx - st.data.W / 2) * S;
    const dy = (w.cy - st.data.H / 2) * S;
    const c = Math.cos(BASE_ROT);
    const sn = Math.sin(BASE_ROT);
    const rx = dx * c - dy * sn;
    const ry = dx * sn + dy * c;
    const tx = wide ? st.vw * 0.68 : st.vw * 0.5;
    const ty = st.vh * (wide ? 0.5 : 0.62);
    return { zoom, x: tx - st.vw / 2 - rx, y: ty - st.vh / 2 - ry, rot: BASE_ROT };
  };

  const toWorld = (px, py) => {
    const S = st.s * st.cam.zoom;
    const dx = px - (st.vw / 2 + st.cam.x);
    const dy = py - (st.vh / 2 + st.cam.y);
    const c = Math.cos(-st.cam.rot);
    const sn = Math.sin(-st.cam.rot);
    return [(dx * c - dy * sn) / S + st.data.W / 2, (dx * sn + dy * c) / S + st.data.H / 2];
  };

  const snap = () => {
    const target = camTarget();
    st.cam.zoom = target.zoom;
    st.cam.x = target.x;
    st.cam.y = target.y;
    st.cam.rot = target.rot;
    const { day } = live.current;
    st.data.wards.forEach((w) => {
      w.shown = w.scores[day] ?? 0;
      w.heat = 0;
    });
    st.layerAlpha = 1;
  };

  const update = (dt) => {
    const { day } = live.current;
    const target = camTarget();
    const kc = 1 - Math.pow(0.94, dt * 60);
    st.cam.zoom += (target.zoom - st.cam.zoom) * kc;
    st.cam.x += (target.x - st.cam.x) * kc;
    st.cam.y += (target.y - st.cam.y) * kc;
    st.cam.rot += (target.rot - st.cam.rot) * kc;

    const ks = 1 - Math.pow(0.95, dt * 60);
    const kh = 1 - Math.pow(0.9, dt * 60);
    let px = 0;
    let py = 0;
    let reach = 1;
    if (st.ptr.active) {
      [px, py] = toWorld(st.ptr.x, st.ptr.y);
      reach = (Math.min(st.vw, st.vh) * 0.24) / (st.s * st.cam.zoom);
    }
    st.data.wards.forEach((w) => {
      w.shown += ((w.scores[day] ?? 0) - w.shown) * ks;
      let heatTarget = 0;
      if (st.ptr.active) {
        const d = Math.hypot(w.cx - px, w.cy - py);
        heatTarget = Math.pow(Math.max(0, 1 - d / reach), 1.4) * 36;
      }
      w.heat += (heatTarget - w.heat) * kh;
    });
    st.layerAlpha += (1 - st.layerAlpha) * (1 - Math.pow(0.96, dt * 60));
  };

  const draw = () => {
    const dark = live.current.theme === 'dark';
    const { vw, vh, dpr, cam, data } = st;
    if (!vw || !vh) return;
    const S = st.s * cam.zoom;
    const px1 = 1 / S;
    const t = st.t;
    const focusId = live.current.focusId;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    ctx.globalAlpha = clamp(st.layerAlpha, 0, 1);
    ctx.save();
    ctx.translate(vw / 2 + cam.x, vh / 2 + cam.y);
    ctx.rotate(cam.rot);
    ctx.scale(S, S);
    ctx.translate(-data.W / 2, -data.H / 2);
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

    const score01 = (w) => clamp((w.shown + w.heat) / 100, 0, 1);

    // 1. bloom: soft light around each ward, stronger where it is hotter
    const bloomK = dark ? 1 : 0.5;
    data.wards.forEach((w) => {
      const sc = score01(w);
      const [r, g, b] = heatRGB(sc);
      const R = w.rad * (1.5 + sc * 1.6);
      const a = (0.07 + 0.5 * Math.pow(sc, 1.5)) * bloomK;
      const gr = ctx.createRadialGradient(w.cx, w.cy, 0, w.cx, w.cy, R);
      gr.addColorStop(0, `rgba(${r},${g},${b},${a})`);
      gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(w.cx, w.cy, R, 0, TAU);
      ctx.fill();
    });

    // 2. ward shapes with a faint heat-haze shimmer on their edges
    const amp = 1.3 * px1;
    data.wards.forEach((w) => {
      const sc = score01(w);
      const [r, g, b] = heatRGB(sc);
      const focus = w.id === focusId;
      const fillA = (0.1 + 0.5 * Math.pow(sc, 1.25) + (focus ? 0.18 : 0)) * (dark ? 1 : 0.7);
      ctx.fillStyle = `rgba(${r},${g},${b},${fillA})`;
      ctx.beginPath();
      w.rings.forEach((ring) => {
        for (let i = 0; i < ring.length; i += 1) {
          const p = ring[i];
          const ph = t * 0.8 + (p[0] + p[1]) * S * 0.012;
          const x = p[0] + Math.sin(ph) * amp;
          const y = p[1] + Math.cos(ph * 1.13) * amp;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      });
      ctx.fill();

      const extreme = sc >= 0.75;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + w.phase);
      ctx.lineWidth = (focus ? 2.4 : extreme ? 1.5 : 1) * px1;
      if (focus) {
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.9)' : 'rgba(10,17,22,0.85)';
      } else if (extreme) {
        ctx.strokeStyle = `rgba(255,150,168,${0.3 + 0.45 * pulse})`;
      } else {
        ctx.strokeStyle = dark
          ? `rgba(255,255,255,${0.05 + 0.12 * sc})`
          : `rgba(10,17,22,${0.1 + 0.12 * sc})`;
      }
      ctx.stroke();
    });

    // 3. slow contour rings around the hottest wards
    ctx.lineWidth = px1;
    data.wards.forEach((w) => {
      const sc = score01(w);
      if (sc < 0.5) return;
      const [r, g, b] = heatRGB(sc);
      for (let k = 0; k < 3; k += 1) {
        const rr = w.rad * (1.2 + k * 0.5 + 0.1 * Math.sin(t * 0.5 + k * 1.7 + w.phase));
        ctx.strokeStyle = `rgba(${r},${g},${b},${(0.16 - k * 0.045) * sc})`;
        ctx.beginPath();
        ctx.arc(w.cx, w.cy, rr, 0, TAU);
        ctx.stroke();
      }
    });

    // 4. the pointer as a heat source
    if (st.ptr.active && !live.current.reduced) {
      const [wx, wy] = toWorld(st.ptr.x, st.ptr.y);
      const R = (Math.min(vw, vh) * 0.2) / S;
      const gr = ctx.createRadialGradient(wx, wy, 0, wx, wy, R);
      gr.addColorStop(0, dark ? 'rgba(255,190,90,0.16)' : 'rgba(242,138,58,0.14)');
      gr.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(wx, wy, R, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  };

  const frame = (now) => {
    st.raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - st.last) / 1000 || 0.016);
    st.last = now;
    st.t += dt;
    update(dt);
    draw();
  };

  const start = () => {
    if (st.running || document.hidden) return;
    st.running = true;
    st.last = performance.now();
    st.raf = requestAnimationFrame(frame);
  };

  const stop = () => {
    st.running = false;
    cancelAnimationFrame(st.raf);
  };

  const refresh = () => {
    if (live.current.reduced) {
      stop();
      snap();
      draw();
    } else {
      start();
    }
  };

  const resize = () => {
    const vw = canvas.clientWidth || window.innerWidth;
    const vh = canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    st.vw = vw;
    st.vh = vh;
    st.dpr = dpr;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    st.s = Math.max(vw / st.data.W, vh / st.data.H) * 1.12;
    if (live.current.reduced) {
      snap();
      draw();
    }
  };

  const setData = (grid) => {
    const built = grid ? buildReal(grid) : null;
    if (!built) return;
    st.data = built;
    st.layerAlpha = 0;
    st.s = Math.max(st.vw / built.W, st.vh / built.H) * 1.12 || 1;
    if (live.current.reduced) {
      snap();
      draw();
    } else {
      // start every ward at the current day's score so nothing flashes
      const { day } = live.current;
      built.wards.forEach((w) => {
        w.shown = w.scores[day] ?? 0;
      });
      const target = camTarget();
      st.cam.zoom = target.zoom;
      st.cam.x = target.x;
      st.cam.y = target.y;
    }
  };

  // pointer: the cursor or a finger warms nearby wards
  const onMove = (e) => {
    if (live.current.reduced) return;
    st.ptr.x = e.clientX;
    st.ptr.y = e.clientY;
    st.ptr.active = true;
  };
  const onLeave = () => {
    st.ptr.active = false;
  };
  const onUp = (e) => {
    if (e.pointerType === 'touch') st.ptr.active = false;
  };
  const onVisibility = () => {
    if (document.hidden) stop();
    else refresh();
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  document.addEventListener('mouseleave', onLeave);
  window.addEventListener('blur', onLeave);
  document.addEventListener('visibilitychange', onVisibility);

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(resize);
    ro.observe(canvas);
  } else {
    window.addEventListener('resize', resize);
  }
  resize();
  if (live.current.reduced) {
    snap();
    draw();
  }

  return {
    setData,
    refresh,
    destroy() {
      stop();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('blur', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', resize);
    },
  };
}

/* ---------- component ---------- */

export default function ThermalField({ grid, day = 0, focusId = null }) {
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const { theme } = useTheme();
  const reduced = useReducedMotion();

  const live = useRef({ day, focusId, theme, reduced });
  live.current = { day, focusId, theme, reduced };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const engine = createEngine(canvas, ctx, live);
    engineRef.current = engine;
    engine.refresh();
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setData(grid);
  }, [grid]);

  useEffect(() => {
    engineRef.current?.refresh();
  }, [day, focusId, theme, reduced]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 h-full w-full"
    />
  );
}
