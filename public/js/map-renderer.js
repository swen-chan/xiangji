// 乡集 · 苍洱活地图渲染引擎（真实大理底图 + Canvas 互动覆盖层 + DOM 摊位层）
// 1. 正北向真实大理底图满幅呈现（左苍山、中大理坝子、右洱海）
// 2. 全部摊位落座于大理坝子平地走廊，常态紧凑、悬停平滑放大，并叠加热度火苗、投米粒子与缘分盲盒

import { ico, resolveStallIconName } from "./icons.js";

export const DEFAULT_BOOTH_SLOTS = [
  { boothId: "A02", x: 36.6, y: 27.5 },
  { boothId: "A04", x: 36.2, y: 23.2 },
  { boothId: "A01", x: 40.8, y: 32.8 },
  { boothId: "B01", x: 37.4, y: 37.8 },
  { boothId: "C01", x: 39.2, y: 44.2 },
  { boothId: "B02", x: 38.0, y: 50.8 },
  { boothId: "B04", x: 40.6, y: 56.8 },
  { boothId: "B03", x: 44.2, y: 62.5 },
  { boothId: "A03", x: 47.2, y: 68.5 },
  { boothId: "C03", x: 44.0, y: 74.2 },
  { boothId: "C02", x: 49.8, y: 77.2 },
  { boothId: "C04", x: 51.4, y: 83.2 },
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class CangErMapRenderer {
  constructor({ canvas, pinsContainer, onSelectStall, calcHeat }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.pinsContainer = pinsContainer;
    this.onSelectStall = onSelectStall;
    this.calcHeat = calcHeat;

    this.width = 960;
    this.height = 540;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.boothSlots = DEFAULT_BOOTH_SLOTS;
    this.allStalls = [];
    this.stalls = [];
    this.flows = [];
    this.pulses = {};
    this.selectedId = null;

    this.baseMapImage = new Image();
    this.baseMapImage.decoding = "async";
    this.baseMapStatus = "loading";
    this.baseMapImage.addEventListener(
      "load",
      () => {
        this.baseMapStatus = "ready";
      },
      { once: true }
    );
    this.baseMapImage.addEventListener(
      "error",
      () => {
        this.baseMapStatus = "error";
      },
      { once: true }
    );
    this.baseMapImage.src = "/art/dali-real-map.jpg";

    this.pointer = { x: 0.5, y: 0.5, targetX: 0.5, targetY: 0.5 };
    this.pinElements = new Map();

    // 纸面轻柔漂浮的麦芒微粒
    this.ambientParticles = Array.from({ length: 24 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.45) * 0.0002,
      vy: -(0.00014 + Math.random() * 0.00026),
      size: 1.2 + Math.random() * 1.6,
      phase: i * 0.7,
    }));

    this.flights = [];
    this.ripples = [];
    this.floatingTexts = [];
    this.spotlight = null;

    this._bindEvents();
    this.resize();
    this._startLoop();
  }

  _bindEvents() {
    const parent = this.canvas.parentElement;
    window.addEventListener("resize", () => this.resize());
    if (typeof ResizeObserver !== "undefined" && parent) {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(parent);
    }
    parent.addEventListener("pointermove", (e) => {
      const rect = parent.getBoundingClientRect();
      this.pointer.targetX = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      this.pointer.targetY = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    });
    parent.addEventListener("pointerleave", () => {
      this.pointer.targetX = 0.5;
      this.pointer.targetY = 0.5;
    });
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.width = Math.max(320, Math.round(rect.width));
    this.height = Math.max(400, Math.round(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  setState({ boothSlots, allStalls, stalls, flows, pulses, selectedId }) {
    if (Array.isArray(boothSlots) && boothSlots.length) this.boothSlots = boothSlots;
    if (Array.isArray(allStalls)) this.allStalls = allStalls;
    if (Array.isArray(stalls)) this.stalls = stalls;
    if (Array.isArray(flows)) this.flows = flows;
    if (pulses) this.pulses = pulses;
    if (selectedId !== undefined) this.selectedId = selectedId;
    this._syncDomPins();
  }

  _getParallaxOffset() {
    return {
      dx: (this.pointer.x - 0.5) * -6,
      dy: (this.pointer.y - 0.5) * -4,
    };
  }

  _getBaseMapProjection(w, h, dx = 0, dy = 0) {
    const image = this.baseMapImage;
    if (this.baseMapStatus !== "ready" || !image.naturalWidth || !image.naturalHeight) {
      return null;
    }

    // 高清 Esri World_Topo_Map (1520×1220) 精裁聚焦：左苍山等高线山麓 + 宽阔大理坝子 + 完整洱海与东岸轮廓
    const natW = image.naturalWidth;
    const natH = image.naturalHeight;
    const portrait = w / h < 1;

    let scale;
    if (portrait) {
      // 竖屏：保留约 74% 南北向高，让大理坝子与大半片洱海自然铺满
      scale = Math.max(w / natW, h / (natH * 0.74));
    } else {
      // 横屏：水平裁至约 76% 宽（避开最外缘远山），同时守住纵向 68% 高度避免裁切南北摊位，原生 1:1 清晰度极佳
      const tightWScale = w / (natW * 0.76);
      const safeMaxHScale = h / (natH * 0.68);
      const minCoverScale = Math.max(w / natW, h / (natH * 0.84));
      scale = Math.max(minCoverScale, Math.min(tightWScale, safeMaxHScale));
    }

    const sourceW = Math.min(natW, w / scale);
    const sourceH = Math.min(natH, h / scale);
    const focusX = natW * (portrait ? 0.455 : 0.452) - dx * 1.1;
    const focusY = natH * 0.515 - dy * 1.1;
    const sourceX = clamp(focusX - sourceW / 2, 0, Math.max(0, natW - sourceW));
    const sourceY = clamp(focusY - sourceH / 2, 0, Math.max(0, natH - sourceH));

    return {
      sourceX,
      sourceY,
      sourceW,
      sourceH,
      destX: 0,
      destY: 0,
      destW: w,
      destH: h,
    };
  }

  getStallScreenPos(stall) {
    const px = Number(stall.x) || 50;
    const py = Number(stall.y) || 50;
    const { dx, dy } = this._getParallaxOffset();
    const projection = this._getBaseMapProjection(this.width, this.height, dx, dy);
    if (projection) {
      const image = this.baseMapImage;
      return {
        x:
          projection.destX +
          (((px / 100) * image.naturalWidth - projection.sourceX) / projection.sourceW) *
            projection.destW,
        y:
          projection.destY +
          (((py / 100) * image.naturalHeight - projection.sourceY) / projection.sourceH) *
            projection.destH,
        pctX: px,
        pctY: py,
      };
    }
    return {
      x: (px / 100) * this.width + dx,
      y: (py / 100) * this.height + dy,
      pctX: px,
      pctY: py,
    };
  }

  _syncDomPins() {
    const activeIds = new Set(this.stalls.map((s) => s.id));
    for (const [id, el] of this.pinElements.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this.pinElements.delete(id);
      }
    }

    this.stalls.forEach((s, idx) => {
      let el = this.pinElements.get(s.id);
      if (!el) {
        el = document.createElement("button");
        el.type = "button";
        el.className = "stall-pin";
        el.innerHTML = `
          <div class="stall-marker">
            <span class="stall-marker-icon"></span>
            <span class="heat-flame" data-heat="">
              <span class="heat-flame-scale">
                <svg viewBox="0 0 24 28" aria-hidden="true">
                  <path class="flame-outer" d="M12.6 1.8C13.2 6.2 19.8 9.3 19.8 16.4C19.8 21.4 16.2 25.4 11.8 25.4C7.2 25.4 4.2 21.6 4.2 17.1C4.2 13.5 6.3 10.6 7.8 8.9C7.5 11.1 8.6 12.4 9.7 12.6C8.8 9.2 10.3 4.8 12.6 1.8Z"/>
                  <path class="flame-inner" d="M12.1 11.4C13.2 13.7 15.6 15.2 15.6 18.5C15.6 21.1 13.9 23.1 11.8 23.1C9.7 23.1 8.2 21.3 8.2 19.0C8.2 16.8 9.9 14.7 12.1 11.4Z"/>
                </svg>
              </span>
            </span>
            <span class="wallet-dot" title="已直连摊主个人 xjdao 钱包"></span>
          </div>
          <div class="stall-label">
            <span class="stall-name-txt"></span>
            <span class="stall-sub-txt"></span>
          </div>
        `;
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.onSelectStall?.(s.id);
        });
        this.pinsContainer.appendChild(el);
        this.pinElements.set(s.id, el);
      }

      const eff = this.calcHeat(s);
      const isHot = eff >= 6.5;
      const isFading = eff < 3.2;
      const isSelected = this.selectedId === s.id;
      const voiceActive = Boolean(this.pulses?.[s.id]?.active);

      el.className = [
        "stall-pin",
        isHot ? "hot" : isFading ? "fading" : "warm",
        isSelected ? "selected" : "",
        voiceActive ? "voice-active" : "",
      ]
        .filter(Boolean)
        .join(" ");

      el.setAttribute("aria-label", `${s.boothId ? `${s.boothId} 展位 · ` : ""}${s.name}`);

      const marker = el.querySelector(".stall-marker");
      marker.style.boxShadow = "";
      el.style.opacity = "1";

      // 余温模拟只作用于右上角火苗：大小随热度缩放，悬停显示具体热度值（如 7.5、3.6）；摊位本体保持清晰不虚化
      const flameScale = clamp(0.42 + eff * 0.068, 0.42, 1.42);
      const flameEl = el.querySelector(".heat-flame");
      const flameScaleEl = el.querySelector(".heat-flame-scale");
      if (flameEl) {
        flameEl.dataset.heat = eff.toFixed(1);
      }
      if (flameScaleEl) {
        flameScaleEl.style.transform = `scale(${flameScale.toFixed(2)})`;
      }

      // 摊位图标：优先显示直观的商品实拍近景缩略图（thumb），回退摊位 photo 或矢量纹章
      const iconWrap = el.querySelector(".stall-marker-icon");
      const thumbSrc = s.thumb || s.photo || "";
      const photoKey = thumbSrc ? `photo:${thumbSrc.length}:${thumbSrc.slice(-24)}` : `ico:${resolveStallIconName(s)}`;
      if (iconWrap && iconWrap.dataset.key !== photoKey) {
        iconWrap.dataset.key = photoKey;
        marker.classList.toggle("has-photo", Boolean(thumbSrc));
        if (thumbSrc) {
          iconWrap.innerHTML = "";
          const img = document.createElement("img");
          img.className = "stall-marker-photo";
          img.src = thumbSrc;
          img.alt = "";
          img.width = 70;
          img.height = 70;
          img.decoding = "async";
          iconWrap.appendChild(img);
        } else {
          iconWrap.innerHTML = ico(resolveStallIconName(s));
        }
      }

      el.querySelector(".wallet-dot").style.display =
        s.walletMode === "vendor_direct" ? "block" : "none";
      el.querySelector(".stall-name-txt").textContent = s.name;
      const subEl = el.querySelector(".stall-sub-txt");
      if (subEl) {
        const nodeParts = String(s.node || "").split("·");
        subEl.textContent = (nodeParts[1] || nodeParts[0] || "").trim();
      }

      const pos = this.getStallScreenPos(s);
      el.style.left = `${pos.x.toFixed(1)}px`;
      el.style.top = `${pos.y.toFixed(1)}px`;
    });
  }

  triggerRiceFlight(stallId, options = {}) {
    const idx = this.stalls.findIndex((s) => s.id === stallId);
    if (idx === -1) return;
    const stall = this.stalls[idx];
    const target = this.getStallScreenPos(stall, idx);

    const reverse = Boolean(options.reverse);
    const bagAnchor = { x: this.width * 0.78, y: 18 };
    const userAnchor = { x: this.width * 0.5, y: this.height - 24 };

    const start = reverse ? target : options.fromTop ? bagAnchor : userAnchor;
    const end = reverse ? bagAnchor : target;
    const ctrlX = (start.x + end.x) / 2 + (Math.random() - 0.5) * 100;
    const ctrlY = Math.min(start.y, end.y) - 85 - Math.random() * 35;

    const count = Math.min(6, Math.max(3, Number(options.count) || 4));
    for (let i = 0; i < count; i++) {
      this.flights.push({
        sx: start.x + (Math.random() - 0.5) * 14,
        sy: start.y + (Math.random() - 0.5) * 10,
        cx: ctrlX + (Math.random() - 0.5) * 30,
        cy: ctrlY + (Math.random() - 0.5) * 24,
        ex: end.x,
        ey: end.y,
        t: -i * 0.08,
        speed: 0.022 + Math.random() * 0.006,
        trail: [],
        onArrive:
          i === 0
            ? () => {
                this.addRipple(target.x, target.y, options.color || "#d89c3e");
                if (options.label) {
                  this.floatingTexts.push({
                    x: target.x,
                    y: target.y - 28,
                    text: options.label,
                    alpha: 1,
                    vy: -0.7,
                  });
                }
              }
            : null,
      });
    }
  }

  addRipple(x, y, color = "#d89c3e") {
    for (let k = 0; k < 2; k++) {
      this.ripples.push({
        x,
        y,
        r: 12 + k * 8,
        maxR: 74 + k * 26,
        alpha: 0.85 - k * 0.2,
        color,
      });
    }
  }

  runBlindBoxSpotlight(onPicked) {
    if (!this.stalls.length) return;
    const winnerIdx = Math.floor(Math.random() * this.stalls.length);
    const sequence = [];
    const hops = Math.min(7, Math.max(5, this.stalls.length + 1));
    for (let i = 0; i < hops - 1; i++) {
      sequence.push((winnerIdx + i + 1) % this.stalls.length);
    }
    sequence.push(winnerIdx);

    const firstPos = this.getStallScreenPos(this.stalls[sequence[0]], sequence[0]);
    this.spotlight = {
      x: firstPos.x,
      y: firstPos.y,
      targetX: firstPos.x,
      targetY: firstPos.y,
      radius: 70,
    };

    let step = 0;
    const advance = () => {
      const sIdx = sequence[step];
      const stall = this.stalls[sIdx];
      const pos = this.getStallScreenPos(stall, sIdx);
      if (this.spotlight) {
        this.spotlight.targetX = pos.x;
        this.spotlight.targetY = pos.y;
      }
      this.addRipple(pos.x, pos.y, "#e3b35a");

      step++;
      if (step < sequence.length) {
        setTimeout(advance, 210 + step * 55);
      } else {
        setTimeout(() => {
          this.addRipple(pos.x, pos.y, "#c98b2d");
          this.floatingTexts.push({
            x: pos.x,
            y: pos.y - 34,
            text: "今日有缘展位",
            alpha: 1,
            vy: -0.5,
          });
          setTimeout(() => {
            this.spotlight = null;
            onPicked?.(stall);
          }, 450);
        }, 340);
      }
    };
    advance();
  }

  _startLoop() {
    const tick = (ts) => {
      this._renderFrame(ts * 0.001);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _renderFrame(time) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    this.pointer.x = lerp(this.pointer.x, this.pointer.targetX, 0.08);
    this.pointer.y = lerp(this.pointer.y, this.pointer.targetY, 0.08);

    const { dx, dy } = this._getParallaxOffset();

    // 更新已入驻摊位 DOM 位置
    this.stalls.forEach((s) => {
      const el = this.pinElements.get(s.id);
      if (!el) return;
      const pos = this.getStallScreenPos(s);
      el.style.left = `${pos.x.toFixed(1)}px`;
      el.style.top = `${pos.y.toFixed(1)}px`;
    });

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 温润宣纸昼景底色
    ctx.fillStyle = "#f6f3ea";
    ctx.fillRect(0, 0, w, h);

    // 1. 正北向真实大理底图（左苍山、中大理坝子、右洱海）
    this._drawCangErTerrain(ctx, w, h, time, dx, dy);

    // 2. 纸面轻柔麦芒微粒
    this._drawAmbientParticles(ctx, w, h, time);

    // 3. 投米飞行轨迹与涟漪
    this._drawRipplesAndFlights(ctx);

    // 4. 缘分盲盒聚光灯
    if (this.spotlight) {
      this.spotlight.x = lerp(this.spotlight.x, this.spotlight.targetX, 0.22);
      this.spotlight.y = lerp(this.spotlight.y, this.spotlight.targetY, 0.22);
      const maskGrad = ctx.createRadialGradient(
        this.spotlight.x,
        this.spotlight.y,
        18,
        this.spotlight.x,
        this.spotlight.y,
        this.spotlight.radius * 1.65
      );
      maskGrad.addColorStop(0, "rgba(255, 244, 210, 0)");
      maskGrad.addColorStop(0.55, "rgba(255, 224, 150, 0.08)");
      maskGrad.addColorStop(1, "rgba(18, 28, 23, 0.42)");
      ctx.fillStyle = maskGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "rgba(227, 179, 90, 0.88)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(this.spotlight.x, this.spotlight.y, 46, time * 1.5, time * 1.5 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  _drawCangErTerrain(ctx, w, h, _time, dx, dy) {
    const image = this.baseMapImage;
    const projection = this._getBaseMapProjection(w, h, dx, dy);

    if (projection) {
      ctx.drawImage(
        image,
        projection.sourceX,
        projection.sourceY,
        projection.sourceW,
        projection.sourceH,
        projection.destX,
        projection.destY,
        projection.destW,
        projection.destH
      );

      // 高清地形图保持原生锐利，仅叠一层极轻的温润暖调与四周微暗角
      ctx.fillStyle = "rgba(248, 245, 236, 0.06)";
      ctx.fillRect(0, 0, w, h);

      const vignette = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.28,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.74
      );
      vignette.addColorStop(0, "rgba(255, 255, 255, 0)");
      vignette.addColorStop(1, "rgba(32, 48, 36, 0.12)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
    } else {
      // 本地底图极短暂的加载/失败兜底：保留方位感，不回退到旧手绘地形。
      ctx.fillStyle = "#e7eadc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(67, 91, 71, 0.12)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= w; x += Math.max(80, w / 8)) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += Math.max(80, h / 6)) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(38, 63, 48, 0.68)";
      ctx.font = '600 13px "Noto Serif SC", "Songti SC", serif';
      ctx.textAlign = "center";
      ctx.fillText(this.baseMapStatus === "error" ? "大理底图暂未载入" : "正在载入大理底图", w / 2, h / 2);
    }

    this._drawCompassAndScale(ctx, w, h);
  }

  _drawCompassAndScale(ctx, w, h) {
    const compact = w < 540;
    const cx = compact ? 34 : 46;
    const cy = compact ? h - 38 : h - 46;
    const r = compact ? 16 : 20;

    ctx.save();
    // 宣纸半透罗盘底托
    ctx.fillStyle = "rgba(251, 249, 243, 0.88)";
    ctx.strokeStyle = "rgba(38, 63, 48, 0.36)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 十字方位丝线
    ctx.strokeStyle = "rgba(38, 63, 48, 0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // 正北指向菱形半边（墨绿 + 琥珀）
    ctx.fillStyle = "#263f30";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r + 2);
    ctx.lineTo(cx + 4.5, cy);
    ctx.lineTo(cx, cy - 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#9a6216";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r + 2);
    ctx.lineTo(cx - 4.5, cy);
    ctx.lineTo(cx, cy - 2);
    ctx.closePath();
    ctx.fill();

    // 南端平衡针尖
    ctx.fillStyle = "rgba(38, 63, 48, 0.25)";
    ctx.beginPath();
    ctx.moveTo(cx, cy + r - 3);
    ctx.lineTo(cx + 3.5, cy);
    ctx.lineTo(cx - 3.5, cy);
    ctx.closePath();
    ctx.fill();

    // N 标识
    ctx.fillStyle = "#1d2d23";
    ctx.font = '700 10.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = "center";
    ctx.fillText("N", cx, cy - r - 8);

    // 比例尺（紧挨指北针右侧）
    const sx = cx + r + 14;
    const sy = cy + 6;
    const sw = compact ? 44 : 58;
    ctx.strokeStyle = "rgba(38, 63, 48, 0.65)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 4);
    ctx.lineTo(sx, sy);
    ctx.lineTo(sx + sw, sy);
    ctx.lineTo(sx + sw, sy - 4);
    ctx.stroke();

    ctx.fillStyle = "rgba(38, 63, 48, 0.78)";
    ctx.font = '600 10px ui-monospace, Menlo, monospace';
    ctx.textAlign = "left";
    ctx.fillText("0", sx, sy - 7);
    ctx.textAlign = "right";
    ctx.fillText("5 km", sx + sw, sy - 7);

    ctx.restore();
  }

  _drawAmbientParticles(ctx, w, h, time) {
    // 余温不再以摊位光晕表现（只由火苗大小呈现），这里仅保留纸面漂浮麦芒微粒
    this.ambientParticles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < 0.04) {
        p.y = 0.92;
        p.x = Math.random();
      }
      if (p.x < 0) p.x = 1;
      if (p.x > 1) p.x = 0;

      const glow = 0.4 + 0.6 * Math.sin(time * 2 + p.phase);
      const alpha = 0.2 * glow;
      ctx.fillStyle = `rgba(202, 148, 58, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  _drawRipplesAndFlights(ctx) {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += 1.9;
      rp.alpha *= 0.955;
      if (rp.r >= rp.maxR || rp.alpha < 0.03) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = rp.alpha;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (let i = this.flights.length - 1; i >= 0; i--) {
      const fl = this.flights[i];
      fl.t += fl.speed;
      if (fl.t < 0) continue;
      if (fl.t >= 1) {
        fl.onArrive?.();
        this.flights.splice(i, 1);
        continue;
      }
      const u = 1 - fl.t;
      const x = u * u * fl.sx + 2 * u * fl.t * fl.cx + fl.t * fl.t * fl.ex;
      const y = u * u * fl.sy + 2 * u * fl.t * fl.cy + fl.t * fl.t * fl.ey;
      fl.trail.push({ x, y });
      if (fl.trail.length > 9) fl.trail.shift();

      for (let k = 0; k < fl.trail.length; k++) {
        const pt = fl.trail[k];
        const ratio = (k + 1) / fl.trail.length;
        ctx.fillStyle = `rgba(224, 172, 82, ${(ratio * 0.7).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.5 + ratio * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#fff8e6";
      ctx.beginPath();
      ctx.ellipse(x, y, 4.5, 2.6, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy;
      ft.alpha -= 0.016;
      if (ft.alpha <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = ft.alpha;
      ctx.font = '600 13.5px "Noto Serif SC", "PingFang SC", sans-serif';
      ctx.fillStyle = "#8a5612";
      ctx.strokeStyle = "rgba(255,253,248,0.94)";
      ctx.lineWidth = 3;
      ctx.textAlign = "center";
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }
}
