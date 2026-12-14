import {
    ConnectedSocket,
    MessageBody,
    OnGatewayConnection,
    OnGatewayInit,
    SubscribeMessage,
    WebSocketGateway,
} from '@nestjs/websockets';
import {
    GetNearestStationResponse,
    GetStationDepartures,
    GetStationDeparturesResponse,
    SearchStationsResponse,
} from 'types/gateway';
import { v4 as uuidv4 } from 'uuid';
import { OnModuleDestroy } from '@nestjs/common';
import { validCoordinates } from '../helpers/validCoordinates';
import { TransitService } from '../transit/transit.service';
import type { ExtendedWebSocket } from '../types/websocket';

@WebSocketGateway({ maxPayload: 4096 })
export class Gateway implements OnGatewayConnection, OnGatewayInit, OnModuleDestroy {
    private intervals = {
        pingEachClient: <NodeJS.Timeout | undefined>undefined,
        repeatLastRequests: <NodeJS.Timeout | undefined>undefined,
    };
    private clients: Set<ExtendedWebSocket> = new Set();

    constructor(private readonly transit: TransitService) {}

    afterInit() {
        this.intervals.pingEachClient = setInterval(() => {
            this.pingEachClient();
        }, 10_000);

        this.intervals.repeatLastRequests = setInterval(() => {
            this.repeatLastRequests();
        }, 60_000);
    }

    onModuleDestroy() {
        clearInterval(this.intervals.pingEachClient);
        clearInterval(this.intervals.repeatLastRequests);
    }

    private pingEachClient() {
        this.clients.forEach((client) => {
            if (client.isAlive && client.readyState === client.OPEN) {
                client.isAlive = false;
                client.send(JSON.stringify({ name: 'ping' }));
            } else {
                client.terminate();
            }
        });
    }

    private repeatLastRequests() {
        this.clients.forEach((client) => {
            // The heartbeat may be waiting for pong on the same timer tick.
            if (client.readyState === client.OPEN) {
                if (client.lastRequest?.event === 'getStationDepartures') {
                    this.onGetStationDepartures(client.lastRequest.body as GetStationDepartures, client)
                        .then((response) => {
                            if (client.readyState === client.OPEN) client.send(JSON.stringify(response));
                        })
                        .catch((error) => {
                            console.error(error);
                        });
                }
            }
        });
    }

    handleConnection(client: ExtendedWebSocket) {
        client.id = uuidv4();
        client.isAlive = true;

        this.clients.add(client);
        console.log(`Client connected: ${client.id}`);
    }

    handleDisconnect(client: ExtendedWebSocket) {
        this.clients.delete(client);
        console.log(`Client disconnected: ${client.id}`);
    }

    @SubscribeMessage('pong')
    onPong(@ConnectedSocket() client: ExtendedWebSocket) {
        client.isAlive = true;
    }

    @SubscribeMessage('searchStations')
    async onSearchStations(
        @MessageBody() body: { query: string },
        @ConnectedSocket() client: ExtendedWebSocket,
    ): Promise<SearchStationsResponse> {
        client.lastRequest = undefined;
        const query = typeof body?.query === 'string' ? body.query.trim() : '';
        const name = 'searchStationsResponse';
        if (query.length < 3 || query.length > 100) return { name, payload: { query, stations: [] } };
        try {
            const { timetable, updatedAt } = await this.transit.schedule();
            return { name, updatedAt, payload: { query, stations: timetable.search(query) } };
        } catch {
            return { name, error: 'unavailable', payload: { query, stations: [] } };
        }
    }

    @SubscribeMessage('getStationDepartures')
    async onGetStationDepartures(
        @MessageBody() body: GetStationDepartures,
        @ConnectedSocket() client: ExtendedWebSocket,
    ): Promise<GetStationDeparturesResponse> {
        const stationId = body?.id;
        const name = 'getStationDeparturesResponse';
        if (typeof stationId !== 'string' || !stationId || stationId.length > 128) {
            client.lastRequest = undefined;
            return { name, payload: {} };
        }
        client.lastRequest = { event: 'getStationDepartures', body: { id: stationId } };
        try {
            const { timetable, updatedAt } = await this.transit.schedule();
            if (!timetable.has(stationId)) return { name, stationId, updatedAt, payload: {} };
            const live = await this.transit.predictions();
            const payload = timetable.departures(stationId, Date.now(), live);
            return { name, stationId, updatedAt, payload };
        } catch {
            return { name, stationId, error: 'unavailable', payload: {} };
        }
    }

    @SubscribeMessage('getNearestStation')
    async onGetNearestStation(
        @MessageBody('lat') lat: number,
        @MessageBody('lon') lon: number,
        @ConnectedSocket() client: ExtendedWebSocket,
    ): Promise<GetNearestStationResponse> {
        client.lastRequest = undefined;
        const name = 'getNearestStationResponse';
        if (!validCoordinates(lat, lon)) return { name };
        try {
            const { timetable, updatedAt } = await this.transit.schedule();
            return { name, updatedAt, payload: timetable.nearest(lat, lon) };
        } catch {
            return { name, error: 'unavailable' };
        }
    }
}
