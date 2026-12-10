import api from '../lib/axios';

export const externalRequestService = {
  getAll: (status = '') => api.get('/admin/external-requests', { params: status ? { status } : {} }),
  getById: (id) => api.get(`/admin/external-requests/${id}`),
  review: (id, reviewStatus, observation = '') => api.patch(`/admin/external-requests/${id}/review`, { reviewStatus, observation }),
};
