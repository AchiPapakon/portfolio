import { configureStore } from '@reduxjs/toolkit';
import createSagaMiddleware from 'redux-saga';
import { vi } from 'vitest';
import stations, { getNearestStations, getStationDepartures, getStations } from '../../redux/stations/reducer';
import websockets from '../../redux/websocket/reducer';
import type { ExtendedWebSocket } from '../../types/websocket';
import handleWebsocketConnection from '../websocket/handleWebsocketConnection';
import stationsSaga from './index';

const station = { id: 'stop:abc', label: 'Jean Médecin' };
const updatedAt = '2026-04-04T06:00:00Z';

function setup() {
    const saga = createSagaMiddleware();
    const store = configureStore({
        reducer: { stations, websockets },
        middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(saga),
    });
    const sendEvent = vi.fn();
    const socket = { sendEvent, close: vi.fn(), readyState: 1, OPEN: 1 } as unknown as ExtendedWebSocket;
    saga.run(stationsSaga, socket);
    saga.run(handleWebsocketConnection, socket);

    return {
        dispatch: store.dispatch,
        state: () => store.getState().stations,
        open: () => socket.onopen?.(new Event('open')),
        close: () => socket.onclose?.(new Event('close') as CloseEvent),
        receive: (message: unknown) =>
            socket.onmessage?.(new MessageEvent('message', { data: JSON.stringify(message) })),
        sendEvent,
    };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

it('discards obsolete numeric IDs and malformed saved stops without requesting departures', () => {
    const { open, sendEvent } = setup();
    vi.mocked(localStorage.getItem).mockReturnValueOnce('{"id":123,"label":"Old"}').mockReturnValueOnce('{');
    open();
    open();
    expect(localStorage.removeItem).toHaveBeenCalledWith('selectedStation');
    expect(sendEvent).not.toHaveBeenCalled();
});

it('preserves input typed before connecting, debounces searches and ignores late replies', async () => {
    const { dispatch, open, receive, state, sendEvent } = setup();
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(station));
    dispatch(getStations('Jean'));
    open();
    dispatch(getStations('Jean Méd'));
    await vi.advanceTimersByTimeAsync(350);
    expect(sendEvent).toHaveBeenCalledTimes(1);
    expect(sendEvent).toHaveBeenCalledWith('searchStations', { query: 'Jean Méd' });

    receive({ name: 'searchStationsResponse', payload: { query: 'Jean', stations: [station] } });
    expect(state().searching).toBe(true);
    receive({ name: 'searchStationsResponse', payload: { query: 'Jean Méd', stations: [] }, updatedAt });
    expect(state()).toMatchObject({ suggestions: [], searching: false, error: null, updatedAt });
    dispatch(getStations(''));
    receive({ name: 'searchStationsResponse', payload: { query: 'Jean Méd', stations: [station] } });
    expect(state().suggestions).toEqual([]);
});

it('distinguishes an unavailable service from no results and releases pending requests', async () => {
    const { dispatch, open, receive, state, close } = setup();
    open();
    dispatch(getStations('Jean'));
    await vi.advanceTimersByTimeAsync(350);
    receive({ name: 'searchStationsResponse', payload: { query: 'Jean', stations: [] }, error: 'unavailable' });
    expect(state()).toMatchObject({ searching: false, error: 'unavailable' });
    dispatch(getStationDepartures(station));
    await vi.advanceTimersByTimeAsync(16_000);
    expect(state()).toMatchObject({ fetching: false, error: 'unavailable' });
    dispatch(getNearestStations({ lat: 43.7, lon: 7.26 }));
    close();
    expect(state()).toMatchObject({ fetching: false, error: 'unavailable' });
});

it('restores a stop, rejects stale departures and applies the next automatic update after failure', () => {
    const { open, receive, state, sendEvent } = setup();
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(station));
    open();
    expect(sendEvent).toHaveBeenCalledWith('getStationDepartures', { id: station.id });
    receive({ name: 'getStationDeparturesResponse', stationId: 'old', payload: {} });
    expect(state().fetching).toBe(true);
    receive({ name: 'getStationDeparturesResponse', stationId: station.id, error: 'unavailable' });
    expect(state()).toMatchObject({ fetching: false, error: 'unavailable' });
    receive({ name: 'getStationDeparturesResponse', stationId: station.id, payload: {}, updatedAt });
    expect(state()).toMatchObject({ error: null, stationDetails: {}, updatedAt });
});

it('handles nearby searches with no result and follows a match with a departure request', () => {
    const { dispatch, open, receive, state, sendEvent } = setup();
    open();
    const coords = { lat: 43.7, lon: 7.26 };
    dispatch(getNearestStations(coords));
    expect(sendEvent).toHaveBeenCalledWith('getNearestStation', coords);
    receive({ name: 'getNearestStationResponse', updatedAt });
    expect(state()).toMatchObject({ error: 'nearbyStationError', fetching: false, updatedAt });
    dispatch(getNearestStations(coords));
    receive({ name: 'getNearestStationResponse', payload: station });
    expect(sendEvent).toHaveBeenCalledWith('getStationDepartures', { id: station.id });
    expect(state()).toMatchObject({ selectedStation: station, fetching: true, error: null });
    expect(localStorage.setItem).toHaveBeenCalledWith('selectedStation', JSON.stringify(station));
});

it('answers heartbeats and clears stale departures when the gateway goes silent', async () => {
    const { dispatch, open, receive, state, sendEvent } = setup();
    open();
    dispatch(getStationDepartures(station));
    receive({ name: 'getStationDeparturesResponse', stationId: station.id, payload: { Bus: {} } });
    await vi.advanceTimersByTimeAsync(10_000);
    receive({ name: 'ping' });
    expect(sendEvent).toHaveBeenCalledWith('pong');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state().stationDetails).toEqual({ Bus: {} });
    await vi.advanceTimersByTimeAsync(6_000);
    expect(state()).toMatchObject({ stationDetails: {}, error: 'unavailable' });
});
