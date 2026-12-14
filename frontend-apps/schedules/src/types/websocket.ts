export interface ExtendedWebSocket extends WebSocket {
    sendEvent: (event: string, data?: unknown) => void;
}
