import type { ListSuggestion } from 'types/ListSuggestion';

export function isStation(value: unknown): value is ListSuggestion {
    const station = value as Partial<ListSuggestion> | null;
    return (
        typeof station?.id === 'string' &&
        Boolean(station.id.trim()) &&
        typeof station.label === 'string' &&
        Boolean(station.label.trim())
    );
}

export function saveStation(station: ListSuggestion | null) {
    try {
        if (station) localStorage.setItem('selectedStation', JSON.stringify(station));
        else localStorage.removeItem('selectedStation');
    } catch {
        // Storage can be disabled. The current session still works.
    }
}

export function readStation(): ListSuggestion | null {
    try {
        const value: unknown = JSON.parse(localStorage.getItem('selectedStation') ?? 'null');
        if (isStation(value)) return value;
    } catch {
        // Discard malformed entries along with obsolete numeric station IDs.
    }
    saveStation(null);
    return null;
}
