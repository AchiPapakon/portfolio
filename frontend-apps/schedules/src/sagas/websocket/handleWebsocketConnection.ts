import { buffers, END, eventChannel, type AnyAction } from 'redux-saga';
import { put, take } from 'redux-saga/effects';
import type {
    GetNearestStationResponse,
    GetStationDeparturesResponse,
    SearchStationsResponse,
    WebSocketMessage,
} from 'types/gateway';
import type { ExtendedWebSocket } from '../../types/websocket';
import { setIsOpen } from '../../redux/websocket/reducer';
import { nearestStationReceived, requestFailed, setStationDetails, setStations } from '../../redux/stations/reducer';
import logger from '../../helpers/Logger';

const websocketConnection = (socket: ExtendedWebSocket) =>
    eventChannel<AnyAction>((emit) => {
        const ws = socket;
        // The gateway pings every 10 seconds. A silent socket can leave stale departures onscreen.
        const expire = () => emit(END);
        let watchdog = setTimeout(expire, 35_000);
        ws.onopen = () => emit(setIsOpen(true));
        ws.onmessage = ({ data }) => {
            clearTimeout(watchdog);
            watchdog = setTimeout(expire, 35_000);
            try {
                const message = JSON.parse(data) as WebSocketMessage;
                switch (message.name) {
                    case 'searchStationsResponse':
                        emit(setStations(message as SearchStationsResponse));
                        break;
                    case 'getStationDeparturesResponse':
                        emit(setStationDetails(message as GetStationDeparturesResponse));
                        break;
                    case 'getNearestStationResponse':
                        emit(nearestStationReceived(message as GetNearestStationResponse));
                        break;
                    case 'ping':
                        ws.sendEvent('pong');
                        break;
                    default:
                        logger.debug('Ignored an unknown socket event.');
                }
            } catch {
                emit(requestFailed('unavailable'));
            }
        };
        ws.onclose = () => emit(END);

        return () => {
            clearTimeout(watchdog);
            ws.onopen = null;
            ws.onmessage = null;
            ws.onclose = null;
        };
    }, buffers.expanding());

export default function* handleWebsocketConnection(socket: ExtendedWebSocket) {
    const channel = websocketConnection(socket);
    try {
        while (true) {
            const action: AnyAction = yield take(channel);
            yield put(action);
        }
    } finally {
        channel.close();
        yield put(setIsOpen(false));
        if (socket.readyState === socket.OPEN || socket.readyState === socket.CONNECTING) socket.close();
    }
}
