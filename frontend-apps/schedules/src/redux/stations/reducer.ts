/* eslint-disable no-param-reassign */
import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type {
    GetNearestStationResponse,
    GetStationDeparturesResponse,
    SearchStationsResponse,
    StationDetails,
} from 'types/gateway';
import type { ListSuggestion } from 'types/ListSuggestion';
import { setIsOpen } from '../websocket/reducer';

export const minQueryLength = 3;

interface StationsStore {
    query: string | null;
    suggestions: ListSuggestion[];
    searching: boolean;
    selectedStation: ListSuggestion | null;
    stationDetails: StationDetails;
    fetching: boolean;
    error: 'nearbyStationError' | 'unavailable' | null;
    updatedAt?: string;
}

const initialState: StationsStore = {
    query: null,
    suggestions: [],
    searching: false,
    selectedStation: null,
    stationDetails: {},
    fetching: false,
    error: null,
};

const stationsSlice = createSlice({
    name: 'stations',
    initialState,
    reducers: {
        getStations: (state, { payload }: PayloadAction<string>) => ({
            ...initialState,
            updatedAt: state.updatedAt,
            query: payload,
            searching: payload.trim().length >= minQueryLength,
        }),
        setStations: (state, { payload: response }: PayloadAction<SearchStationsResponse>) => {
            if (!state.searching || !response.payload || response.payload.query !== state.query?.trim()) return;
            state.searching = false;
            state.suggestions = response.error ? [] : response.payload.stations;
            state.error = response.error ?? null;
            if (response.updatedAt) state.updatedAt = response.updatedAt;
        },
        getNearestStations: {
            reducer: (state) => ({ ...initialState, updatedAt: state.updatedAt, fetching: true }),
            prepare: (coords: { lat: number; lon: number }) => ({ payload: coords }),
        },
        nearestStationReceived: (state, { payload }: PayloadAction<GetNearestStationResponse>) => {
            if (state.fetching && !state.selectedStation && payload.updatedAt) state.updatedAt = payload.updatedAt;
        },
        getStationDepartures: (state, { payload }: PayloadAction<ListSuggestion>) => ({
            ...initialState,
            updatedAt: state.updatedAt,
            selectedStation: payload,
            fetching: true,
        }),
        setStationDetails: (state, { payload: response }: PayloadAction<GetStationDeparturesResponse>) => {
            if (!state.selectedStation || (response.stationId && response.stationId !== state.selectedStation.id)) {
                return;
            }
            state.stationDetails = response.error ? {} : (response.payload ?? {});
            state.fetching = false;
            state.error = response.error ?? null;
            if (response.updatedAt) state.updatedAt = response.updatedAt;
        },
        requestFailed: (state, { payload }: PayloadAction<'nearbyStationError' | 'unavailable'>) => {
            if (!state.fetching && !state.searching) return;
            state.fetching = false;
            state.searching = false;
            state.error = payload;
        },
    },
    extraReducers: (builder) => {
        builder.addCase(setIsOpen, (state, { payload: connected }) => {
            if (connected) {
                state.error = null;
                return;
            }
            state.suggestions = [];
            state.stationDetails = {};
            state.fetching = false;
            state.searching = false;
            state.error = 'unavailable';
        });
    },
});

export const {
    getStations,
    setStations,
    getNearestStations,
    nearestStationReceived,
    getStationDepartures,
    setStationDetails,
    requestFailed,
} = stationsSlice.actions;

export default stationsSlice.reducer;
