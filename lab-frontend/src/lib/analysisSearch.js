export function normalizeAnalysisSearch(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
}

export function filterAnalysisCatalog(catalog, query) {
  const search = normalizeAnalysisSearch(query);
  if (!search) return catalog;
  return catalog.filter((service) => [service.name, service.code, service.area]
    .some((value) => normalizeAnalysisSearch(value).includes(search)));
}
