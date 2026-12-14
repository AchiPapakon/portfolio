import { Box, Grid, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { useContext, useEffect } from 'react';
import { isAxiosError } from 'axios';
import { getApartments } from '../../api';
import AppContext from '../../store/app.context';
import ModifyApartment from './ModifyApartment';

const ApartmentsList = () => {
    const { apartments, setApartments, clearSession } = useContext(AppContext);

    useEffect(() => {
        const controller = new AbortController();
        const fetchApartments = async () => {
            try {
                const newApartments = await getApartments(controller.signal);
                if (!controller.signal.aborted) setApartments(newApartments);
            } catch (error) {
                if (controller.signal.aborted) return;
                if (isAxiosError(error) && error.response?.status === 401) {
                    clearSession();
                } else {
                    console.error('Failed to load apartments.');
                }
            }
        };

        fetchApartments();
        return () => controller.abort();
    }, [clearSession, setApartments]);

    return (
        <Paper sx={{ width: '100%', mx: 'auto', p: 2, overflowX: 'auto' }}>
            <Grid container spacing={2}>
                <Typography variant="h4">Apartments List</Typography>
                <Box component="hr" width="100%" />
                <Table>
                    <TableHead>
                        <TableRow>
                            <TableCell>City</TableCell>
                            <TableCell>Street</TableCell>
                            <TableCell>Floor</TableCell>
                            <TableCell>Surface (m²)</TableCell>
                            <TableCell>Energy Class</TableCell>
                            <TableCell>Owner</TableCell>
                            <TableCell>Tenant</TableCell>
                            <TableCell />
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {apartments.map((apartment) => (
                            <TableRow key={apartment.id}>
                                <TableCell>{apartment.city ?? '-'}</TableCell>
                                <TableCell>{apartment.street ?? '-'}</TableCell>
                                <TableCell>{apartment.floor ?? '-'}</TableCell>
                                <TableCell>{apartment.surface ?? '-'}</TableCell>
                                <TableCell>{apartment.energyClass ?? '-'}</TableCell>
                                <TableCell>{apartment.owner ?? '-'}</TableCell>
                                <TableCell>{apartment.tenant ?? '-'}</TableCell>
                                <TableCell>
                                    <ModifyApartment mode="edit" apartment={apartment} />
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
                <ModifyApartment mode="create" />
            </Grid>
        </Paper>
    );
};

export default ApartmentsList;
