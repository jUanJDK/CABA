// services/sampleService.js
import api from "../lib/axios";

const adaptSampleFromBackend = (backendSample) => {
  return {
    id: backendSample.id,
    sampleCode: backendSample.sampleCode,
    sampleName: backendSample.sampleName,
    objetivoAnalisis: backendSample.objetivoAnalisis,
    cantidadRecibida: backendSample.cantidadRecibida,
    status: backendSample.status,
    receivedAt: backendSample.receivedAt,
    requestId: backendSample.requestId,

    clientName:
      typeof backendSample.clientName === "string"
        ? backendSample.clientName
        : backendSample.request?.client?.name || "N/A",

    clientAddress:
      backendSample.request?.client?.address ||
      backendSample.request?.client?.city ||
      "N/A",
    clientPhone: backendSample.request?.client?.phone || "N/A",

    requestNumber:
      backendSample.requestNumber ||
      backendSample.request?.requestNumber ||
      "N/A",

    quoteNumber:
      backendSample.quoteNumber ||
      backendSample.request?.quote?.quoteNumber ||
      "N/A",
  };
};

const adaptSampleAnalysisFromBackend = (backendAnalysis) => {
  return {
    id: backendAnalysis.id,
    serviceId: backendAnalysis.serviceId,
    status: backendAnalysis.status,
    noReactivesUsed: backendAnalysis.noReactivesUsed === true,
    assignedTo: backendAnalysis.assignedTo || null,
    assignedToId: backendAnalysis.assignedToId || null,
    result: backendAnalysis.result
      ? {
          ...backendAnalysis.result,
          archivos: backendAnalysis.result.archivos || [],
        }
      : null,
    startedAt: backendAnalysis.startedAt || null,
    completedAt: backendAnalysis.completedAt || null,
    service: backendAnalysis.service || {
      name: backendAnalysis.serviceName || "Servicio",
      code: backendAnalysis.serviceCode || "N/A",
    },
    movimientosReactivos: backendAnalysis.movimientosReactivos || [],
  };
};

export const sampleService = {
  getKanban: async () => {
    const response = await api.get("/samples/kanban");
    const data = response.data || response;

    const adapted = Object.fromEntries(
      Object.entries(data).map(([status, samples]) => [
        status,
        Array.isArray(samples) ? samples.map(adaptSampleFromBackend) : [],
      ]),
    );

    return { data: adapted };
  },

  getById: async (id) => {
    const response = await api.get(`/samples/${id}`);
    const data = response.data || response;
    return { data: adaptSampleFromBackend(data) };
  },

  getAnalyses: async (sampleId) => {
    const response = await api.get(`/samples/${sampleId}/services`);
    const data = response.data || response;
    const analyses = Array.isArray(data) ? data : [];
    return { data: analyses.map(adaptSampleAnalysisFromBackend) };
  },

  updateAnalysisStatus: async (sampleServiceId, status) => {
    return await api.patch(
      `/samples/sample-services/${sampleServiceId}/status`,
      { status },
    );
  },

  updateNoReactivesUsed: async (sampleServiceId, noReactivesUsed) => {
    return await api.patch(
      `/samples/sample-services/${sampleServiceId}/no-reactives-used`,
      { noReactivesUsed },
    );
  },

  registerResult: async (sampleServiceId, formData) => {
    return await api.post(
      `/samples/sample-services/${sampleServiceId}/result`,
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      },
    );
  },

  emitReport: async (sampleId) => {
    return await api.post(`/samples/${sampleId}/emit-report`);
  },

  downloadResultsReport: async (sampleId) => {
    return await api.get(`/samples/${sampleId}/report-pdf`, { responseType: 'blob' });
  },

  assignAnalista: async (sampleServiceId, userId) => {
    return await api.patch(
      `/samples/sample-services/${sampleServiceId}/assign`,
      { userId },
    );
  },
};
