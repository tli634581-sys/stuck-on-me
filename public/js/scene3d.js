import * as THREE from "../vendor/three.module.min.js";

// 轻量木牌翻动音效（纯 Web Audio，无需外部音频文件）
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }

  playFlip(down) {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(down ? 320 : 440, now);
    osc.frequency.exponentialRampToValueAtTime(down ? 140 : 620, now + 0.08);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playWin() {
    const ctx = this._ensure();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    });
  }

  playWrong() {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(200, now);
    osc.frequency.linearRampToValueAtTime(140, now + 0.18);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playPop() {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }
}

function createFeltNoiseTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 128;
    const y = Math.random() * 128;
    const v = 225 + Math.floor(Math.random() * 30);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createWoodTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#C99A6B";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 120; i++) {
    const y = (i / 120) * 512;
    ctx.fillStyle = i % 2 === 0 ? "rgba(120, 74, 36, 0.06)" : "rgba(255, 236, 210, 0.05)";
    ctx.fillRect(0, y, 512, 3 + Math.random() * 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCardBackTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 340;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#D8C9B8";
  ctx.fillRect(0, 0, 256, 340);
  ctx.strokeStyle = "#C4B19C";
  ctx.lineWidth = 6;
  for (let i = -340; i < 600; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 340, 340);
    ctx.stroke();
  }
  ctx.strokeStyle = "#F5EFE6";
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, 228, 312);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function createCardFaceTexture(card, mystery = false) {
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 512;
  const ctx = c.getContext("2d");

  const renderBase = (imgObj = null) => {
    // 整张铺满底色，避免不透明 3D 材质在圆角外出现黑三角
    ctx.fillStyle = "#E5D8C5";
    ctx.fillRect(0, 0, 384, 512);
    drawRoundedRect(ctx, 8, 8, 368, 496, 24);
    ctx.fillStyle = "#FFFDF9";
    ctx.fill();

    if (mystery || !card) {
      drawRoundedRect(ctx, 26, 26, 332, 460, 18);
      ctx.fillStyle = "#EFE6D8";
      ctx.fill();
      ctx.fillStyle = "#9C8469";
      ctx.font = "700 150px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", 192, 235);
      ctx.font = "600 32px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
      ctx.fillText("等待发牌", 192, 375);
      return;
    }

    // 顶部文字标题区（斜看时永远露在最上方，不被前排卡牌挡字）
    const label = card.label || "";
    const fontSize = label.length <= 4 ? 54 : label.length <= 6 ? 44 : 34;
    ctx.fillStyle = "#2A241E";
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 192, 74, 336);

    // 中下部图文区
    drawRoundedRect(ctx, 26, 126, 332, 356, 20);
    ctx.fillStyle = card.accent || "#F5EFE6";
    ctx.fill();

    if (imgObj) {
      ctx.save();
      drawRoundedRect(ctx, 26, 126, 332, 356, 20);
      ctx.clip();
      const ratio = Math.max(332 / imgObj.width, 356 / imgObj.height);
      const dw = imgObj.width * ratio;
      const dh = imgObj.height * ratio;
      ctx.drawImage(imgObj, 26 + (332 - dw) / 2, 126 + (356 - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.font = "164px 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(card.emoji || "🎴", 192, 312);
    }
  };

  renderBase(null);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  if (!mystery && card && card.image) {
    const img = new Image();
    img.onload = () => {
      renderBase(img);
      tex.needsUpdate = true;
    };
    img.src = card.image;
  }
  return tex;
}

function createNameTagTexture(name, subtext, isWinner = false) {
  const c = document.createElement("canvas");
  c.width = 420;
  c.height = 112;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 420, 112);

  drawRoundedRect(ctx, 10, 10, 400, 92, 44);
  ctx.fillStyle = isWinner ? "rgba(232, 168, 56, 0.96)" : "rgba(42, 36, 30, 0.82)";
  ctx.fill();

  ctx.fillStyle = "#FFFDF9";
  ctx.font = "700 34px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name, 210, subtext ? 42 : 58, 360);

  if (subtext) {
    ctx.fillStyle = isWinner ? "#FFF8E7" : "#DDD2C4";
    ctx.font = "500 24px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(subtext, 210, 78, 360);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBubbleTexture(text) {
  const c = document.createElement("canvas");
  c.width = 360;
  c.height = 110;
  const ctx = c.getContext("2d");
  drawRoundedRect(ctx, 12, 12, 336, 86, 40);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#E8835C";
  ctx.stroke();

  ctx.fillStyle = "#2A241E";
  ctx.font = "700 38px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 180, 56, 300);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class TableScene3D {
  constructor(container, { onCardClick }) {
    this.container = container;
    this.onCardClick = onCardClick;
    this.sound = new SoundFX();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#F3ECE1");
    this.scene.fog = new THREE.Fog("#F3ECE1", 10, 22);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 40);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    this.feltTex = createFeltNoiseTexture();
    this.woodTex = createWoodTexture();
    this.cardBackTex = createCardBackTexture();
    this.cardFaceCache = new Map();

    // 玩家视角状态（坐在 +Z 侧看圆桌）
    this.camPos = new THREE.Vector3(0, 2.38, 4.15);
    this.targetCamPos = this.camPos.clone();
    this.yaw = 0;
    this.targetYaw = 0;
    this.pitch = -0.34;
    this.targetPitch = -0.34;
    this.targetFov = 48;

    this.puppets = new Map(); // playerId -> puppet record
    this.boardCards = new Map(); // cardId -> { pivot, mesh, flipped, hover, currentAngle, targetAngle }
    this.boardGroup = new THREE.Group();
    this.puppetsGroup = new THREE.Group();
    this.scene.add(this.boardGroup);
    this.scene.add(this.puppetsGroup);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.hoveredCardId = null;

    this._buildEnvironment();
    this._bindControls();
    this._onResize = this._handleResize.bind(this);
    window.addEventListener("resize", this._onResize);

    this.clock = new THREE.Clock();
    this._animate = this._animate.bind(this);
    this._rafId = requestAnimationFrame(this._animate);
  }

  _buildEnvironment() {
    // 温暖柔和灯光
    const hemi = new THREE.HemisphereLight("#FFF9F0", "#D6C5B0", 1.15);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight("#FFF4E4", 1.25);
    dir.position.set(3.5, 7.5, 4.5);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 20;
    const d = 5.5;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.001;
    this.scene.add(dir);

    // 桌心暖光小台灯补光
    const lampLight = new THREE.PointLight("#FFCB8A", 0.9, 8);
    lampLight.position.set(0, 1.35, 0);
    this.scene.add(lampLight);

    // 地板
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 48),
      new THREE.MeshStandardMaterial({ color: "#E8DDD0", roughness: 0.95 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // 圆形实木桌
    const tableGroup = new THREE.Group();
    const tableTop = new THREE.Mesh(
      new THREE.CylinderGeometry(3.05, 3.0, 0.22, 64),
      new THREE.MeshStandardMaterial({ map: this.woodTex, roughness: 0.65, metalness: 0.04 })
    );
    tableTop.position.y = 0;
    tableTop.receiveShadow = true;
    tableTop.castShadow = true;
    tableGroup.add(tableTop);

    // 桌面毛毡圆垫
    const mat = new THREE.Mesh(
      new THREE.CylinderGeometry(2.58, 2.58, 0.03, 64),
      new THREE.MeshStandardMaterial({
        color: "#E9DFCF",
        map: this.feltTex,
        roughness: 0.95,
      })
    );
    mat.position.y = 0.12;
    mat.receiveShadow = true;
    tableGroup.add(mat);

    // 桌腿
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.68, 1.3, 24),
      new THREE.MeshStandardMaterial({ color: "#8C6443", roughness: 0.75 })
    );
    leg.position.y = -0.65;
    tableGroup.add(leg);

    // 桌心暖光小蘑菇台灯（装饰不遮视线）
    const lampBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.22, 0.24, 24),
      new THREE.MeshStandardMaterial({ color: "#D9C7B2", roughness: 0.7 })
    );
    lampBase.position.y = 0.24;
    tableGroup.add(lampBase);

    const lampShade = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new THREE.MeshStandardMaterial({
        color: "#FFF1D6",
        emissive: "#FFB86B",
        emissiveIntensity: 0.45,
        roughness: 0.6,
      })
    );
    lampShade.position.y = 0.36;
    tableGroup.add(lampShade);

    this.scene.add(tableGroup);
  }

  _bindControls() {
    const el = this.renderer.domElement;
    let dragging = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let movedDist = 0;

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      dragging = true;
      downX = lastX = e.clientX;
      downY = lastY = e.clientY;
      movedDist = 0;
      el.setPointerCapture(e.pointerId);
    });

    el.addEventListener("pointermove", (e) => {
      const rect = el.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        movedDist += Math.hypot(dx, dy);
        lastX = e.clientX;
        lastY = e.clientY;
        this.targetYaw = THREE.MathUtils.clamp(this.targetYaw - dx * 0.0045, -1.25, 1.25);
        this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - dy * 0.0035, -0.95, 0.14);
      } else {
        this._updateHover();
      }
    });

    el.addEventListener("pointerup", (e) => {
      if (!dragging) return;
      dragging = false;
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {}
      if (movedDist < 8) {
        this._handleClick(e);
      }
    });

    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.targetFov = THREE.MathUtils.clamp(this.targetFov + e.deltaY * 0.03, 34, 64);
      },
      { passive: false }
    );
  }

  _updateHover() {
    if (this.boardCards.size === 0) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = Array.from(this.boardCards.values()).map((r) => r.mesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    const hitId = hits.length > 0 ? hits[0].object.userData.cardId : null;
    if (hitId !== this.hoveredCardId) {
      this.hoveredCardId = hitId;
      this.renderer.domElement.style.cursor = hitId ? "pointer" : "grab";
    }
  }

  _handleClick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = Array.from(this.boardCards.values()).map((r) => r.mesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      const cardId = hits[0].object.userData.cardId;
      const rec = this.boardCards.get(cardId);
      if (rec) {
        const nextFlipped = !rec.flipped;
        this.setCardFlipped(cardId, nextFlipped);
        this.sound.playFlip(nextFlipped);
        this.onCardClick?.(cardId, nextFlipped);
      }
    }
  }

  setViewPreset(preset) {
    if (preset === "table") {
      // 聚焦自己面前 3D 翻牌板（高俯角 + 留出底部 HUD 空间，4 排完整露出）
      this.targetCamPos.set(0, 3.15, 3.55);
      this.targetYaw = 0;
      this.targetPitch = -0.94;
      this.targetFov = 50;
    } else if (preset === "players") {
      // 抬头看全桌朋友额头牌
      this.targetCamPos.set(0, 2.25, 4.35);
      this.targetYaw = 0;
      this.targetPitch = -0.18;
      this.targetFov = 46;
    } else {
      // 默认平衡视角
      this.targetCamPos.set(0, 2.55, 4.4);
      this.targetYaw = 0;
      this.targetPitch = -0.38;
      this.targetFov = 50;
    }
  }

  focusPlayer(playerId) {
    const rec = this.puppets.get(playerId);
    if (!rec) return;
    const pos = rec.root.position;
    const dx = pos.x - this.targetCamPos.x;
    const dz = pos.z - this.targetCamPos.z;
    const yaw = Math.atan2(-dx, -dz);
    this.targetCamPos.set(0, 2.22, 4.15);
    this.targetYaw = THREE.MathUtils.clamp(yaw, -1.25, 1.25);
    this.targetPitch = -0.14;
    this.targetFov = 40;
  }

  _getCardFaceTexture(card, mystery = false) {
    if (mystery || !card) {
      if (!this.cardFaceCache.has("__mystery__")) {
        this.cardFaceCache.set("__mystery__", createCardFaceTexture(null, true));
      }
      return this.cardFaceCache.get("__mystery__");
    }
    const key = `${card.id}|${card.label}|${card.emoji || ""}|${card.image ? card.image.length : 0}`;
    if (!this.cardFaceCache.has(key)) {
      this.cardFaceCache.set(key, createCardFaceTexture(card, false));
    }
    return this.cardFaceCache.get(key);
  }

  _createPuppetMesh(player, cardObj, status, isWinner) {
    const root = new THREE.Group();
    const baseColor = new THREE.Color(player.color || "#E8835C");
    const feltMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      map: this.feltTex,
      roughness: 0.92,
      metalness: 0.02,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: baseColor.clone().lerp(new THREE.Color("#FFF6EB"), 0.2),
      map: this.feltTex,
      roughness: 0.9,
    });

    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    // 身体
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.42, 12, 24), feltMat);
    torso.position.y = 0.22;
    torso.castShadow = true;
    bodyPivot.add(torso);

    // 头部组（方便摇头/点头动画）
    const headGroup = new THREE.Group();
    headGroup.position.y = 0.92;
    bodyPivot.add(headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 24), headMat);
    head.castShadow = true;
    headGroup.add(head);

    // 纽扣眼睛
    const eyeMat = new THREE.MeshStandardMaterial({ color: "#1E1A16", roughness: 0.25, metalness: 0.1 });
    const eyeGeo = new THREE.SphereGeometry(0.055, 16, 16);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.14, -0.02, 0.37);
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.14, -0.02, 0.37);
    headGroup.add(leftEye, rightEye);

    // 腮红
    const blushMat = new THREE.MeshStandardMaterial({ color: "#F29999", roughness: 0.95 });
    const blushGeo = new THREE.SphereGeometry(0.055, 12, 12);
    const leftBlush = new THREE.Mesh(blushGeo, blushMat);
    leftBlush.scale.set(1.2, 0.65, 0.4);
    leftBlush.position.set(-0.24, -0.1, 0.33);
    const rightBlush = leftBlush.clone();
    rightBlush.position.x = 0.24;
    headGroup.add(leftBlush, rightBlush);

    // 搭在桌沿的两只圆手
    const handGeo = new THREE.SphereGeometry(0.12, 16, 16);
    const leftHand = new THREE.Mesh(handGeo, headMat);
    leftHand.position.set(-0.34, 0.22, 0.35);
    const rightHand = new THREE.Mesh(handGeo, headMat);
    rightHand.position.set(0.34, 0.22, 0.35);
    bodyPivot.add(leftHand, rightHand);

    // 额头贴牌（核心视觉！）
    const cardFaceTex = this._getCardFaceTexture(cardObj, status === "lobby" || !cardObj);
    const edgeMat = new THREE.MeshStandardMaterial({ color: "#F2E9DF", roughness: 0.7 });
    const faceMat = new THREE.MeshStandardMaterial({ map: cardFaceTex, roughness: 0.45 });
    const backMat = new THREE.MeshStandardMaterial({ map: this.cardBackTex, roughness: 0.6 });
    const cardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.74, 0.025),
      [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, backMat]
    );
    cardMesh.position.set(0, 0.46, 0.34);
    cardMesh.rotation.x = -0.18;
    cardMesh.castShadow = true;
    headGroup.add(cardMesh);

    // 半透明和纸胶带把牌粘在额头上
    const tape = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.09, 0.012),
      new THREE.MeshStandardMaterial({
        color: "#F6E2A8",
        transparent: true,
        opacity: 0.82,
        roughness: 0.8,
      })
    );
    tape.position.set(0, 0.79, 0.29);
    tape.rotation.x = -0.18;
    tape.rotation.z = 0.08;
    headGroup.add(tape);

    // 头顶名牌
    const subtext =
      status === "playing"
        ? `剩 ${player.remainingCount} 张`
        : isWinner
        ? "🏆 本局获胜"
        : `${player.score} 分`;
    const tagTex = createNameTagTexture(player.name, subtext, isWinner);
    const tagSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthTest: false })
    );
    tagSprite.scale.set(1.25, 0.33, 1);
    tagSprite.position.set(0, 2.08, 0);
    root.add(tagSprite);

    return {
      root,
      bodyPivot,
      headGroup,
      tagSprite,
      bubbleSprite: null,
      bubbleUntil: 0,
      animKind: null,
      animUntil: 0,
      phase: Math.random() * Math.PI * 2,
    };
  }

  syncRoom(room, selfId) {
    // 1. 重建其他玩家的 3D 围桌毛毡玩偶
    while (this.puppetsGroup.children.length > 0) {
      this.puppetsGroup.remove(this.puppetsGroup.children[0]);
    }
    const prevAnims = new Map();
    for (const [pid, rec] of this.puppets.entries()) {
      prevAnims.set(pid, {
        bubbleSprite: rec.bubbleSprite,
        bubbleUntil: rec.bubbleUntil,
        animKind: rec.animKind,
        animUntil: rec.animUntil,
        phase: rec.phase,
      });
    }
    this.puppets.clear();

    const cardMap = new Map((room.deck?.cards || []).map((c) => [c.id, c]));
    const others = (room.players || []).filter((p) => p.id !== selfId);
    const count = others.length;
    const radius = 3.25;

    others.forEach((p, idx) => {
      // 将对手均匀排布在对面圆弧（-110° ~ +110° 绕 -Z 轴）
      let angle;
      if (count === 1) {
        angle = Math.PI;
      } else {
        const spread = Math.min(Math.PI * 1.28, (count - 1) * 0.56);
        angle = Math.PI - spread / 2 + (idx / (count - 1)) * spread;
      }
      const x = Math.sin(angle) * radius;
      const z = Math.cos(angle) * radius;

      const cardObj = p.cardId ? cardMap.get(p.cardId) : null;
      const isWinner = room.status === "finished" && room.winnerId === p.id;
      const rec = this._createPuppetMesh(p, cardObj, room.status, isWinner);
      rec.root.position.set(x, 0.05, z);
      rec.root.lookAt(0, 0.05, 0.8);

      const prev = prevAnims.get(p.id);
      if (prev) {
        rec.phase = prev.phase;
        rec.animKind = prev.animKind;
        rec.animUntil = prev.animUntil;
        if (prev.bubbleSprite && prev.bubbleUntil > performance.now()) {
          rec.bubbleSprite = prev.bubbleSprite;
          rec.bubbleUntil = prev.bubbleUntil;
          rec.root.add(rec.bubbleSprite);
        }
      }

      this.puppetsGroup.add(rec.root);
      this.puppets.set(p.id, rec);
    });

    // 2. 同步自己面前的 3D 翻牌板
    const selfPlayer = (room.players || []).find((p) => p.id === selfId);
    const flippedSet = new Set(selfPlayer?.flippedIds || []);
    const deckKey = `${room.deck?.id || ""}|${(room.deck?.cards || []).map((c) => c.id + c.label).join(",")}`;
    if (this._lastDeckKey !== deckKey) {
      this._buildBoard(room.deck?.cards || [], flippedSet);
      this._lastDeckKey = deckKey;
    } else {
      for (const [cid, rec] of this.boardCards.entries()) {
        this.setCardFlipped(cid, flippedSet.has(cid), false);
      }
    }
  }

  _buildBoard(cards, flippedSet) {
    while (this.boardGroup.children.length > 0) {
      this.boardGroup.remove(this.boardGroup.children[0]);
    }
    this.boardCards.clear();
    if (!cards || cards.length === 0) return;

    const total = cards.length;
    const cols = total <= 8 ? 4 : total <= 12 ? 4 : total <= 16 ? 4 : total <= 25 ? 5 : 6;
    const rows = Math.ceil(total / cols);

    const cardW = cols <= 4 ? 0.39 : cols === 5 ? 0.34 : 0.3;
    const cardH = cardW * 1.3;
    const gapX = cardW * 0.16;
    const rowStepZ = cardH * 0.78;
    const rowStepY = 0.085; // 梯田式逐排抬高，后排文字不被前排遮挡

    const boardW = cols * (cardW + gapX) + 0.24;
    const boardD = rows * rowStepZ + 0.36;

    // 翻牌板整体摆在自己正前方桌面（略微前移避开底部 HUD）
    this.boardGroup.position.set(0, 0.16, 1.72);
    this.boardGroup.rotation.x = 0.06;

    // 木质卡座底板
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(boardW, 0.07, boardD),
      new THREE.MeshStandardMaterial({ color: "#B88A5A", roughness: 0.72 })
    );
    tray.receiveShadow = true;
    tray.castShadow = true;
    this.boardGroup.add(tray);

    const edgeMat = new THREE.MeshStandardMaterial({ color: "#EDE3D5", roughness: 0.7 });
    const backMat = new THREE.MeshStandardMaterial({ map: this.cardBackTex, roughness: 0.65 });
    const cardGeo = new THREE.BoxGeometry(cardW, cardH, 0.018);

    cards.forEach((card, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = (c - (cols - 1) / 2) * (cardW + gapX);
      const z = (r - (rows - 1) / 2) * rowStepZ + 0.06;
      const baseY = 0.04 + (rows - 1 - r) * rowStepY;

      const pivot = new THREE.Group();
      pivot.position.set(x, baseY, z);
      this.boardGroup.add(pivot);

      const faceTex = this._getCardFaceTexture(card, false);
      const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.45 });
      const mesh = new THREE.Mesh(cardGeo, [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, backMat]);
      mesh.position.y = cardH / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.cardId = card.id;
      pivot.add(mesh);

      const isFlipped = flippedSet.has(card.id);
      const targetAngle = isFlipped ? 1.44 : -0.34;
      pivot.rotation.x = targetAngle;

      this.boardCards.set(card.id, {
        pivot,
        mesh,
        baseY,
        flipped: isFlipped,
        currentAngle: targetAngle,
        targetAngle,
      });
    });
  }

  setCardFlipped(cardId, flipped) {
    const rec = this.boardCards.get(cardId);
    if (!rec) return;
    rec.flipped = flipped;
    rec.targetAngle = flipped ? 1.44 : -0.34;
  }

  triggerPuppetEmote(playerId, text, animKind = "bounce") {
    const rec = this.puppets.get(playerId);
    if (!rec) return;
    if (rec.bubbleSprite) {
      rec.root.remove(rec.bubbleSprite);
    }
    const tex = createBubbleTexture(text);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    );
    sprite.scale.set(1.15, 0.36, 1);
    sprite.position.set(0, 2.52, 0);
    rec.root.add(sprite);
    rec.bubbleSprite = sprite;
    rec.bubbleUntil = performance.now() + 2800;
    rec.animKind = animKind;
    rec.animUntil = performance.now() + 1200;
  }

  _handleResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _animate() {
    this._rafId = requestAnimationFrame(this._animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const now = performance.now();

    // 平滑镜头插值
    const lerpK = 1 - Math.exp(-8 * dt);
    this.camPos.lerp(this.targetCamPos, lerpK);
    this.yaw = THREE.MathUtils.lerp(this.yaw, this.targetYaw, lerpK);
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, lerpK);
    if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, lerpK);
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(this.camPos);
    this.camera.rotation.order = "YXZ";
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // 玩偶呼吸与互动动画
    for (const rec of this.puppets.values()) {
      rec.bodyPivot.position.y = Math.sin(t * 2.2 + rec.phase) * 0.025;
      rec.headGroup.rotation.y = 0;
      rec.headGroup.rotation.x = 0;

      if (rec.animUntil > now) {
        const left = (rec.animUntil - now) / 1000;
        if (rec.animKind === "shake") {
          rec.headGroup.rotation.y = Math.sin(left * 28) * 0.34;
        } else if (rec.animKind === "nod") {
          rec.headGroup.rotation.x = Math.sin(left * 22) * 0.25;
        } else if (rec.animKind === "bounce") {
          rec.bodyPivot.position.y += Math.abs(Math.sin(left * 14)) * 0.16;
        }
      }

      if (rec.bubbleSprite && now > rec.bubbleUntil) {
        rec.root.remove(rec.bubbleSprite);
        rec.bubbleSprite = null;
      }
    }

    // 3D 翻牌板平滑翻动 + 悬停微抬
    const flipK = 1 - Math.exp(-15 * dt);
    for (const [cid, rec] of this.boardCards.entries()) {
      rec.currentAngle = THREE.MathUtils.lerp(rec.currentAngle, rec.targetAngle, flipK);
      rec.pivot.rotation.x = rec.currentAngle;
      const base = rec.baseY ?? 0.04;
      const hoverY = cid === this.hoveredCardId && !rec.flipped ? base + 0.035 : base;
      rec.pivot.position.y = THREE.MathUtils.lerp(rec.pivot.position.y, hoverY, flipK);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
