import { useContext, useEffect, type JSX } from 'react';
import { CircularProgress } from '@mui/material';
import { Navigate } from 'react-router';
import AppContext from '../../store/app.context';
import { checkAuth } from '../../api';

interface PrivateRouteProps {
    children: JSX.Element;
    reverse?: boolean;
}

const PrivateRoute = ({ children, reverse = false }: PrivateRouteProps) => {
    const { clearSession, isAuthenticated, setIsAuthenticated, setUser } = useContext(AppContext);

    useEffect(() => {
        let active = true;
        const checkAuthStatus = async () => {
            const user = await checkAuth().catch(() => null);
            if (!active) return;

            if (user) {
                setIsAuthenticated(true);
                setUser(user);
            } else {
                clearSession();
            }
        };

        if (isAuthenticated === null) {
            checkAuthStatus();
        }

        return () => {
            active = false;
        };
    }, [clearSession, isAuthenticated, setIsAuthenticated, setUser]);

    if (isAuthenticated === null) {
        return <CircularProgress />;
    }

    if (reverse) {
        return !isAuthenticated ? children : <Navigate to={`${import.meta.env.VITE_ROUTE_PATH}/`} />;
    }

    return isAuthenticated ? children : <Navigate to={`${import.meta.env.VITE_ROUTE_PATH}/register`} />;
};

export default PrivateRoute;
