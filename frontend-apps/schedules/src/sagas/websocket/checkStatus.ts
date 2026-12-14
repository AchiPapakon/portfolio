import { delay, put } from 'redux-saga/effects';
import type { ExtendedWebSocket } from '../../types/websocket';
import { websocketRestart } from '../../redux/websocket/reducer';
import logger from '../../helpers/Logger';

export default function* checkStatus(socket: ExtendedWebSocket) {
    while (socket.readyState !== socket.CLOSED) {
        yield delay(1_000);
    }
    logger.info('Closed! Reconnecting...');
    yield delay(2_000);
    yield put(websocketRestart());
}
