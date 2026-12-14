import { strToU8, zipSync } from 'fflate';
import { readTimetable } from './timetable';
import { TransitService } from './transit.service';

function feed() {
    return zipSync({
        'stops.txt': strToU8(
            'stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station\nplace_1,Masséna,43.70,7.27,1,\n10,Quai A,43.70,7.27,0,place_1\n11,Quai B,43.7002,7.27,0,place_1\n20,Port,43.71,7.3,0,\n',
        ),
        'routes.txt': strToU8('route_id,route_type,route_short_name,route_color\nline,0,L1,123456\n'),
        'trips.txt': strToU8(
            'trip_id,route_id,service_id,trip_headsign\nnormal,line,normal,"Port, quai 2"\nextra,line,extra,Airport\nnight,line,normal,Centre\n',
        ),
        'calendar.txt': strToU8(
            'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nnormal,1,1,1,1,1,1,1,20260101,20261231\n',
        ),
        'calendar_dates.txt': strToU8('service_id,date,exception_type\nextra,20261214,1\nnormal,20261214,2\n'),
        'stop_times.txt': strToU8(
            'trip_id,stop_id,stop_sequence,departure_time,pickup_type\nnormal,10,1,10:30:00,0\nnormal,20,2,10:45:00,0\nextra,11,1,10:40:00,0\nextra,20,2,10:45:00,0\nnight,11,1,24:15:00,0\nnight,20,2,24:25:00,0\n',
        ),
    });
}

const day = Date.parse('2026-12-14T09:00:00Z');
it('groups platforms by parent, handles accents and limits the nearby search to 150 m', async () => {
    const timetable = await readTimetable(feed());
    expect(timetable.search('MASSENA')).toEqual([{ id: 'place_1', label: 'Masséna' }]);
    expect(timetable.nearest(43.7002, 7.27)).toEqual(timetable.search('masséna')[0]);
    expect(timetable.nearest(43.8, 7.2)).toBeUndefined();
});

it('applies added and removed service, omits terminal arrivals, and overlays fresh predictions', async () => {
    const timetable = await readTimetable(feed());
    const details = timetable.departures('place_1', day);
    const group = details['Tram | Masséna'];
    expect(Object.keys(group)).toEqual(['L1 → Airport']);
    expect(group['L1 → Airport'][0]).toMatchObject({ dateTime: '2026-12-14T09:40:00.000Z', isRealTime: false });
    expect(timetable.departures('20', day)).toEqual({});
    expect(timetable.departures('place_1', day, () => null)).toEqual({});
    const live = timetable.departures('place_1', day, () => day + 60_000);
    expect(live['Tram | Masséna']['L1 → Airport'][0]).toMatchObject({
        dateTime: '2026-12-14T09:01:00.000Z',
        isRealTime: true,
    });
});

it.each([
    ['2026-12-13T23:05:00Z', '2026-12-13T23:15:00.000Z', 'Centre'],
    ['2026-03-29T08:15:00Z', '2026-03-29T08:30:00.000Z', 'Port, quai 2'],
    ['2026-10-25T09:15:00Z', '2026-10-25T09:30:00.000Z', 'Port, quai 2'],
])('converts Paris service hours on %s', async (now, expected, destination) => {
    const data = (await readTimetable(feed())).departures('place_1', Date.parse(now));
    expect(data['Tram | Masséna']['L1 → ' + destination][0].dateTime).toBe(expected);
});

it('shares downloads and retains a working timetable during provider outages', async () => {
    const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response(Buffer.from(feed())))
        .mockRejectedValue(new Error('offline'));
    const clock = jest.spyOn(Date, 'now').mockReturnValue(day);
    try {
        const service = new TransitService();
        const [one, two] = await Promise.all([service.schedule(), service.schedule()]);
        expect(one).toBe(two);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        await expect(service.predictions()).resolves.toBeUndefined();
        await expect(service.predictions()).resolves.toBeUndefined();
        expect(fetchMock).toHaveBeenCalledTimes(2);
        clock.mockReturnValue(day + 7 * 3600_000);
        await expect(service.schedule()).resolves.toBe(one);
        await expect(service.schedule()).resolves.toBe(one);
        expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
        clock.mockRestore();
        fetchMock.mockRestore();
    }
});
