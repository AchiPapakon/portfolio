import axios from 'axios';
import type { Apartment, CreateApartmentDto, User } from '../types';

const api = axios.create({
    baseURL: import.meta.env.VITE_REMOTE_HOST,
    withCredentials: true,
});

function requireUser(data: User): User {
    if (!Number.isSafeInteger(data?.id) || data.id <= 0 || typeof data.email !== 'string') {
        throw new Error('Invalid user response');
    }
    return data;
}

export const register = async (firstName: string, lastName: string, email: string, password: string) => {
    const response = await api.post('/auth/register', { firstName, lastName, email, password });

    return requireUser(response.data);
};

export const login = async (email: string, password: string) => {
    const response = await api.post('/auth/login', { email, password });
    return requireUser(response.data);
};

export const logout = async () => {
    const response = await api.post('/auth/logout');
    return response.data;
};

export const checkAuth = async () => {
    const response = await api.get('/auth/check');
    return requireUser(response.data);
};

export const getApartments = async (signal: AbortSignal) => {
    const response = await api.get('/apartments', { signal });
    if (!Array.isArray(response.data)) throw new Error('Invalid apartments response');
    return response.data;
};

interface updateUserData extends User {
    password?: string;
}

export const updateSelf = async (data: Partial<updateUserData>) => {
    const response = await api.put(`/auth/update`, data);
    return requireUser(response.data);
};

export const createApartment = async (data: CreateApartmentDto) => {
    const response = await api.post('/apartments', data);
    return response.data;
};

export const deleteApartment = async (id: number) => {
    const response = await api.delete(`/apartments/${id}`);
    return response.data;
};

export const updateApartment = async (id: number, data: Partial<Apartment>) => {
    const response = await api.put(`/apartments/${id}`, data);
    return response.data;
};
