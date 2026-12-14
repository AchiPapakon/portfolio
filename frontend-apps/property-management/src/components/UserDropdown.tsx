import { useContext, useRef, useState } from 'react';
import PersonIcon from '@mui/icons-material/Person';
import { Box, Button, ClickAwayListener, Divider, Grow, MenuItem, MenuList, Paper, Popper } from '@mui/material';
import { useNavigate } from 'react-router';
import AppContext from '../store/app.context';
import SnackbarContext from '../store/snackbar/snackbar.context';
import { logout } from '../api';

const UserDropdown = () => {
    const [open, setOpen] = useState(false);
    const anchorRef = useRef<HTMLButtonElement>(null);
    const { clearSession, isAuthenticated, user } = useContext(AppContext);
    const { openSnackbar } = useContext(SnackbarContext);
    const navigate = useNavigate();

    const handleToggle = () => {
        setOpen((prevOpen) => !prevOpen);
    };

    const handleClose = (event: Event | React.SyntheticEvent) => {
        if (anchorRef.current?.contains(event.target as HTMLElement)) {
            return;
        }

        setOpen(false);
    };

    const handleListKeyDown = (event: React.KeyboardEvent) => {
        if (event.key === 'Tab') {
            event.preventDefault();
            setOpen(false);
        } else if (event.key === 'Escape') {
            setOpen(false);
        }
    };

    const handleLogoutClick = async () => {
        try {
            await logout();
            clearSession();
            navigate(`${import.meta.env.VITE_ROUTE_PATH}/register`);
        } catch {
            openSnackbar('Logout failed. Please try again.', 'error');
        }
    };

    return (
        <Box>
            <Button
                ref={anchorRef}
                onClick={handleToggle}
                sx={{ color: 'primary.contrastText' }}
                startIcon={<PersonIcon />}
            >
                {isAuthenticated ? user?.firstName : 'User'}
            </Button>
            <Popper
                open={open}
                anchorEl={anchorRef.current}
                role={undefined}
                placement="top-start"
                transition
                disablePortal
            >
                {({ TransitionProps }) => (
                    <Grow
                        // eslint-disable-next-line react/jsx-props-no-spreading
                        {...TransitionProps}
                        style={{
                            transformOrigin: 'top',
                        }}
                    >
                        <Paper>
                            <ClickAwayListener onClickAway={handleClose}>
                                {isAuthenticated ? (
                                    <MenuList autoFocusItem={open} onKeyDown={handleListKeyDown} onClick={handleClose}>
                                        <MenuItem onClick={() => navigate(`${import.meta.env.VITE_ROUTE_PATH}/`)}>
                                            Apartments
                                        </MenuItem>
                                        <Divider />
                                        <MenuItem
                                            onClick={() => navigate(`${import.meta.env.VITE_ROUTE_PATH}/settings`)}
                                        >
                                            Settings
                                        </MenuItem>
                                        <MenuItem onClick={handleLogoutClick}>Logout</MenuItem>
                                    </MenuList>
                                ) : (
                                    <MenuList autoFocusItem={open} onKeyDown={handleListKeyDown} onClick={handleClose}>
                                        <MenuItem
                                            onClick={() => navigate(`${import.meta.env.VITE_ROUTE_PATH}/register`)}
                                        >
                                            Register
                                        </MenuItem>
                                        <MenuItem onClick={() => navigate(`${import.meta.env.VITE_ROUTE_PATH}/login`)}>
                                            Login
                                        </MenuItem>
                                    </MenuList>
                                )}
                            </ClickAwayListener>
                        </Paper>
                    </Grow>
                )}
            </Popper>
        </Box>
    );
};

export default UserDropdown;
