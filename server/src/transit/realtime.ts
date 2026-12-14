import { transit_realtime as gtfs } from 'gtfs-realtime-bindings';

export type Realtime = (
    tripId: string,
    serviceDate: string,
    stopId: string,
    sequence: number,
    scheduled: number,
    asOf?: number,
) => number | null | undefined;

const tripStatus = gtfs.TripDescriptor.ScheduleRelationship;
const stopStatus = gtfs.TripUpdate.StopTimeUpdate.ScheduleRelationship;
const maxAge = 90_000;
const undatedWindow = 3 * 60 * 60_000;

export function decodeRealtime(bytes: Uint8Array, now: number): Realtime {
    const { header, entity } = gtfs.FeedMessage.decode(bytes);
    const feedTime = Object.hasOwn(header, 'timestamp') ? Number(header.timestamp) * 1000 : undefined;

    const updates = new Map<string, gtfs.ITripUpdate>();
    for (const { isDeleted, tripUpdate: update } of entity) {
        if (isDeleted || !update?.trip.tripId) continue;
        updates.set(`${update.trip.startDate || ''}:${update.trip.tripId}`, update);
    }

    return (tripId, serviceDate, stopId, sequence, scheduled, asOf = now) => {
        const update = updates.get(`${serviceDate}:${tripId}`) ?? updates.get(`:${tripId}`);
        if (!update) return undefined;

        // Check at lookup time so cached predictions expire. Missing protobuf numbers inherit zero.
        const tripTime = Object.hasOwn(update, 'timestamp') ? Number(update.timestamp) * 1000 : feedTime;
        if (feedTime !== undefined && Math.abs(asOf - feedTime) > maxAge) return undefined;
        if (!tripTime || Math.abs(asOf - tripTime) > maxAge) return undefined;

        const status = update.trip.scheduleRelationship;
        const cancelled = status === tripStatus.CANCELED || status === tripStatus.DELETED;
        if (!cancelled && status !== tripStatus.SCHEDULED) return undefined;

        // A loop may visit the same stop more than once.
        const stop = update.stopTimeUpdate?.find((s) =>
            Object.hasOwn(s, 'stopSequence')
                ? s.stopSequence === sequence && (!s.stopId || s.stopId === stopId)
                : s.stopId === stopId,
        );
        const event = stop?.departure;
        const time = event && Object.hasOwn(event, 'time') ? Number(event.time) * 1000 : undefined;
        // Without a service date, only apply the prediction to the nearest service day.
        if (!update.trip.startDate && Math.abs((time ?? asOf) - scheduled) > undatedWindow) return undefined;
        if (cancelled || stop?.scheduleRelationship === stopStatus.SKIPPED) return null;
        if (stop && stop.scheduleRelationship !== stopStatus.SCHEDULED) return undefined;
        if (time !== undefined) return time;
        if (event && Object.hasOwn(event, 'delay')) return scheduled + Number(event.delay) * 1000;
        if (!update.stopTimeUpdate?.length && Object.hasOwn(update, 'delay')) {
            return scheduled + Number(update.delay) * 1000;
        }
        return undefined;
    };
}
