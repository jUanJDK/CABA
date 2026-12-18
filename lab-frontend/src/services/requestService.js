// services/requestService.js
import api from '../lib/axios';

const adaptRequestFromBackend = (backendRequest) => {
  return {
    id: backendRequest.id,
    requestNumber: backendRequest.requestNumber,
    clientId: backendRequest.clientId,
    client: typeof backendRequest.client === 'string'
      ? backendRequest.client
      : backendRequest.client?.name || 'Cliente',
    quoteId: backendRequest.quoteId,
    quoteNumber: backendRequest.quote?.quoteNumber ?? backendRequest.quoteNumber ?? null,
    status: backendRequest.status,
    createdAt: backendRequest.createdAt,
    updatedAt: backendRequest.updatedAt,
    solicitanteNombre: backendRequest.solicitanteNombre,
    solicitanteCedula: backendRequest.solicitanteCedula,
    solicitanteDireccion: backendRequest.solicitanteDireccion,
    solicitanteCiudad: backendRequest.solicitanteCiudad,
    solicitanteProvincia: backendRequest.solicitanteProvincia,
    solicitanteCanton: backendRequest.solicitanteCanton,
    solicitanteTelefono: backendRequest.solicitanteTelefono,
    solicitanteCorreo: backendRequest.solicitanteCorreo,
    temaInvestigacion: backendRequest.temaInvestigacion,
    tutor: backendRequest.tutor,
    conservacion: backendRequest.conservacion,
    procedenciaProvincia: backendRequest.procedenciaProvincia,
    procedenciaCanton: backendRequest.procedenciaCanton,
    procedenciaParroquia: backendRequest.procedenciaParroquia,
    responsableToma: backendRequest.responsableToma,
    fechaToma: backendRequest.fechaToma,
    tipoMuestra: backendRequest.tipoMuestra,
    envase: backendRequest.envase,
    cantidadPorEnvase: backendRequest.cantidadPorEnvase,
    observaciones: backendRequest.observaciones,
    recibidoPorNombre: backendRequest.recibidoPorNombre,
    entregadoPorNombre: backendRequest.entregadoPorNombre,
    entregadoPorCedula: backendRequest.entregadoPorCedula,
    receptadoPor: backendRequest.receptadoPor,
    aceptada: backendRequest.aceptada,
    fechaRecepcion: backendRequest.fechaRecepcion,
    numeroMuestras: backendRequest.numeroMuestras,
    samples: (backendRequest.samples || []).map(adaptSampleFromBackend),
  };
};

const adaptSampleFromBackend = (backendSample) => {
  return {
    id: backendSample.id,
    sampleCode: backendSample.sampleCode,
    sampleName: backendSample.sampleName,
    description: backendSample.description,
    lote: backendSample.lote,
    fechaElaboracion: backendSample.fechaElaboracion,
    status: backendSample.status,
    receivedAt: backendSample.receivedAt,
    services: (backendSample.services || []).map((sampleService) => ({
      id: sampleService.id,
      status: sampleService.status,
      serviceId: sampleService.serviceId,
      serviceName: sampleService.service?.name || 'Análisis',
    })),
  };
};

export const requestService = {
  getAll: async () => {
    const response = await api.get('/requests');
    const data = response.data || response;
    const requests = Array.isArray(data) ? data : [];
    return { data: requests.map(adaptRequestFromBackend) };
  },

  getById: async (id) => {
    const response = await api.get(`/requests/${id}`);
    const data = response.data || response;
    return { data: adaptRequestFromBackend(data) };
  },

  getSamples: async (requestId) => {
    const response = await api.get(`/requests/${requestId}/samples`);
    const data = response.data || response;
    const samples = Array.isArray(data) ? data : [];
    return { data: samples.map(adaptSampleFromBackend) };
  },

  create: async (data) => api.post('/requests', data),

  getQuoteDraft: async (id) => api.get(`/requests/${id}/quote-draft`),

  downloadRequestForm: async (id, formato) => api.get(`/requests/${id}/pdf`, { params: { formato }, responseType: 'blob' }),

  downloadReport: async (id, formato) => api.get(`/requests/${id}/report`, { params: { formato }, responseType: 'blob' }),

  previewReport: async (id) => api.get(`/requests/${id}/report`, { params: { formato: 'pdf', vista: 1 }, responseType: 'blob' }),

  checkReport: async (id) => {
    const response = await api.get(`/requests/${id}/report-check`);
    return response.data || response;
  },
};
