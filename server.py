#!/usr/bin/env python3
"""
Stuck On Me — 零外部依赖的 HTTP + WebSocket 多人联机服务端（Python 3.9+ 标准库）
"""
import asyncio
import base64
import hashlib
import json
import mimetypes
import os
import random
import socket
import struct
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import unquote

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_WS_PAYLOAD = 2 * 1024 * 1024  # 2 MB（支持压缩后的自定义图片卡组）
MAX_PLAYERS = 8
GUESS_COOLDOWN_SEC = 5.0
PUBLIC_DIR = Path(__file__).resolve().parent / "public"

EXTRA_MIME = {
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
}

BOT_NAMES = ["小橘（假人）", "阿蓝（假人）", "团子（假人）", "豆沙（假人）", "抹茶（假人）"]
BOT_COLORS = ["#E8835C", "#5B8FB9", "#78A878", "#C87D9C", "#D6A84E", "#8A79B8"]


class WebSocketConn:
    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self.reader = reader
        self.writer = writer
        self.closed = False
        self._write_lock = asyncio.Lock()

    async def send_frame(self, opcode: int, payload: bytes) -> None:
        if self.closed:
            return
        header = bytearray([0x80 | opcode])
        length = len(payload)
        if length < 126:
            header.append(length)
        elif length < 65536:
            header.append(126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(127)
            header.extend(struct.pack("!Q", length))
        async with self._write_lock:
            if self.closed:
                return
            try:
                self.writer.write(bytes(header) + payload)
                await self.writer.drain()
            except (ConnectionError, OSError):
                self.closed = True

    async def send_json(self, obj: Dict[str, Any]) -> None:
        data = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        await self.send_frame(0x1, data)

    async def close(self, code: int = 1000) -> None:
        if self.closed:
            return
        try:
            await self.send_frame(0x8, struct.pack("!H", code))
        except Exception:
            pass
        self.closed = True
        try:
            self.writer.close()
            await self.writer.wait_closed()
        except Exception:
            pass

    async def recv_message(self) -> Optional[str]:
        fragments: List[bytes] = []
        message_opcode: Optional[int] = None

        while True:
            try:
                head = await self.reader.readexactly(2)
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                self.closed = True
                return None

            b1, b2 = head[0], head[1]
            fin = (b1 & 0x80) != 0
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            payload_len = b2 & 0x7F

            if payload_len == 126:
                ext = await self.reader.readexactly(2)
                payload_len = struct.unpack("!H", ext)[0]
            elif payload_len == 127:
                ext = await self.reader.readexactly(8)
                payload_len = struct.unpack("!Q", ext)[0]

            if payload_len > MAX_WS_PAYLOAD:
                await self.close(1009)
                return None

            mask_key = await self.reader.readexactly(4) if masked else b""
            payload = await self.reader.readexactly(payload_len) if payload_len > 0 else b""

            if masked and payload:
                payload = bytes(b ^ mask_key[i & 3] for i, b in enumerate(payload))

            if opcode == 0x8:  # Close
                await self.close(1000)
                return None
            if opcode == 0x9:  # Ping
                await self.send_frame(0xA, payload)
                continue
            if opcode == 0xA:  # Pong
                continue

            if opcode != 0x0:
                message_opcode = opcode
                fragments = [payload]
            else:
                if message_opcode is None:
                    await self.close(1002)
                    return None
                fragments.append(payload)

            total_size = sum(len(f) for f in fragments)
            if total_size > MAX_WS_PAYLOAD:
                await self.close(1009)
                return None

            if fin:
                full = b"".join(fragments)
                if message_opcode == 0x1:
                    return full.decode("utf-8", errors="replace")
                return None


class Player:
    def __init__(
        self,
        player_id: str,
        name: str,
        color: str,
        ws: Optional[WebSocketConn],
        is_bot: bool = False,
    ):
        self.id = player_id
        self.name = name
        self.color = color
        self.ws = ws
        self.is_bot = is_bot
        self.score = 0
        self.card_id: Optional[str] = None
        self.flipped_ids: List[str] = []
        self.cooldown_until: float = 0.0
        self.wrong_guesses: int = 0


class Room:
    def __init__(self, code: str, host_id: str, deck: Dict[str, Any]):
        self.code = code
        self.host_id = host_id
        self.deck = deck
        self.status = "lobby"  # lobby | playing | finished
        self.players: List[Player] = []
        self.round_number = 0
        self.winner_id: Optional[str] = None
        self.last_event: Optional[Dict[str, Any]] = None
        self.updated_at = time.time()

    def get_player(self, player_id: str) -> Optional[Player]:
        for p in self.players:
            if p.id == player_id:
                return p
        return None

    def human_players(self) -> List[Player]:
        return [p for p in self.players if not p.is_bot]

    def serialize_for(self, viewer_id: str) -> Dict[str, Any]:
        total_cards = len(self.deck.get("cards", []))
        now = time.time()
        players_payload = []
        for p in self.players:
            # 严格防偷看：游戏进行中绝不向本人下发自己的额头牌
            visible_card_id = p.card_id
            if self.status == "playing" and p.id == viewer_id:
                visible_card_id = None

            item: Dict[str, Any] = {
                "id": p.id,
                "name": p.name,
                "color": p.color,
                "isBot": p.is_bot,
                "score": p.score,
                "cardId": visible_card_id,
                "remainingCount": max(0, total_cards - len(p.flipped_ids)),
                "wrongGuesses": p.wrong_guesses,
                "cooldownMs": max(0, int((p.cooldown_until - now) * 1000)),
            }
            if p.id == viewer_id:
                item["flippedIds"] = list(p.flipped_ids)
            players_payload.append(item)

        return {
            "type": "room_state",
            "room": {
                "code": self.code,
                "hostId": self.host_id,
                "status": self.status,
                "roundNumber": self.round_number,
                "winnerId": self.winner_id,
                "deck": self.deck,
                "players": players_payload,
                "lastEvent": self.last_event,
            },
            "selfId": viewer_id,
        }


class GameServer:
    def __init__(self) -> None:
        self.rooms: Dict[str, Room] = {}
        self.conn_map: Dict[WebSocketConn, Tuple[str, str]] = {}  # ws -> (room_code, player_id)

    def _gen_room_code(self) -> str:
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        for _ in range(100):
            code = "".join(random.choice(alphabet) for _ in range(4))
            if code not in self.rooms:
                return code
        return uuid.uuid4().hex[:6].upper()

    @staticmethod
    def _sanitize_name(raw: Any, fallback: str = "玩家") -> str:
        name = str(raw or "").strip()
        if not name:
            name = fallback
        return name[:16]

    @staticmethod
    def _sanitize_color(raw: Any) -> str:
        color = str(raw or "#E8835C").strip()
        if len(color) == 7 and color.startswith("#"):
            return color
        return "#E8835C"

    @staticmethod
    def _validate_deck(deck: Any) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
        if not isinstance(deck, dict):
            return None, "卡组格式无效"
        name = str(deck.get("name", "")).strip()[:24] or "自定义卡组"
        raw_cards = deck.get("cards")
        if not isinstance(raw_cards, list) or len(raw_cards) < 4:
            return None, "卡组至少需要 4 张卡牌"
        if len(raw_cards) > 40:
            return None, "单套卡组最多支持 40 张卡牌"

        cards = []
        seen_ids = set()
        for idx, c in enumerate(raw_cards):
            if not isinstance(c, dict):
                continue
            cid = str(c.get("id") or f"c_{idx}").strip()[:40]
            if cid in seen_ids:
                cid = f"{cid}_{idx}"
            seen_ids.add(cid)
            label = str(c.get("label", "")).strip()[:18]
            if not label:
                continue
            card_item: Dict[str, Any] = {
                "id": cid,
                "label": label,
                "emoji": str(c.get("emoji", "")).strip()[:8],
                "accent": str(c.get("accent", "#F2E9DF")).strip()[:16],
            }
            img = c.get("image")
            if isinstance(img, str) and img.startswith("data:image/") and len(img) <= 180_000:
                card_item["image"] = img
            cards.append(card_item)

        if len(cards) < 4:
            return None, "有效卡牌不足 4 张"
        return {"id": str(deck.get("id") or "custom")[:40], "name": name, "cards": cards}, None

    async def broadcast_room(self, room: Room, extra_msg: Optional[Dict[str, Any]] = None) -> None:
        room.updated_at = time.time()
        tasks = []
        for p in room.players:
            if p.ws and not p.ws.closed:
                if extra_msg:
                    tasks.append(p.ws.send_json(extra_msg))
                tasks.append(p.ws.send_json(room.serialize_for(p.id)))
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    async def _detach_ws(self, ws: WebSocketConn) -> None:
        info = self.conn_map.pop(ws, None)
        if not info:
            return
        code, pid = info
        room = self.rooms.get(code)
        if not room:
            return
        leaving = room.get_player(pid)
        room.players = [p for p in room.players if p.id != pid]
        humans = room.human_players()
        if not humans:
            self.rooms.pop(code, None)
            return
        if room.host_id == pid:
            room.host_id = humans[0].id
        if leaving:
            room.last_event = {"kind": "system", "text": f"{leaving.name} 离开了房间"}
        await self.broadcast_room(room)

    async def handle_ws_message(self, ws: WebSocketConn, raw: str) -> None:
        try:
            msg = json.loads(raw)
        except json.JSONDecodeError:
            await ws.send_json({"type": "error", "message": "消息格式错误"})
            return

        if not isinstance(msg, dict):
            return

        mtype = msg.get("type")
        if mtype == "ping":
            await ws.send_json({"type": "pong"})
            return

        if mtype == "create_room":
            await self._detach_ws(ws)
            deck, err = self._validate_deck(msg.get("deck"))
            if err or not deck:
                await ws.send_json({"type": "error", "message": err or "卡组无效"})
                return
            code = self._gen_room_code()
            pid = uuid.uuid4().hex[:10]
            player = Player(
                pid,
                self._sanitize_name(msg.get("name"), "房主"),
                self._sanitize_color(msg.get("color")),
                ws,
            )
            room = Room(code, pid, deck)
            room.players.append(player)
            room.last_event = {"kind": "system", "text": f"{player.name} 创建了房间 {code}"}
            self.rooms[code] = room
            self.conn_map[ws] = (code, pid)
            await self.broadcast_room(room)
            return

        if mtype == "join_room":
            await self._detach_ws(ws)
            code = str(msg.get("code", "")).strip().upper()
            room = self.rooms.get(code)
            if not room:
                await ws.send_json({"type": "error", "message": f"未找到房间 {code}"})
                return
            if len(room.players) >= MAX_PLAYERS:
                await ws.send_json({"type": "error", "message": "房间已满（最多 8 人）"})
                return
            pid = uuid.uuid4().hex[:10]
            player = Player(
                pid,
                self._sanitize_name(msg.get("name"), f"玩家{len(room.players) + 1}"),
                self._sanitize_color(msg.get("color")),
                ws,
            )
            # 若中途加入正在进行中的对局，分配一张剩余牌让其立刻可参与
            if room.status == "playing":
                used = {p.card_id for p in room.players if p.card_id}
                pool = [c["id"] for c in room.deck["cards"] if c["id"] not in used]
                if not pool:
                    pool = [c["id"] for c in room.deck["cards"]]
                player.card_id = random.choice(pool)
            room.players.append(player)
            room.last_event = {"kind": "system", "text": f"{player.name} 加入了房间"}
            self.conn_map[ws] = (code, pid)
            await self.broadcast_room(room)
            return

        info = self.conn_map.get(ws)
        if not info:
            await ws.send_json({"type": "error", "message": "请先创建或加入房间"})
            return
        code, pid = info
        room = self.rooms.get(code)
        if not room:
            await ws.send_json({"type": "error", "message": "房间已关闭"})
            return
        player = room.get_player(pid)
        if not player:
            return

        if mtype == "update_profile":
            player.name = self._sanitize_name(msg.get("name"), player.name)
            player.color = self._sanitize_color(msg.get("color"))
            await self.broadcast_room(room)
            return

        if mtype == "set_deck":
            if room.host_id != pid:
                await ws.send_json({"type": "error", "message": "只有房主可以更换卡组"})
                return
            if room.status == "playing":
                await ws.send_json({"type": "error", "message": "对局中无法更换卡组"})
                return
            deck, err = self._validate_deck(msg.get("deck"))
            if err or not deck:
                await ws.send_json({"type": "error", "message": err or "卡组无效"})
                return
            room.deck = deck
            room.last_event = {"kind": "system", "text": f"卡组已切换为「{deck['name']}」({len(deck['cards'])}张)"}
            await self.broadcast_room(room)
            return

        if mtype == "add_bot":
            if room.host_id != pid:
                await ws.send_json({"type": "error", "message": "只有房主可以添加测试假人"})
                return
            if room.status == "playing":
                await ws.send_json({"type": "error", "message": "对局中无法添加假人"})
                return
            if len(room.players) >= MAX_PLAYERS:
                await ws.send_json({"type": "error", "message": "房间已满（最多 8 人）"})
                return
            bot_idx = len([p for p in room.players if p.is_bot])
            bot_name = BOT_NAMES[bot_idx % len(BOT_NAMES)]
            used_colors = {p.color.upper() for p in room.players}
            avail_colors = [c for c in BOT_COLORS if c.upper() not in used_colors]
            bot_color = avail_colors[0] if avail_colors else BOT_COLORS[bot_idx % len(BOT_COLORS)]
            bot = Player(f"bot_{uuid.uuid4().hex[:6]}", bot_name, bot_color, None, is_bot=True)
            room.players.append(bot)
            room.last_event = {"kind": "system", "text": f"已添加 {bot_name}（仅用于单人预览）"}
            await self.broadcast_room(room)
            return

        if mtype == "remove_bots":
            if room.host_id != pid:
                await ws.send_json({"type": "error", "message": "只有房主可以移除测试假人"})
                return
            if room.status == "playing":
                await ws.send_json({"type": "error", "message": "对局中无法移除假人"})
                return
            room.players = [p for p in room.players if not p.is_bot]
            room.last_event = {"kind": "system", "text": "已清空测试假人"}
            await self.broadcast_room(room)
            return

        if mtype == "start_game":
            if room.host_id != pid:
                await ws.send_json({"type": "error", "message": "只有房主可以开始对局"})
                return
            if len(room.players) < 2:
                await ws.send_json({"type": "error", "message": "至少需要 2 人才能开局（单人体验可先添加测试假人）"})
                return
            cards = room.deck["cards"]
            if len(cards) < len(room.players):
                await ws.send_json({"type": "error", "message": "卡牌数量少于玩家人数，请换一套更大的卡组"})
                return
            chosen = random.sample(cards, len(room.players))
            room.status = "playing"
            room.round_number += 1
            room.winner_id = None
            for p, c in zip(room.players, chosen):
                p.card_id = c["id"]
                p.flipped_ids = []
                p.cooldown_until = 0.0
                p.wrong_guesses = 0
            room.last_event = {"kind": "start", "text": f"第 {room.round_number} 局开始！每人额头已贴牌"}
            await self.broadcast_room(room)
            return

        if mtype == "flip_card":
            if room.status != "playing":
                return
            cid = str(msg.get("cardId", ""))
            valid_ids = {c["id"] for c in room.deck["cards"]}
            if cid not in valid_ids:
                return
            flipped = bool(msg.get("flipped"))
            if flipped and cid not in player.flipped_ids:
                player.flipped_ids.append(cid)
            elif not flipped and cid in player.flipped_ids:
                player.flipped_ids.remove(cid)
            await self.broadcast_room(room)
            return

        if mtype == "reset_flips":
            if room.status != "playing":
                return
            player.flipped_ids = []
            await self.broadcast_room(room)
            return

        if mtype == "guess_card":
            if room.status != "playing":
                return
            now = time.time()
            if now < player.cooldown_until:
                wait = max(1, int(player.cooldown_until - now + 0.99))
                await ws.send_json({"type": "error", "message": f"猜错冷却中，请 {wait} 秒后再猜"})
                return
            cid = str(msg.get("cardId", ""))
            card_obj = next((c for c in room.deck["cards"] if c["id"] == cid), None)
            if not card_obj:
                await ws.send_json({"type": "error", "message": "无效的卡牌选择"})
                return

            if cid == player.card_id:
                player.score += 1
                room.status = "finished"
                room.winner_id = player.id
                room.last_event = {
                    "kind": "win",
                    "playerId": player.id,
                    "text": f"{player.name} 猜中了【{card_obj['label']}】，本局获胜！",
                }
                await self.broadcast_room(
                    room,
                    {
                        "type": "guess_result",
                        "correct": True,
                        "playerId": player.id,
                        "playerName": player.name,
                        "cardLabel": card_obj["label"],
                    },
                )
            else:
                player.wrong_guesses += 1
                player.cooldown_until = now + GUESS_COOLDOWN_SEC
                # 猜错了的牌顺手帮自己翻倒排除
                if cid not in player.flipped_ids:
                    player.flipped_ids.append(cid)
                room.last_event = {
                    "kind": "wrong",
                    "playerId": player.id,
                    "text": f"{player.name} 猜了【{card_obj['label']}】，不对哦",
                }
                await self.broadcast_room(
                    room,
                    {
                        "type": "guess_result",
                        "correct": False,
                        "playerId": player.id,
                        "playerName": player.name,
                        "cardLabel": card_obj["label"],
                    },
                )
            return

        if mtype == "emote":
            kind = str(msg.get("kind", ""))
            allowed = {"ask": "✋ 我来问", "yes": "✅ 是", "no": "❌ 不是", "laugh": "😂 哈哈"}
            if kind not in allowed:
                return
            await self.broadcast_room(
                room,
                {
                    "type": "emote",
                    "playerId": player.id,
                    "playerName": player.name,
                    "kind": kind,
                    "label": allowed[kind],
                },
            )
            return

        if mtype == "reveal_round":
            if room.host_id != pid:
                await ws.send_json({"type": "error", "message": "只有房主可以揭晓本局"})
                return
            if room.status == "playing":
                room.status = "finished"
                room.winner_id = None
                room.last_event = {"kind": "reveal", "text": "房主已揭晓全场额头牌"}
                await self.broadcast_room(room)
            return

        if mtype == "back_to_lobby":
            if room.host_id != pid:
                await ws.send_json({"type": "error", "message": "只有房主可以返回大厅"})
                return
            room.status = "lobby"
            room.winner_id = None
            for p in room.players:
                p.card_id = None
                p.flipped_ids = []
                p.cooldown_until = 0.0
                p.wrong_guesses = 0
            room.last_event = {"kind": "system", "text": "已回到房间大厅"}
            await self.broadcast_room(room)
            return

    async def handle_client(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        try:
            raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=15.0)
        except Exception:
            writer.close()
            return

        header_text = raw_head.decode("iso-8859-1", errors="replace")
        lines = header_text.split("\r\n")
        if not lines:
            writer.close()
            return

        parts = lines[0].split(" ")
        if len(parts) < 2:
            writer.close()
            return
        method, raw_path = parts[0].upper(), parts[1]
        path_only = unquote(raw_path.split("?", 1)[0])

        headers: Dict[str, str] = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        # WebSocket Upgrade
        if headers.get("upgrade", "").lower() == "websocket" and path_only == "/ws":
            ws_key = headers.get("sec-websocket-key")
            if not ws_key:
                await self._send_http(writer, 400, "Bad Request", b"Missing Sec-WebSocket-Key")
                return
            accept = base64.b64encode(
                hashlib.sha1((ws_key + WS_GUID).encode("utf-8")).digest()
            ).decode("ascii")
            resp = (
                "HTTP/1.1 101 Switching Protocols\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
            )
            writer.write(resp.encode("ascii"))
            await writer.drain()

            ws = WebSocketConn(reader, writer)
            try:
                while not ws.closed:
                    msg = await ws.recv_message()
                    if msg is None:
                        break
                    await self.handle_ws_message(ws, msg)
            finally:
                await self._detach_ws(ws)
                await ws.close()
            return

        # HTTP Static Files
        if method not in ("GET", "HEAD"):
            await self._send_http(writer, 405, "Method Not Allowed", b"Method Not Allowed")
            return

        if path_only == "/health":
            await self._send_http(
                writer, 200, "OK", b'{"ok":true}', "application/json; charset=utf-8", method == "HEAD"
            )
            return

        rel = "index.html" if path_only == "/" else path_only.lstrip("/")
        target = (PUBLIC_DIR / rel).resolve()
        if not str(target).startswith(str(PUBLIC_DIR.resolve())) or not target.is_file():
            await self._send_http(writer, 404, "Not Found", b"Not Found")
            return

        ext = target.suffix.lower()
        ctype = EXTRA_MIME.get(ext) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        body = target.read_bytes()
        await self._send_http(writer, 200, "OK", body, ctype, method == "HEAD")

    @staticmethod
    async def _send_http(
        writer: asyncio.StreamWriter,
        status: int,
        reason: str,
        body: bytes,
        content_type: str = "text/plain; charset=utf-8",
        head_only: bool = False,
    ) -> None:
        resp_head = (
            f"HTTP/1.1 {status} {reason}\r\n"
            f"Content-Type: {content_type}\r\n"
            f"Content-Length: {len(body)}\r\n"
            "Cache-Control: no-cache\r\n"
            "Connection: close\r\n\r\n"
        ).encode("ascii")
        try:
            writer.write(resp_head if head_only else resp_head + body)
            await writer.drain()
        finally:
            writer.close()


def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


async def main() -> None:
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8788"))
    gs = GameServer()
    server = await asyncio.start_server(gs.handle_client, host, port)
    lan = get_lan_ip()
    print(f"Stuck On Me server running:")
    print(f"  Local: http://localhost:{port}")
    print(f"  LAN:   http://{lan}:{port}")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
