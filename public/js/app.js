import {
  BUILTIN_DECKS,
  PUPPET_COLORS,
  compressImageFile,
  getAllDecks,
  loadCustomDecks,
  saveCustomDecks,
} from "./decks.js";
import { NetClient } from "./net.js";
import { TableScene3D } from "./scene3d.js";

const state = {
  selfId: null,
  room: null,
  selectedColor: PUPPET_COLORS[0].hex,
  cooldownTimer: null,
  cooldownEnd: 0,
  toastTimer: null,
  draftCards: [],
};

// DOM 引用
const $ = (id) => document.getElementById(id);
const entryScreen = $("entry-screen");
const roomHud = $("room-hud");
const inputName = $("input-name");
const inputCode = $("input-code");
const colorPicker = $("color-picker");
const hudRoomCode = $("hud-room-code");
const hudDeckName = $("hud-deck-name");
const hudRound = $("hud-round");
const hudPlayers = $("hud-players");
const toastBar = $("toast-bar");
const lobbyPanel = $("lobby-panel");
const lobbyCount = $("lobby-count");
const selectDeck = $("select-deck");
const hostControls = $("host-controls");
const guestWait = $("guest-wait");
const btnClearBots = $("btn-clear-bots");
const playBar = $("play-bar");
const selfRemaining = $("self-remaining");
const btnGuess = $("btn-guess");
const btnReveal = $("btn-reveal");
const modalGuess = $("modal-guess");
const guessGrid = $("guess-grid");
const modalResult = $("modal-result");
const resultTitle = $("result-title");
const resultList = $("result-list");
const resultHostActions = $("result-host-actions");
const resultGuestTip = $("result-guest-tip");
const modalCustom = $("modal-custom");
const customDeckName = $("custom-deck-name");
const customBulkText = $("custom-bulk-text");
const customImageInput = $("custom-image-input");
const customCardList = $("custom-card-list");
const customCount = $("custom-count");

// 初始化 3D 场景
const scene3d = new TableScene3D($("scene-root"), {
  onCardClick: (cardId, flipped) => {
    if (!state.room || state.room.status !== "playing") return;
    // 本地乐观更新剩余计数，公网延迟下也能零卡顿跟手
    const selfPlayer = state.room.players.find((p) => p.id === state.selfId);
    if (selfPlayer) {
      const set = new Set(selfPlayer.flippedIds || []);
      if (flipped) set.add(cardId);
      else set.delete(cardId);
      selfPlayer.flippedIds = Array.from(set);
      const total = state.room.deck.cards.length;
      selfPlayer.remainingCount = Math.max(0, total - selfPlayer.flippedIds.length);
      selfRemaining.textContent = `剩 ${selfPlayer.remainingCount} / ${total} 张`;
      const selfScoreEl = hudPlayers.querySelector(".player-chip.is-self .player-score");
      if (selfScoreEl) selfScoreEl.textContent = `剩${selfPlayer.remainingCount}`;
    }
    net.send({ type: "flip_card", cardId, flipped });
  },
});

// 初始化网络
const net = new NetClient({
  onStatus: (status) => {
    if (status === "disconnected" && state.room) {
      showToast("连接已断开，刷新页面可重新加入");
    }
  },
  onMessage: (msg) => {
    if (msg.type === "error") {
      showToast(msg.message || "操作失败");
      return;
    }
    if (msg.type === "room_state") {
      handleRoomState(msg.room, msg.selfId);
      return;
    }
    if (msg.type === "guess_result") {
      if (msg.correct) {
        scene3d.sound.playWin();
        scene3d.triggerPuppetEmote(msg.playerId, `🏆 ${msg.cardLabel}!`, "bounce");
      } else {
        scene3d.sound.playWrong();
        scene3d.triggerPuppetEmote(msg.playerId, `❌ 不是 ${msg.cardLabel}`, "shake");
      }
      return;
    }
    if (msg.type === "emote") {
      const anim = msg.kind === "yes" ? "nod" : msg.kind === "no" ? "shake" : "bounce";
      scene3d.triggerPuppetEmote(msg.playerId, msg.label, anim);
      scene3d.sound.playPop();
      if (msg.playerId === state.selfId) {
        spawnSelfEmotePop(msg.label);
      }
    }
  },
});

function showToast(text, ms = 2800) {
  toastBar.textContent = text;
  toastBar.classList.remove("hidden");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    toastBar.classList.add("hidden");
  }, ms);
}

function spawnSelfEmotePop(label) {
  const el = document.createElement("div");
  el.className = "self-emote-pop";
  el.textContent = label;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1550);
}

// 原地二次确认：防误触高危按钮（3 秒内再点一次才执行）
function bindDoubleConfirm(btn, confirmText, onConfirmed) {
  let timer = null;
  let armed = false;
  const origText = btn.textContent;
  const disarm = () => {
    armed = false;
    clearTimeout(timer);
    btn.textContent = origText;
    btn.classList.remove("confirm-armed");
  };
  btn.addEventListener("click", () => {
    if (!armed) {
      armed = true;
      btn.textContent = confirmText;
      btn.classList.add("confirm-armed");
      timer = setTimeout(disarm, 3000);
    } else {
      disarm();
      onConfirmed();
    }
  });
}

function initEntryUI() {
  const savedName = localStorage.getItem("stuck_on_me_name") || "";
  if (savedName) inputName.value = savedName;

  const savedColor = localStorage.getItem("stuck_on_me_color");
  if (savedColor && PUPPET_COLORS.some((c) => c.hex === savedColor)) {
    state.selectedColor = savedColor;
  }

  PUPPET_COLORS.forEach((c) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "color-dot" + (c.hex === state.selectedColor ? " selected" : "");
    btn.style.background = c.hex;
    btn.title = c.name;
    btn.addEventListener("click", () => {
      state.selectedColor = c.hex;
      localStorage.setItem("stuck_on_me_color", c.hex);
      colorPicker.querySelectorAll(".color-dot").forEach((el) => el.classList.remove("selected"));
      btn.classList.add("selected");
    });
    colorPicker.appendChild(btn);
  });

  // 支持邀请链接 ?room=XXXX 自动填入
  const params = new URLSearchParams(location.search);
  const urlRoom = (params.get("room") || "").trim().toUpperCase();
  if (urlRoom) {
    inputCode.value = urlRoom;
  }

  // 在首页背景下展示一张温馨的预览圆桌
  scene3d.syncRoom(
    {
      status: "lobby",
      deck: BUILTIN_DECKS[0],
      players: [
        { id: "preview_self", name: "我", color: state.selectedColor, score: 0, remainingCount: 16 },
        { id: "p1", name: "小橘", color: "#E8835C", score: 1, cardId: "animals_0", remainingCount: 16 },
        { id: "p2", name: "阿蓝", color: "#5B8FB9", score: 0, cardId: "animals_3", remainingCount: 16 },
        { id: "p3", name: "抹茶", color: "#76A87D", score: 2, cardId: "animals_10", remainingCount: 16 },
      ],
    },
    "preview_self"
  );
}

function populateDeckSelect(activeDeckId) {
  const decks = getAllDecks();
  selectDeck.innerHTML = "";
  decks.forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d.id;
    opt.textContent = `${d.name} (${d.cards.length}张)${d.builtin ? "" : " · 自定义"}`;
    if (d.id === activeDeckId) opt.selected = true;
    selectDeck.appendChild(opt);
  });
  // 如果房主用的是我们本地没有的自定义卡组，补一个当前项
  if (state.room?.deck && !decks.some((d) => d.id === state.room.deck.id)) {
    const opt = document.createElement("option");
    opt.value = state.room.deck.id;
    opt.textContent = `${state.room.deck.name} (${state.room.deck.cards.length}张) · 房间卡组`;
    opt.selected = true;
    selectDeck.appendChild(opt);
  }
}

function handleRoomState(room, selfId) {
  const prevStatus = state.room?.status;
  const prevEventText = state.room?.lastEvent?.text;
  state.room = room;
  state.selfId = selfId;

  entryScreen.classList.add("hidden");
  roomHud.classList.remove("hidden");

  // 同步 URL 方便直接复制地址栏
  const nextUrl = `${location.pathname}?room=${room.code}`;
  if (location.search !== `?room=${room.code}`) {
    history.replaceState(null, "", nextUrl);
  }

  hudRoomCode.textContent = room.code;
  hudDeckName.textContent = room.deck?.name || "卡组";
  hudRound.textContent = room.roundNumber > 0 ? `第 ${room.roundNumber} 局` : "";

  // 玩家列表
  hudPlayers.innerHTML = "";
  room.players.forEach((p) => {
    const isSelf = p.id === selfId;
    const isHost = p.id === room.hostId;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "player-chip" + (isSelf ? " is-self" : "");
    chip.title = isSelf ? "这是你" : `点击看向 ${p.name} 额头上的牌`;
    const hostTag = isHost ? "👑 " : "";
    const extra = room.status === "playing" ? `剩${p.remainingCount}` : `${p.score}分`;
    chip.innerHTML = `
      <span class="player-dot" style="background:${p.color}"></span>
      <span>${hostTag}${escapeHtml(p.name)}${isSelf ? " (我)" : ""}</span>
      <span class="player-score">${extra}</span>
    `;
    if (!isSelf) {
      chip.addEventListener("click", () => scene3d.focusPlayer(p.id));
    }
    hudPlayers.appendChild(chip);
  });

  const isHost = room.hostId === selfId;
  const selfPlayer = room.players.find((p) => p.id === selfId);

  // 同步 3D 场景
  scene3d.syncRoom(room, selfId);

  // 大厅面板
  if (room.status === "lobby") {
    lobbyPanel.classList.remove("hidden");
    playBar.classList.add("hidden");
    modalGuess.classList.add("hidden");
    modalResult.classList.add("hidden");
    lobbyCount.textContent = `${room.players.length} / 8 人`;
    populateDeckSelect(room.deck?.id);
    selectDeck.disabled = !isHost;
    $("btn-open-custom").classList.toggle("hidden", !isHost);
    hostControls.classList.toggle("hidden", !isHost);
    guestWait.classList.toggle("hidden", isHost);
    const hasBots = room.players.some((p) => p.isBot);
    btnClearBots.classList.toggle("hidden", !hasBots);
  } else if (room.status === "playing") {
    lobbyPanel.classList.add("hidden");
    playBar.classList.remove("hidden");
    modalResult.classList.add("hidden");
    btnReveal.classList.toggle("hidden", !isHost);
    if (selfPlayer) {
      selfRemaining.textContent = `剩 ${selfPlayer.remainingCount} / ${room.deck.cards.length} 张`;
      updateCooldownUI(selfPlayer.cooldownMs || 0);
    }
    if (prevStatus !== "playing") {
      scene3d.setViewPreset("default");
      setActiveViewBtn("default");
    }
  } else if (room.status === "finished") {
    lobbyPanel.classList.add("hidden");
    playBar.classList.add("hidden");
    modalGuess.classList.add("hidden");
    renderResultModal(room, isHost);
    modalResult.classList.remove("hidden");
  }

  if (room.lastEvent?.text && room.lastEvent.text !== prevEventText) {
    showToast(room.lastEvent.text);
  }
}

function updateCooldownUI(ms) {
  clearInterval(state.cooldownTimer);
  if (ms <= 0) {
    btnGuess.disabled = false;
    btnGuess.textContent = "我要猜牌";
    return;
  }
  state.cooldownEnd = Date.now() + ms;
  const tick = () => {
    const left = Math.ceil((state.cooldownEnd - Date.now()) / 1000);
    if (left <= 0) {
      clearInterval(state.cooldownTimer);
      btnGuess.disabled = false;
      btnGuess.textContent = "我要猜牌";
    } else {
      btnGuess.disabled = true;
      btnGuess.textContent = `冷却 ${left}s`;
    }
  };
  tick();
  state.cooldownTimer = setInterval(tick, 250);
}

function openGuessModal() {
  const room = state.room;
  if (!room || room.status !== "playing") return;
  const selfPlayer = room.players.find((p) => p.id === state.selfId);
  const flippedSet = new Set(selfPlayer?.flippedIds || []);

  // 未翻倒的牌排前面，已翻倒的排后面并变淡
  const sorted = [...room.deck.cards].sort((a, b) => {
    const fa = flippedSet.has(a.id) ? 1 : 0;
    const fb = flippedSet.has(b.id) ? 1 : 0;
    return fa - fb;
  });

  guessGrid.innerHTML = "";
  sorted.forEach((card) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "guess-item" + (flippedSet.has(card.id) ? " is-flipped" : "");
    const thumbHtml = card.image
      ? `<img src="${card.image}" alt="" />`
      : escapeHtml(card.emoji || "🎴");
    btn.innerHTML = `
      <div class="guess-thumb" style="background:${card.accent || "#F5EFE6"}">${thumbHtml}</div>
      <div class="guess-label">${escapeHtml(card.label)}</div>
    `;
    btn.addEventListener("click", () => {
      modalGuess.classList.add("hidden");
      net.send({ type: "guess_card", cardId: card.id });
    });
    guessGrid.appendChild(btn);
  });

  modalGuess.classList.remove("hidden");
}

function renderResultModal(room, isHost) {
  const cardMap = new Map(room.deck.cards.map((c) => [c.id, c]));
  const winner = room.players.find((p) => p.id === room.winnerId);
  resultTitle.textContent = winner ? `🏆 ${winner.name} 猜中获胜！` : "本局额头牌揭晓";

  resultList.innerHTML = "";
  room.players.forEach((p) => {
    const card = cardMap.get(p.cardId);
    const isWin = p.id === room.winnerId;
    const isSelf = p.id === state.selfId;
    const row = document.createElement("div");
    row.className = "result-row" + (isWin ? " is-winner" : "");
    row.innerHTML = `
      <div class="result-player">
        <span class="player-dot" style="background:${p.color}"></span>
        <span>${escapeHtml(p.name)}${isSelf ? " (我)" : ""}</span>
        <span class="muted" style="font-size:12px;font-weight:500">${p.score} 分</span>
      </div>
      <div class="result-card-pill">
        <span>${card ? escapeHtml(card.emoji || "🎴") : "❓"}</span>
        <span>${card ? escapeHtml(card.label) : "未发牌"}</span>
      </div>
    `;
    resultList.appendChild(row);
  });

  resultHostActions.classList.toggle("hidden", !isHost);
  resultGuestTip.classList.toggle("hidden", isHost);
}

// 自定义卡组编辑器逻辑
function renderCustomDraft() {
  customCount.textContent = `${state.draftCards.length} 张`;
  customCardList.innerHTML = "";
  state.draftCards.forEach((c, idx) => {
    const item = document.createElement("div");
    item.className = "custom-item";
    const imgPart = c.image ? `<img src="${c.image}" alt="" />` : `<span>${escapeHtml(c.emoji || "🎴")}</span>`;
    item.innerHTML = `
      <div class="custom-item-main">${imgPart}<span>${escapeHtml(c.label)}</span></div>
      <button type="button" class="icon-btn" title="删除">✕</button>
    `;
    item.querySelector("button").addEventListener("click", () => {
      state.draftCards.splice(idx, 1);
      renderCustomDraft();
    });
    customCardList.appendChild(item);
  });
}

function setActiveViewBtn(view) {
  document.querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// 事件绑定
function bindEvents() {
  $("btn-create").addEventListener("click", () => {
    const name = inputName.value.trim() || "房主";
    localStorage.setItem("stuck_on_me_name", name);
    net.connect();
    net.send({
      type: "create_room",
      name,
      color: state.selectedColor,
      deck: BUILTIN_DECKS[0],
    });
  });

  $("btn-join").addEventListener("click", () => {
    const code = inputCode.value.trim().toUpperCase();
    if (!code) {
      showToast("请先输入房间码");
      return;
    }
    const name = inputName.value.trim() || "玩家";
    localStorage.setItem("stuck_on_me_name", name);
    net.connect();
    net.send({
      type: "join_room",
      code,
      name,
      color: state.selectedColor,
    });
  });

  $("btn-copy-link").addEventListener("click", async () => {
    if (!state.room) return;
    const shareUrl = `${location.origin}${location.pathname}?room=${state.room.code}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(`已复制邀请链接（房间 ${state.room.code}）`);
    } catch {
      showToast(`房间码：${state.room.code}`);
    }
  });

  $("btn-mute").addEventListener("click", (e) => {
    scene3d.sound.muted = !scene3d.sound.muted;
    e.currentTarget.textContent = scene3d.sound.muted ? "🔇" : "🔊";
  });

  $("btn-leave").addEventListener("click", () => {
    location.href = location.pathname;
  });

  selectDeck.addEventListener("change", () => {
    const found = getAllDecks().find((d) => d.id === selectDeck.value);
    if (found) {
      net.send({ type: "set_deck", deck: found });
    }
  });

  $("btn-add-bot").addEventListener("click", () => net.send({ type: "add_bot" }));
  btnClearBots.addEventListener("click", () => net.send({ type: "remove_bots" }));
  $("btn-start").addEventListener("click", () => net.send({ type: "start_game" }));

  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.view;
      setActiveViewBtn(view);
      scene3d.setViewPreset(view);
    });
  });

  bindDoubleConfirm($("btn-reset-flips"), "确认立起?", () => {
    net.send({ type: "reset_flips" });
  });

  document.querySelectorAll(".emote-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      net.send({ type: "emote", kind: btn.dataset.emote });
    });
  });

  btnGuess.addEventListener("click", openGuessModal);
  bindDoubleConfirm(btnReveal, "确认揭晓?", () => {
    net.send({ type: "reveal_round" });
  });
  $("btn-next-round").addEventListener("click", () => net.send({ type: "start_game" }));
  $("btn-back-lobby").addEventListener("click", () => net.send({ type: "back_to_lobby" }));

  // 弹窗关闭
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $(btn.dataset.close).classList.add("hidden");
    });
  });

  // 自定义卡组编辑器
  $("btn-open-custom").addEventListener("click", () => {
    state.draftCards = [];
    customDeckName.value = "";
    customBulkText.value = "";
    customImageInput.value = "";
    renderCustomDraft();
    modalCustom.classList.remove("hidden");
  });

  $("btn-add-text-cards").addEventListener("click", () => {
    const lines = customBulkText.value
      .split(/[\n,，]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const accents = ["#FBEAE2", "#E8F1FA", "#EAF5EC", "#F9EAF0", "#FBF3E0", "#EFEBF9"];
    lines.forEach((label) => {
      if (state.draftCards.length >= 40) return;
      state.draftCards.push({
        id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: label.slice(0, 18),
        emoji: "🏷️",
        accent: accents[state.draftCards.length % accents.length],
      });
    });
    customBulkText.value = "";
    renderCustomDraft();
  });

  customImageInput.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      if (state.draftCards.length >= 40) break;
      try {
        const dataUrl = await compressImageFile(file);
        const baseName = file.name.replace(/\.[^.]+$/, "").slice(0, 18) || "图片牌";
        state.draftCards.push({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: baseName,
          emoji: "",
          image: dataUrl,
          accent: "#F5EFE6",
        });
      } catch {
        showToast(`图片 ${file.name} 处理失败`);
      }
    }
    customImageInput.value = "";
    renderCustomDraft();
  });

  $("btn-save-custom").addEventListener("click", () => {
    const name = customDeckName.value.trim() || "我的自定义卡组";
    if (state.draftCards.length < 4) {
      showToast("自定义卡组至少需要 4 张卡牌");
      return;
    }
    const newDeck = {
      id: `custom_${Date.now().toString(36)}`,
      name: name.slice(0, 24),
      builtin: false,
      cards: state.draftCards.slice(0, 40),
    };
    const existing = loadCustomDecks();
    existing.push(newDeck);
    saveCustomDecks(existing);
    modalCustom.classList.add("hidden");
    net.send({ type: "set_deck", deck: newDeck });
  });
}

initEntryUI();
bindEvents();
