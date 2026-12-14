import { ExtendedWebSocket } from '../types/websocket';
import { Gateway } from './gateway';

const mockGet = jest.fn<Promise<never[]>, [string]>();
jest.mock('../SingleFetch', () => ({ default: { get: (url: string) => mockGet(url) } }));

beforeEach(() => jest.clearAllMocks());

it('rejects invalid stops and coordinates without making upstream calls', async () => {
    const gateway = new Gateway();
    const client = {} as ExtendedWebSocket;
    await gateway.onGetStationDepartures({ id: -1 }, client);
    await gateway.onGetNearestStation(NaN, 0, client);
    await gateway.onGetNearestStation(45, 181, client);
    expect(mockGet).not.toHaveBeenCalled();
    expect(client.lastRequest).toBeUndefined();
});

it('retains the validated stop ID for recurring transit updates', async () => {
    mockGet.mockResolvedValueOnce([]);
    const client = {} as ExtendedWebSocket;
    await new Gateway().onGetStationDepartures({ id: 42 }, client);
    expect(mockGet).toHaveBeenCalledWith(expect.stringContaining('/LogicalStop/42/NextDeparture'));
    expect(client.lastRequest).toEqual({ event: 'getStationDepartures', body: { id: 42 } });
});
