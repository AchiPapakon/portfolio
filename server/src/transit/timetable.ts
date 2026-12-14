import { unzipSync } from 'fflate';
import { parse } from 'papaparse';
import { setImmediate } from 'node:timers/promises';
import type { ListSuggestion } from 'types/ListSuggestion';
import type { StationDetails } from 'types/gateway';
import type { Realtime } from './realtime';

const dayMs = 86_400_000;
const parisDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });
const parisHour = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hourCycle: 'h23' });

type Row = Record<string, string>;
interface Trip {
    id: string;
    route: Row;
    service: string;
    destination: string;
    lastSequence: number;
}
interface Platform {
    id: string;
    lat: number;
    lon: number;
    // Three integers per call keep the whole network small on a 1 GB host.
    calls: number[];
}
interface Station extends ListSuggestion {
    normalized: string;
    platforms: Platform[];
}

const normalize = (name: string) =>
    name
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

function serviceDays(now: number, calendar: Row[], exceptions: Row[]) {
    const today = Date.parse(parisDate.format(now) + 'T00:00:00Z');
    // GTFS measures service hours from local noon minus 12 hours, including on DST changes.
    return [-1, 0, 1].map((offset) => {
        const date = new Date(today + offset * dayMs);
        const key = date.toISOString().slice(0, 10).replaceAll('-', '');
        const weekday = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][
            date.getUTCDay()
        ];
        const noon = date.getTime() + dayMs / 2;
        const hour = parisHour.formatToParts(noon).find((p) => p.type === 'hour')!;
        const origin = noon - Number(hour.value) * 3_600_000;
        const services = new Set<string>();
        for (const rule of calendar) {
            if (rule.start_date <= key && key <= rule.end_date && rule[weekday] === '1') services.add(rule.service_id);
        }
        for (const rule of exceptions) {
            if (rule.date !== key) continue;
            if (rule.exception_type === '1') services.add(rule.service_id);
            else if (rule.exception_type === '2') services.delete(rule.service_id);
        }
        return { key, origin, services };
    });
}

function suggestion({ id, label }: Station): ListSuggestion {
    return { id, label };
}

export class Timetable {
    constructor(
        private stations: Map<string, Station>,
        private trips: Trip[],
        private calendar: Row[],
        private exceptions: Row[],
    ) {}

    search(input: string): ListSuggestion[] {
        const text = normalize(input);
        if (!text) return [];
        return Array.from(this.stations.values())
            .filter((station) => station.normalized.includes(text))
            .sort(
                (a, b) =>
                    a.normalized.indexOf(text) - b.normalized.indexOf(text) ||
                    a.normalized.length - b.normalized.length ||
                    a.label.localeCompare(b.label, 'fr'),
            )
            .slice(0, 20)
            .map(suggestion);
    }

    nearest(lat: number, lon: number): ListSuggestion | undefined {
        const metersPerDegree = 111_320;
        const longitudeScale = Math.cos((lat * Math.PI) / 180);
        let best = 150;
        let result: Station | undefined;
        for (const station of this.stations.values()) {
            for (const platform of station.platforms) {
                const distance =
                    Math.hypot(platform.lat - lat, (platform.lon - lon) * longitudeScale) * metersPerDegree;
                if (distance <= best) {
                    result = station;
                    best = distance;
                }
            }
        }
        return result && suggestion(result);
    }

    has(id: string) {
        return this.stations.has(id);
    }

    departures(id: string, now: number, realtime?: Realtime): StationDetails {
        const station = this.stations.get(id);
        const groups: StationDetails = {};
        if (!station) return groups;
        const days = serviceDays(now, this.calendar, this.exceptions);
        const horizon = now + 3 * 3_600_000;
        for (const { id: stopId, calls } of station.platforms) {
            for (let i = 0; i < calls.length; i += 3) {
                const trip = this.trips[calls[i]];
                const seconds = calls[i + 1];
                const sequence = calls[i + 2];
                if (sequence === trip.lastSequence) continue;
                for (const day of days) {
                    const scheduled = day.origin + seconds * 1000;
                    if (Math.abs(scheduled - now) > 6 * 3_600_000 || !day.services.has(trip.service)) continue;
                    const live = realtime?.(trip.id, day.key, stopId, sequence, scheduled, now);
                    const time = live ?? scheduled;
                    if (live === null || time < now || time > horizon) continue;
                    const route = trip.route;
                    const title = (route.route_type === '0' ? 'Tram' : 'Bus') + ' | ' + station.label;
                    const lineNumber = route.route_short_name || route.route_id;
                    const direction = lineNumber + ' → ' + trip.destination;
                    const group = (groups[title] ??= {});
                    const departures = (group[direction] ??= []);
                    departures.push({
                        lineNumber,
                        color: route.route_color,
                        destinationName: trip.destination,
                        dateTime: new Date(time).toISOString(),
                        isRealTime: live !== undefined,
                        key: [day.key, trip.id, sequence].join(':'),
                    });
                }
            }
        }
        for (const group of Object.values(groups)) {
            for (const departures of Object.values(group)) {
                departures.sort((a, b) => a.dateTime.localeCompare(b.dateTime));
                departures.splice(4);
            }
        }
        return groups;
    }
}

export async function readTimetable(bytes: Uint8Array): Promise<Timetable> {
    const names = new Set([
        'routes.txt',
        'trips.txt',
        'stops.txt',
        'calendar.txt',
        'calendar_dates.txt',
        'stop_times.txt',
    ]);
    let total = 0;
    const files = unzipSync(bytes, {
        filter: (file) => {
            if (!names.has(file.name)) return false;
            total += file.originalSize;
            if (total > 145_000_000) throw new Error('Timetable exceeds size limit');
            return true;
        },
    });
    const rows = (name: string) => {
        const file = files[name + '.txt'];
        if (!file && (name === 'calendar_dates' || name === 'calendar')) return [];
        if (!file) throw new Error('Missing GTFS table: ' + name);
        const parsed = parse<Row>(new TextDecoder().decode(file), {
            header: true,
            delimiter: ',',
            skipEmptyLines: true,
        });
        if (parsed.errors.length) throw new Error('Invalid GTFS table: ' + name);
        return parsed.data;
    };
    const stops = rows('stops');
    const parents = new Map(stops.filter((s) => s.location_type === '1').map((s) => [s.stop_id, s.stop_name]));
    const stations = new Map<string, Station>();
    const platforms = new Map<string, Platform>();
    for (const stop of stops) {
        if (stop.location_type && stop.location_type !== '0') continue;
        const id = stop.parent_station || stop.stop_id;
        const label = parents.get(id) || stop.stop_name;
        const station = stations.get(id) ?? { id, label, normalized: normalize(label), platforms: [] as Platform[] };
        const platform = { id: stop.stop_id, lat: Number(stop.stop_lat), lon: Number(stop.stop_lon), calls: [] };
        station.platforms.push(platform);
        stations.set(id, station);
        platforms.set(platform.id, platform);
    }
    const routes = new Map(rows('routes').map((route) => [route.route_id, route]));
    const trips: Trip[] = [];
    const tripIndex = new Map<string, number>();
    for (const row of rows('trips')) {
        const route = routes.get(row.route_id);
        if (!route) continue;
        tripIndex.set(row.trip_id, trips.length);
        trips.push({
            id: row.trip_id,
            route,
            service: row.service_id,
            destination: row.trip_headsign || route.route_long_name,
            lastSequence: 0,
        });
    }
    const calendar = rows('calendar');
    const exceptions = rows('calendar_dates');
    if (!calendar.length && !exceptions.length) throw new Error('Missing service calendar');
    await indexCalls(files['stop_times.txt'], platforms, trips, tripIndex);
    const labels = new Map<string, number>();
    for (const [id, station] of stations) {
        station.platforms = station.platforms.filter((p) => p.calls.length);
        if (!station.platforms.length) stations.delete(id);
        else labels.set(station.normalized, (labels.get(station.normalized) ?? 0) + 1);
    }
    // Identically named tram and bus stops can be separate places in this feed.
    for (const station of stations.values()) {
        if (labels.get(station.normalized) === 1) continue;
        const lines = new Set<string>();
        for (const { calls } of station.platforms) {
            for (let i = 0; i < calls.length; i += 3) lines.add(trips[calls[i]].route.route_short_name);
        }
        station.label += ' · ' + Array.from(lines).sort().join(', ');
    }
    if (!stations.size) throw new Error('No scheduled stops in timetable');
    return new Timetable(stations, trips, calendar, exceptions);
}

// GTFS records cannot contain embedded newlines. Parse stop_times in batches so
// neither the full CSV string nor a million intermediate row objects stay in memory.
async function indexCalls(
    file: Uint8Array,
    platforms: Map<string, Platform>,
    trips: Trip[],
    tripIndex: Map<string, number>,
) {
    const decoder = new TextDecoder();
    const first = file.indexOf(10);
    if (first < 0) throw new Error('Missing stop times');
    const header = parse<string[]>(decoder.decode(file.subarray(0, first)).trim(), { delimiter: ',' }).data[0];
    const tripId = header.indexOf('trip_id');
    const stopId = header.indexOf('stop_id');
    const seq = header.indexOf('stop_sequence');
    const time = header.indexOf('departure_time');
    const pickup = header.indexOf('pickup_type');
    if ([tripId, stopId, seq, time].includes(-1)) throw new Error('Invalid stop_times header');
    let start = first + 1;
    while (start < file.length) {
        const next = file.indexOf(10, start + 256 * 1024);
        const end = next < 0 ? file.length : next + 1;
        const batch = parse<string[]>(decoder.decode(file.subarray(start, end)), {
            delimiter: ',',
            skipEmptyLines: true,
        });
        if (batch.errors.length) throw new Error('Invalid GTFS stop times');
        for (const row of batch.data) {
            const index = tripIndex.get(row[tripId]);
            if (index === undefined) continue;
            const trip = trips[index];
            const sequence = Number(row[seq]);
            trip.lastSequence = Math.max(trip.lastSequence, sequence);
            const platform = platforms.get(row[stopId]);
            if (!platform || !row[time] || row[pickup] === '1') continue;
            const [h, m, s] = row[time].split(':').map(Number);
            const seconds = h * 3600 + m * 60 + s;
            if (Number.isFinite(seconds)) platform.calls.push(index, seconds, sequence);
        }
        start = end;
        await setImmediate();
    }
}
