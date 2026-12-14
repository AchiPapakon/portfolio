import type { ExtendedWebSocket } from '../../types/websocket';

const initSocket = () => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = import.meta.env.VITE_REMOTE_HOST || `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(url) as ExtendedWebSocket;

    // Directly send a message
    ws.sendEvent = (event: string, data?: unknown) => {
        ws.send(JSON.stringify({ event, data }));
    };

    return ws;
};

export default initSocket;
