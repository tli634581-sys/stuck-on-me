// WebSocket 联机客户端封装

export class NetClient {
  constructor(handlers) {
    this.handlers = handlers;
    this.ws = null;
    this.pingTimer = null;
    this.queue = [];
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener("open", () => {
      this.handlers.onStatus?.("connected");
      while (this.queue.length > 0) {
        ws.send(JSON.stringify(this.queue.shift()));
      }
      this.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 25000);
    });

    ws.addEventListener("message", (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type === "pong") return;
      this.handlers.onMessage?.(msg);
    });

    ws.addEventListener("close", () => {
      clearInterval(this.pingTimer);
      this.handlers.onStatus?.("disconnected");
    });

    ws.addEventListener("error", () => {
      this.handlers.onStatus?.("error");
    });
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    } else {
      this.queue.push(payload);
      this.connect();
    }
  }
}
