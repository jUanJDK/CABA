import api from '../lib/axios';

const adaptQuoteFromBackend = (backendQuote) => {
  return {
    id: backendQuote.id,
    quoteNumber: backendQuote.quoteNumber,
    clientId: backendQuote.clientId,
    client: backendQuote.client?.name || 'Cliente',
    acuerdoFirmado: backendQuote.client?.acuerdoFirmado ?? false, // 👈
    fechaAcuerdo: backendQuote.client?.fechaAcuerdo ?? null,       // 👈
    priceList: backendQuote.priceList,
    ivaPercent: parseFloat(backendQuote.ivaPercent),
    subtotal: parseFloat(backendQuote.subtotal),
    ivaAmount: parseFloat(backendQuote.ivaAmount),
    total: parseFloat(backendQuote.total),
    discountType: backendQuote.discountType ?? null,
    discountValue:
      backendQuote.discountValue != null
        ? parseFloat(backendQuote.discountValue)
        : null,
    discountAmount: parseFloat(backendQuote.discountAmount) || 0,
    discountReason: backendQuote.discountReason ?? null,
    discountBy: backendQuote.discountBy?.fullName ?? null,
    discountAt: backendQuote.discountAt ?? null,
    validUntil: backendQuote.validUntil,
    status: backendQuote.status || 'DRAFT',
    createdAt: backendQuote.createdAt,
    externalSubmission: backendQuote.externalSubmission ?? null,
    items: (backendQuote.items || []).map(item => ({
      id: item.id,
      serviceId: item.serviceId,
      serviceName: item.service?.name || 'Servicio',
      serviceCode: item.service?.code,
      quantity: item.quantity,
      unitPriceApplied: parseFloat(item.unitPriceApplied),
      lineSubtotal: parseFloat(item.lineSubtotal)
    }))
  };
};

export const quoteService = {
  getAll: async () => {
    const response = await api.get('/quotes');
    const data = response.data || response;
    const quotes = Array.isArray(data) ? data : [];
    return { data: quotes.map(adaptQuoteFromBackend) };
  },

  getById: async (id) => {
    const response = await api.get(`/quotes/${id}`);
    const data = response.data || response;
    return { data: adaptQuoteFromBackend(data) };
  },

  create: async (data) => {
    return await api.post('/quotes', data);
  },

  convert: async (id, samplesData, reception) => {
    return await api.post(`/quotes/${id}/convert`, { samples: samplesData, reception });
  },

  updateStatus: async (id, status) => {
    return await api.patch(`/quotes/${id}/status`, { status });
  },

  update: (id, data) => api.put(`/quotes/${id}`, data),

  // Solo borradores sin solicitud ni acuerdo.
  remove: (id) => api.delete(`/quotes/${id}`),
};
