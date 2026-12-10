import axios from 'axios';

// Cliente separado: estas rutas son públicas y no deben leer ni adjuntar el token de sesión.
const publicApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: { 'Content-Type': 'application/json' },
  withCredentials: false,
});

export const publicRequestService = {
  getCatalog: () => publicApi.get('/public/requests/catalog'),
  submit: (data) => publicApi.post('/public/requests', data),
};
