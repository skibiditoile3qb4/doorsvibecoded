// Thin WebSocket client with typed-by-convention message routing.
// Messages are JSON objects shaped { type: string, ...payload }.

export type NetStatus = 'offline' | 'connecting' | 'online' | 'error';
type Handler = (msg: any) => void; // eslint-disable-line @typescript-eslint/no-explicit-any

export class NetClient {
  private ws: WebSocket | null = null;
  private handlers = new Map<string, Set<Handler>>();
  private statusListeners = new Set<(status: NetStatus, error: string | null) => void>();
  public status: NetStatus = 'offline';
  public error: string | null = null;

  public get isOpen(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  public connect(url: string): void {
    this.close();
    const trimmed = url.trim();
    if (!trimmed || trimmed.includes('YOUR-SERVER-URL')) {
      this.setStatus('error', 'Enter your server URL first (the placeholder is not a real server).');
      return;
    }
    if (!/^wss?:\/\//i.test(trimmed)) {
      this.setStatus('error', 'Server URL must start with ws:// or wss://');
      return;
    }

    this.setStatus('connecting', null);
    let ws: WebSocket;
    try {
      ws = new WebSocket(trimmed);
    } catch {
      this.setStatus('error', 'Could not open that URL.');
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.setStatus('online', null);
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg: { type?: string } | null = null;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg && typeof msg.type === 'string') this.emit(msg.type, msg);
    };
    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.setStatus('error', 'Could not reach the server. Check the URL and that it is running.');
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.setStatus('offline', this.status === 'error' ? this.error : null);
      this.emit('disconnected', {});
    };
  }

  public send(type: string, payload: Record<string, unknown> = {}): boolean {
    if (!this.isOpen || !this.ws) return false;
    this.ws.send(JSON.stringify({ type, ...payload }));
    return true;
  }

  public on(type: string, handler: Handler): () => void {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(handler);
    return () => this.handlers.get(type)?.delete(handler);
  }

  public onStatus(fn: (status: NetStatus, error: string | null) => void): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  public close(): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    this.setStatus('offline', null);
  }

  private emit(type: string, msg: unknown): void {
    this.handlers.get(type)?.forEach((fn) => fn(msg));
  }

  private setStatus(status: NetStatus, error: string | null): void {
    this.status = status;
    this.error = error;
    this.statusListeners.forEach((fn) => fn(status, error));
  }
}
