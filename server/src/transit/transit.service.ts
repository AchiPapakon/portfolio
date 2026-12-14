import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { readTimetable, Timetable } from './timetable';
import { decodeRealtime, Realtime } from './realtime';

// Official Métropole Nice Côte d'Azur resources 83178 and 83303 on transport.data.gouv.fr.
const timetableUrl = 'https://chouette.enroute.mobi/api/v1/datas/OpendataRLA/gtfs.zip';
const predictionsUrl = 'https://ara-api.enroute.mobi/rla/gtfs/trip-updates';

async function download(url: string, limit: number, timeout: number) {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
    if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new Error('Transit provider returned ' + response.status);
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
        size += chunk.length;
        if (size > limit) throw new Error('Transit feed exceeds size limit');
        chunks.push(chunk);
    }
    const modified = Date.parse(response.headers.get('last-modified') || '');
    return { bytes: Buffer.concat(chunks, size), updatedAt: new Date(modified || Date.now()).toISOString() };
}

interface Schedule {
    timetable: Timetable;
    updatedAt: string;
}

@Injectable()
export class TransitService implements OnModuleInit {
    private readonly log = new Logger(TransitService.name);
    private current?: Schedule;
    private refreshing?: Promise<void>;
    private retryAt = 0;
    private live?: Promise<Realtime | undefined>;
    private nextLive = 0;

    onModuleInit() {
        // Warm the cache without making the rest of the site depend on the transit provider.
        void this.schedule().catch(() => undefined);
    }

    private async refresh() {
        try {
            const { bytes, updatedAt } = await download(timetableUrl, 32_000_000, 30_000);
            const timetable = await readTimetable(bytes);
            this.current = { timetable, updatedAt };
            this.retryAt = Date.now() + 6 * 3_600_000;
            this.log.log('Lignes d’Azur timetable ready');
        } catch {
            this.retryAt = Date.now() + 60_000;
            this.log.warn('Timetable refresh failed. Retaining the last working timetable.');
        }
    }

    async schedule(): Promise<Schedule> {
        if (Date.now() >= this.retryAt) {
            this.refreshing ??= this.refresh().finally(() => {
                this.refreshing = undefined;
            });
            if (!this.current) await this.refreshing;
        }
        if (!this.current) throw new Error('No timetable available');
        return this.current;
    }

    predictions(): Promise<Realtime | undefined> {
        if (!this.live || Date.now() >= this.nextLive) {
            this.nextLive = Date.now() + 25_000;
            this.live = download(predictionsUrl, 5_000_000, 5_000)
                .then(({ bytes }) => decodeRealtime(bytes, Date.now()))
                .catch(() => {
                    this.log.warn('Live departures unavailable. Using scheduled times.');
                    return undefined;
                });
        }
        return this.live;
    }
}
