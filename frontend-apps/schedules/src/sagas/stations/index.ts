import { delay, put, select, takeLatest } from 'redux-saga/effects';
import type { PayloadAction } from '@reduxjs/toolkit';
import type { ExtendedWebSocket } from '../../types/websocket';
import { isStation, readStation, saveStation } from '../../helpers/savedStation';
import { setIsOpen } from '../../redux/websocket/reducer';
import { stationsSelector } from '../../redux/stations/selectors';
import {
    getNearestStations,
    getStationDepartures,
    getStations,
    minQueryLength,
    nearestStationReceived,
    requestFailed,
} from '../../redux/stations/reducer';

function* onConnection({ payload: connected }: PayloadAction<boolean>) {
    if (!connected) return;

    const { query, selectedStation }: ReturnType<typeof stationsSelector> = yield select(stationsSelector);
    // Even a short or cleared query takes precedence over a previously saved stop.
    if (query !== null) {
        yield put(getStations(query));
    } else {
        const station = selectedStation ?? readStation();
        if (station) yield put(getStationDepartures(station));
    }
}

function* onNearestStation({ payload: response }: ReturnType<typeof nearestStationReceived>) {
    const { fetching, selectedStation }: ReturnType<typeof stationsSelector> = yield select(stationsSelector);
    if (!fetching || selectedStation) return;

    if (response.error || !isStation(response.payload)) {
        yield put(requestFailed(response.error ?? 'nearbyStationError'));
    } else {
        yield put(getStationDepartures(response.payload));
    }
}

type Request = ReturnType<typeof getStations | typeof getNearestStations | typeof getStationDepartures>;

function* sendRequest(socket: ExtendedWebSocket, action: Request) {
    try {
        if (getStations.match(action)) {
            const query = action.payload.trim();
            saveStation(null);
            if (query.length < minQueryLength) return;
            yield delay(300);
            socket.sendEvent('searchStations', { query });
        } else if (getNearestStations.match(action)) {
            saveStation(null);
            socket.sendEvent('getNearestStation', action.payload);
        } else {
            saveStation(action.payload);
            socket.sendEvent('getStationDepartures', { id: action.payload.id });
        }
        // A server can keep a socket open without answering a request.
        yield delay(15_000);
    } catch {
        // A socket may close between an interaction and the send.
    }
    yield put(requestFailed('unavailable'));
}

export default function* stationsSaga(socket: ExtendedWebSocket) {
    yield takeLatest(setIsOpen.type, onConnection);
    yield takeLatest(nearestStationReceived.type, onNearestStation);
    yield takeLatest([getStations.type, getNearestStations.type, getStationDepartures.type], sendRequest, socket);
}
