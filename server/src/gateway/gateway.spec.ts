import type { ExtendedWebSocket } from '../types/websocket';
import type { TransitService } from '../transit/transit.service';
import { Gateway } from './gateway';

function setup() {
    const station = { id: 'place_1', label: 'Masséna' };
    const timetable = {
        has: (id: string) => id === station.id,
        search: jest.fn().mockReturnValue([station]),
        nearest: jest.fn().mockReturnValue(station),
        departures: jest.fn().mockReturnValue({}),
    };
    const transit = {
        schedule: jest.fn().mockResolvedValue({ timetable, updatedAt: '2026-01-01' }),
        predictions: jest.fn().mockResolvedValue(undefined),
    };
    return {
        station,
        timetable,
        transit,
        gateway: new Gateway(transit as unknown as TransitService),
        client: {} as ExtendedWebSocket,
    };
}

it('rejects invalid stops, searches and coordinates without fetching', async () => {
    const { gateway, client, transit } = setup();
    await gateway.onGetStationDepartures({ id: '' }, client);
    await gateway.onSearchStations({ query: 'a'.repeat(101) }, client);
    await gateway.onGetNearestStation(NaN, 0, client);
    await gateway.onGetNearestStation(45, 181, client);
    expect(transit.schedule).not.toHaveBeenCalled();
    expect(client.lastRequest).toBeUndefined();
});

it('searches and refreshes a stop using the same GTFS ID returned by proximity', async () => {
    const { gateway, client, transit, station, timetable } = setup();
    expect((await gateway.onSearchStations({ query: 'massena' }, client)).payload?.stations).toEqual([station]);
    expect((await gateway.onGetNearestStation(43.7, 7.27, client)).payload).toEqual(station);
    await gateway.onGetStationDepartures({ id: 'missing' }, client);
    expect(transit.predictions).not.toHaveBeenCalled();
    expect((await gateway.onGetStationDepartures({ id: station.id }, client)).stationId).toBe(station.id);
    expect(timetable.departures).toHaveBeenCalledWith(station.id, expect.any(Number), undefined);
    expect(client.lastRequest?.body).toEqual({ id: station.id });
    await gateway.onSearchStations({ query: 'new' }, client);
    expect(client.lastRequest).toBeUndefined();
});

it('distinguishes upstream failure from an empty search', async () => {
    const { gateway, client, transit } = setup();
    transit.schedule.mockRejectedValue(new Error('offline'));
    expect((await gateway.onSearchStations({ query: 'massena' }, client)).error).toBe('unavailable');
    expect((await gateway.onGetNearestStation(43, 7, client)).error).toBe('unavailable');
    expect((await gateway.onGetStationDepartures({ id: 'place_1' }, client)).error).toBe('unavailable');
});

it('refreshes departures even when a heartbeat is waiting for its pong', async () => {
    jest.useFakeTimers();
    const { gateway, client, station, timetable } = setup();
    Object.assign(client, { readyState: 1, OPEN: 1, send: jest.fn(), terminate: jest.fn() });
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
        gateway.afterInit();
        gateway.handleConnection(client);
        await gateway.onGetStationDepartures({ id: station.id }, client);
        for (let i = 0; i < 6; i++) {
            await jest.advanceTimersByTimeAsync(10_000);
            gateway.onPong(client);
        }
        expect(timetable.departures).toHaveBeenCalledTimes(2);
    } finally {
        gateway.onModuleDestroy();
        log.mockRestore();
        jest.useRealTimers();
    }
});
