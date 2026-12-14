import {
    Autocomplete,
    Box,
    Button,
    Grid,
    Link,
    Paper,
    Snackbar,
    Alert,
    Slide,
    TextField,
    Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';
import type { StationDeparture, StationDepartures } from 'types/gateway';
import type { ListSuggestion } from 'types/ListSuggestion';
import { translate } from './helpers/translation';
import { useDispatch, useSelector } from './redux/hooks';
import { getNearestStations, getStationDepartures, getStations, minQueryLength } from './redux/stations/reducer';
import { stationsSelector } from './redux/stations/selectors';
import LightIndicator from './components/LightIndicator';
import getTimeDiff from './helpers/getTimeDiff';
import { websocketsIsOpenSelector } from './redux/websocket/selectors';
import Results from './components/Results';
import Background from './components/styled/Background';

interface BeforeInstallPromptEvent extends Event {
    readonly platforms: string[];
    readonly userChoice: Promise<{
        outcome: 'accepted' | 'dismissed';
        platform: string;
    }>;
    prompt(): Promise<void>;
}

const options = {
    enableHighAccuracy: true,
    maximumAge: 0,
    timeout: 5_000,
};

const serviceTime = new Intl.DateTimeFormat(undefined, { timeZone: 'Europe/Paris', timeStyle: 'medium' });
const serviceDate = new Intl.DateTimeFormat(undefined, { timeZone: 'Europe/Paris', dateStyle: 'medium' });

function error() {
    // eslint-disable-next-line no-alert
    alert('Sorry, no position available.');
}

const App = () => {
    const dispatch = useDispatch();
    const [currentTime, setCurrentTime] = useState(Date.now());

    const {
        suggestions,
        searching,
        query,
        selectedStation,
        stationDetails,
        fetching,
        updatedAt,
        error: serviceError,
    } = useSelector(stationsSelector);
    const isOpen = useSelector(websocketsIsOpenSelector);
    const unavailable = !isOpen || serviceError === 'unavailable';
    const hasQuery = (query?.trim().length ?? 0) >= minQueryLength;
    const [installPromptEvent, setInstallPromptEvent] = useState<BeforeInstallPromptEvent | null | undefined>(
        undefined
    );

    const handleAutocompleteSelect = (_: React.SyntheticEvent<Element, Event>, value: ListSuggestion | null) => {
        if (value) {
            dispatch(getStationDepartures(value));
        }
    };

    const handleFeelLuckyClick = () => {
        const success = ({ coords }: GeolocationPosition) => {
            dispatch(getNearestStations({ lat: coords.latitude, lon: coords.longitude }));
        };

        if (navigator.geolocation) navigator.geolocation.getCurrentPosition(success, error, options);
        else error();
    };

    useEffect(() => {
        const timer = window.setInterval(() => {
            setCurrentTime(Date.now());
        }, 1_000);
        return () => window.clearInterval(timer);
    }, []);

    useEffect(() => {
        const handleBeforeInstallPrompt = (e: Event) => {
            setInstallPromptEvent(e as BeforeInstallPromptEvent);
        };

        if (installPromptEvent === undefined) {
            window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        }

        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        };
    }, [installPromptEvent]);

    const handleCloseBanner = () => {
        setInstallPromptEvent(null);
    };

    const setUserDisagree = () => {
        try {
            localStorage.setItem('schedules-dismissedInstall', String(Date.now() + 5 * 60 * 1000));
        } catch {
            // The banner can still be dismissed when storage is disabled.
        }
        handleCloseBanner();
    };

    const handleInstallClick = async () => {
        if (installPromptEvent) {
            await installPromptEvent.prompt();
            const { outcome } = await installPromptEvent.userChoice;

            if (outcome === 'dismissed') {
                setUserDisagree();
            } else {
                handleCloseBanner();
            }
        }
    };

    const [dismissedUntil] = useState(() => {
        try {
            return Number(localStorage.getItem('schedules-dismissedInstall')) || 0;
        } catch {
            return 0;
        }
    });
    const shouldAskUserToInstall = currentTime > dismissedUntil && Boolean(installPromptEvent);

    return (
        <Background>
            <Box sx={{ display: 'grid', gap: '8px', maxWidth: { sm: 350 } }}>
                <LightIndicator on={isOpen} />
                <Autocomplete
                    disablePortal
                    options={suggestions}
                    filterOptions={(matches) => matches}
                    getOptionKey={(option) => option.id}
                    isOptionEqualToValue={(option, value) => option.id === value.id}
                    loading={searching && isOpen}
                    noOptionsText={unavailable ? translate('unavailable') : translate(hasQuery ? 'noStations' : 'hint')}
                    value={selectedStation}
                    inputValue={query ?? selectedStation?.label ?? ''}
                    onChange={handleAutocompleteSelect}
                    onInputChange={(_, value, reason) => {
                        if (reason === 'input' || reason === 'clear') dispatch(getStations(value));
                    }}
                    // eslint-disable-next-line react/jsx-props-no-spreading
                    renderInput={(params) => <TextField {...params} label={translate('station')} />}
                />
                <Button fullWidth variant="contained" disabled={fetching || !isOpen} onClick={handleFeelLuckyClick}>
                    {translate('iFeelLucky')}
                </Button>
                <Grid container spacing={1}>
                    <Results />
                    {!fetching &&
                        Object.entries(stationDetails).length > 0 &&
                        Object.entries(stationDetails).map(
                            ([title, stationDepartures]: [string, StationDepartures]) => (
                                <Paper key={title} sx={{ width: '100%' }}>
                                    <Background>
                                        <Typography variant="subtitle2">{title}</Typography>
                                        <Grid container spacing={1} direction="column">
                                            {Object.entries(stationDepartures).map(
                                                ([directionId, directionDepartures]: [string, StationDeparture[]]) => (
                                                    <Box key={directionId}>
                                                        <Typography fontWeight={600}>{directionId}</Typography>
                                                        {directionDepartures.map((departure) => (
                                                            <Typography
                                                                key={departure.key}
                                                                sx={{
                                                                    color: departure.isRealTime
                                                                        ? 'success.main'
                                                                        : 'text.secondary',
                                                                    fontVariantNumeric: 'tabular-nums',
                                                                }}
                                                            >
                                                                {departure.isRealTime ? 'Live' : 'Scheduled'} ·{' '}
                                                                {getTimeDiff(departure.dateTime, currentTime)} (
                                                                {serviceTime.format(new Date(departure.dateTime))})
                                                            </Typography>
                                                        ))}
                                                    </Box>
                                                )
                                            )}
                                        </Grid>
                                    </Background>
                                </Paper>
                            )
                        )}
                </Grid>
                <Typography variant="caption" color="text.secondary">
                    <Link
                        color="inherit"
                        href="https://transport.data.gouv.fr/datasets/donnees-statiques-et-dynamiques-du-reseau-de-transport-lignes-dazur"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Lignes d’Azur · Métropole Nice Côte d’Azur
                    </Link>
                    <br />
                    Paris time
                    {updatedAt && Number.isFinite(Date.parse(updatedAt)) && (
                        <> · Data updated {serviceDate.format(new Date(updatedAt))}</>
                    )}
                </Typography>
            </Box>
            <Snackbar
                open={shouldAskUserToInstall}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                slots={{ transition: Slide }}
            >
                <Alert
                    severity="info"
                    icon={false}
                    variant="filled"
                    sx={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                    }}
                    action={
                        <Box sx={{ display: 'flex', gap: 1 }}>
                            <Button size="small" color="inherit" onClick={setUserDisagree}>
                                {translate('later') || 'Later'}
                            </Button>
                            <Button size="small" variant="contained" onClick={handleInstallClick}>
                                {translate('install') || 'Install'}
                            </Button>
                        </Box>
                    }
                >
                    {translate('installPrompt') || 'Install this app on your device for quick access'}
                </Alert>
            </Snackbar>
        </Background>
    );
};

export default App;
