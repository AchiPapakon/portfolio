/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), ['VITE_', 'LOCALHOST_']);

    return {
        plugins: [react()],
        server: {
            https: {
                key: env.LOCALHOST_KEY?.replace(/\\n/g, '\n'),
                cert: env.LOCALHOST_CERT?.replace(/\\n/g, '\n'),
            },
        },
        base: env.VITE_ROUTE_PATH,
        test: {
            globals: true,
        },
    };
});
