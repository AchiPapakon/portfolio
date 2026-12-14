import { Button, CircularProgress } from '@mui/material';
import { translate } from '../../helpers/translation';
import EmptyContainer from '../styled/EmptyContainer';
import { useDispatch, useSelector } from '../../redux/hooks';
import { getStationDepartures, getStations } from '../../redux/stations/reducer';
import { stationsSelector } from '../../redux/stations/selectors';
import { websocketsIsOpenSelector } from '../../redux/websocket/selectors';

const Results = () => {
    const dispatch = useDispatch();
    const isOpen = useSelector(websocketsIsOpenSelector);
    const { error, fetching, selectedStation, query, stationDetails } = useSelector(stationsSelector);

    if (!isOpen) return <EmptyContainer role="status">{translate('offline')}</EmptyContainer>;

    if (fetching) {
        return (
            <EmptyContainer>
                <CircularProgress />
            </EmptyContainer>
        );
    }

    if (error) {
        return (
            <EmptyContainer role="status" sx={{ alignItems: 'center' }}>
                {translate(error)}
                {error === 'unavailable' && (selectedStation || query) && (
                    <Button
                        onClick={() =>
                            dispatch(selectedStation ? getStationDepartures(selectedStation) : getStations(query ?? ''))
                        }
                    >
                        Retry
                    </Button>
                )}
            </EmptyContainer>
        );
    }

    if (!selectedStation) {
        return <EmptyContainer>{translate('noStationSelected')}</EmptyContainer>;
    }

    if (!Object.keys(stationDetails).length) {
        return <EmptyContainer>{translate('noDepartures')}</EmptyContainer>;
    }

    return null;
};

export default Results;
