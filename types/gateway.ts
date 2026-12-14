import type { ListSuggestion } from "./ListSuggestion";

export interface GetStationDepartures {
  id: string;
}

export interface StationDeparture {
  lineNumber: string;
  color: string;
  destinationName: string;
  dateTime: string;
  isRealTime: boolean;
  key: string;
}

export interface StationDepartures {
  [directionId: string]: StationDeparture[];
}

export interface StationDetails {
  [title: string]: StationDepartures;
}

export interface WebSocketMessage<
  TEvent extends string = string,
  TData = unknown
> {
  name: TEvent;
  payload?: TData;
  error?: "unavailable";
  updatedAt?: string;
}

export type GetStationDeparturesResponse = WebSocketMessage<
  "getStationDeparturesResponse",
  StationDetails
> & { stationId?: string };

export type GetNearestStationResponse = WebSocketMessage<
  "getNearestStationResponse",
  ListSuggestion
>;

export type SearchStationsResponse = WebSocketMessage<
  "searchStationsResponse",
  { query: string; stations: ListSuggestion[] }
>;
