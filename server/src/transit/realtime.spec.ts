import { transit_realtime as gtfs } from 'gtfs-realtime-bindings';
import { decodeRealtime } from './realtime';

const now = Date.UTC(2026, 11, 14, 14, 38, 30);
const scheduled = Date.UTC(2026, 11, 14, 14, 45);
const day = 86_400_000;
const trip = { tripId: 'T1' };
const stop = { stopSequence: 10, stopId: '2522' };
const predicted = { ...stop, departure: { time: 1797259204 } };
const tripStatus = gtfs.TripDescriptor.ScheduleRelationship;
const stopStatus = gtfs.TripUpdate.StopTimeUpdate.ScheduleRelationship;

function feed(...updates: gtfs.ITripUpdate[]) {
    return gtfs.FeedMessage.encode({
        header: { gtfsRealtimeVersion: '2.0', timestamp: now / 1000 },
        entity: updates.map((tripUpdate, id) => ({ id: String(id), tripUpdate })),
    }).finish();
}

it('matches a fresh undated departure to the right stop, visit and service day', () => {
    const lookup = decodeRealtime(feed({ trip, stopTimeUpdate: [predicted] }), now);
    expect(lookup('T1', '20261214', '2522', 10, scheduled)).toBe(1797259204000);
    expect(lookup('T1', '20261214', '2522', 20, scheduled)).toBeUndefined();
    expect(lookup('T1', '20261214', '2514', 10, scheduled)).toBeUndefined();
    expect(lookup('T1', '20261215', '2522', 10, scheduled + day)).toBeUndefined();
});

it('ignores a stale feed and stale trip updates within a fresh feed', () => {
    const update = { trip, stopTimeUpdate: [predicted] };
    const cachedFeed = decodeRealtime(feed(update), now);
    const staleTrip = decodeRealtime(feed({ ...update, timestamp: now / 1000 - 91 }), now);
    expect(cachedFeed('T1', '20261214', '2522', 10, scheduled, now + 90_000)).toBe(1797259204000);
    expect(cachedFeed('T1', '20261214', '2522', 10, scheduled, now + 91_000)).toBeUndefined();
    expect(staleTrip('T1', '20261214', '2522', 10, scheduled)).toBeUndefined();
});

it('distinguishes explicit delays from missing data and respects stop exceptions', () => {
    const stopTimeUpdate = [
        { stopSequence: 10, departure: { delay: -10 } },
        { stopId: 'B', departure: { delay: 0 } },
        { stopId: 'C', departure: {} },
        { stopId: 'D', scheduleRelationship: stopStatus.SKIPPED },
        { stopId: 'E', scheduleRelationship: stopStatus.NO_DATA, departure: { delay: 30 } },
    ];
    const lookup = decodeRealtime(feed({ trip, stopTimeUpdate }), now);
    expect(lookup('T1', '20261214', 'A', 10, scheduled)).toBe(scheduled - 10_000);
    expect(lookup('T1', '20261214', 'B', 11, scheduled)).toBe(scheduled);
    expect(lookup('T1', '20261214', 'C', 12, scheduled)).toBeUndefined();
    expect(lookup('T1', '20261214', 'D', 13, scheduled)).toBeNull();
    expect(lookup('T1', '20261214', 'E', 14, scheduled)).toBeUndefined();
});

it.each([tripStatus.CANCELED, tripStatus.DELETED])(
    'limits trip exception %i to its service date',
    (scheduleRelationship) => {
        const bytes = feed(
            { trip: { ...trip, startDate: '20261214', scheduleRelationship } },
            { trip: { ...trip, startDate: '20261215' }, delay: 45 },
        );
        const lookup = decodeRealtime(bytes, now);
        expect(lookup('T1', '20261214', 'A', 1, scheduled)).toBeNull();
        expect(lookup('T1', '20261215', 'A', 1, scheduled + day)).toBe(scheduled + day + 45_000);
        expect(lookup('T1', '20261213', 'A', 1, scheduled)).toBeUndefined();
    },
);
