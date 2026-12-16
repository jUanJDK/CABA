import api from '../lib/axios';

export const acuerdoService = {
    generar: (quoteId, formato) => {
        return api.get(`/acuerdos/generar/${quoteId}`, { params: { formato }, responseType: 'blob' });
    },

    marcarFirmado: (clientId) => {
        return api.patch(`/acuerdos/firmar/${clientId}`);
    },

    getByCliente: (clientId) => {
        return api.get(`/acuerdos/cliente/${clientId}`);
    },
};