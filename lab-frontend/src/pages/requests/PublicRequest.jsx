import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle, ClipboardList, Plus, Send, Trash2 } from 'lucide-react';
import { publicRequestService } from '../../services/publicRequestService';
import { filterAnalysisCatalog } from '../../lib/analysisSearch';
import LocationFields from '../../components/common/LocationFields';
import IdTypeSelect from '../../components/common/IdTypeSelect';
import { identificationError, deliveryIdError } from '../../lib/identificacion';
import { todayInEcuador } from '../../lib/dates';
import cabaLogo from '../../assets/logos/caba-web.png';
import utmLogo from '../../assets/logos/utm-web.png';

const emptyForm = () => ({
  requesterName: '', cedulaRuc: '', address: '', tipoIdentificacion: 'CEDULA_RUC', province: '', canton: '', phone: '', email: '',
  researchTopic: '', tutor: '', conservation: '', sampleProvince: '', sampleCanton: '', sampleParish: '',
  sampleCollectedBy: '', sampleCollectedAt: '', sampleType: '', container: '', quantityPerContainer: '',
  observations: '', deliveredByName: '', deliveredByCedula: '', personalDataConsent: false, website: '',
});
const newSample = () => ({ key: `${Date.now()}-${Math.random()}`, sampleName: '', lote: '', fechaElaboracion: '', serviceCodes: [], analysisSearch: '', activeAnalysisIndex: 0, analysisOpen: false });

function Field({ label, name, value, onChange, required = false, type = 'text', maxLength, className = '', tabIndex, autoComplete, max }) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className="mb-1 block font-medium text-gray-700">{label}{required && ' *'}</span>
      <input
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        required={required}
        maxLength={maxLength}
        max={max}
        tabIndex={tabIndex}
        autoComplete={autoComplete}
        className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100"
      />
    </label>
  );
}

function PublicPanel({ title, children }) {
  return <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7"><h2 className="text-lg font-semibold text-green-800">{title}</h2>{children}</section>;
}

export function PublicRequestConfirmation() {
  const location = useLocation();
  const reference = location.state?.reference;
  return (
    <main className="min-h-screen bg-gray-50 px-4 py-12">
      <section className="mx-auto max-w-xl rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <CheckCircle className="mx-auto h-12 w-12 text-green-700" />
        <h1 className="mt-4 text-2xl font-bold text-green-800">Solicitud recibida</h1>
        <p className="mt-3 text-gray-700">Tu solicitud quedó pendiente de revisión por el laboratorio. La recepción no significa que haya sido aprobada ni que el análisis haya comenzado.</p>
        {reference && <p className="mt-4 rounded-lg bg-gray-50 p-3 font-mono text-sm">Referencia: {reference}</p>}
        <p className="mt-3 text-sm text-gray-600">El personal del laboratorio se comunicará contigo si necesita aclaraciones.</p>
        <Link to="/solicitud-publica" className="mt-6 inline-flex rounded-xl bg-green-700 px-5 py-2.5 font-medium text-white hover:bg-green-800">Volver al formulario</Link>
      </section>
    </main>
  );
}

export default function PublicRequest() {
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const [samples, setSamples] = useState([newSample()]);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sameLocation, setSameLocation] = useState(false);
  const [selfDelivery, setSelfDelivery] = useState(false);
  const errorRef = useRef(null);

  // El aviso está arriba y el botón abajo: sin esto parece que no pasa nada.
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [error]);

  useEffect(() => {
    let active = true;
    publicRequestService.getCatalog()
      .then(({ data }) => { if (active) setCatalog(Array.isArray(data) ? data : []); })
      .catch(() => { if (active) setError('No se pudo cargar el catálogo de análisis. Actualiza la página e inténtalo otra vez.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateField = (event) => setForm((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  const updateSample = (key, field, value) => setSamples((previous) => previous.map((sample) => sample.key === key ? { ...sample, [field]: value } : sample));
  const toggleAnalysis = (sample, code) => setSamples((previous) => previous.map((item) => item.key === sample.key ? {
    ...item,
    serviceCodes: item.serviceCodes.includes(code) ? item.serviceCodes.filter((value) => value !== code) : [...item.serviceCodes, code],
    analysisSearch: '',
    activeAnalysisIndex: 0,
    analysisOpen: false,
  } : item));

  const getMatchingAnalyses = (query) => filterAnalysisCatalog(catalog, query);

  const handleAnalysisKeys = (event, sample, matching) => {
    if (event.key === 'ArrowDown' && matching.length) {
      event.preventDefault();
      updateSample(sample.key, 'activeAnalysisIndex', (sample.activeAnalysisIndex + 1) % matching.length);
    } else if (event.key === 'ArrowUp' && matching.length) {
      event.preventDefault();
      updateSample(sample.key, 'activeAnalysisIndex', (sample.activeAnalysisIndex - 1 + matching.length) % matching.length);
    } else if (event.key === 'Enter' && sample.analysisOpen && matching.length) {
      event.preventDefault();
      toggleAnalysis(sample, matching[sample.activeAnalysisIndex]?.code || matching[0].code);
    } else if (event.key === 'Escape') {
      updateSample(sample.key, 'analysisOpen', false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (samples.some((sample) => !sample.sampleName.trim() || sample.serviceCodes.length === 0)) {
      setError('Cada muestra necesita identificación y al menos un análisis solicitado.');
      return;
    }
    const identification = identificationError(form.cedulaRuc, form.tipoIdentificacion)
      || (!selfDelivery && deliveryIdError(form.deliveredByCedula));
    if (identification) {
      setError(identification);
      return;
    }
    setSaving(true);
    try {
      const { data } = await publicRequestService.submit({
        ...form,
        ...(sameLocation ? { sampleProvince: form.province, sampleCanton: form.canton } : {}),
        ...(selfDelivery ? { deliveredByName: form.requesterName, deliveredByCedula: form.cedulaRuc } : {}),
        personalDataConsent: true,
        sampleCollectedAt: form.sampleCollectedAt || null,
        samples: samples.map(({ sampleName, lote, fechaElaboracion, serviceCodes }) => ({
          sampleName: sampleName.trim(), lote, fechaElaboracion: fechaElaboracion || null, serviceCodes,
        })),
      });
      navigate('/solicitud-publica/confirmacion', { state: { reference: data.reference } });
    } catch (requestError) {
      const issues = requestError.response?.data?.issues?.map((issue) => issue.message).join('\n');
      setError(issues || requestError.response?.data?.message || 'No se pudo enviar la solicitud. Inténtalo nuevamente.');
    } finally { setSaving(false); }
  };

  if (loading) return <main className="min-h-screen bg-gray-50 p-8 text-center text-gray-600">Cargando formulario…</main>;

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-4 shadow-sm">
          <img src={cabaLogo} alt="CABA, Centro de Análisis Biológico y Agroalimentario" className="h-16 w-auto sm:h-20" />
          <img src={utmLogo} alt="Universidad Técnica de Manabí" className="h-10 w-auto sm:h-12" />
        </div>
        <header className="rounded-2xl bg-green-800 p-6 text-white sm:p-8">
          <div className="flex items-center gap-3"><ClipboardList className="h-8 w-8" /><div><h1 className="text-2xl font-bold">Solicitud de análisis</h1><p className="mt-1 text-sm text-green-100">Completa tus datos y los de las muestras para que el laboratorio revise tu pedido.</p></div></div>
        </header>
        {error && <div ref={errorRef} role="alert" className="whitespace-pre-line rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-5">
          <PublicPanel title="1. Datos del solicitante">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Persona o empresa" name="requesterName" value={form.requesterName} onChange={updateField} required maxLength={200} className="sm:col-span-2" />
              <IdTypeSelect value={form.tipoIdentificacion} onChange={(value) => setForm((previous) => ({ ...previous, tipoIdentificacion: value }))} />
              <Field label={form.tipoIdentificacion === 'PASAPORTE' ? 'Número de pasaporte' : 'Cédula o RUC'} name="cedulaRuc" value={form.cedulaRuc} onChange={updateField} required maxLength={30} />
              <LocationFields province={form.province} canton={form.canton} required onChange={({ province, canton }) => setForm((previous) => ({ ...previous, province, canton }))} />
              <Field label="Dirección" name="address" value={form.address} onChange={updateField} required maxLength={500} className="sm:col-span-2" />
              <Field label="Teléfono" name="phone" value={form.phone} onChange={updateField} required maxLength={32} />
              <Field label="Correo electrónico" name="email" value={form.email} onChange={updateField} required type="email" maxLength={254} />
              <Field label="Tema de investigación" name="researchTopic" value={form.researchTopic} onChange={updateField} maxLength={2000} className="sm:col-span-2" />
              <Field label="Tutor" name="tutor" value={form.tutor} onChange={updateField} maxLength={300} />
            </div>
          </PublicPanel>

          <PublicPanel title="2. Datos compartidos de las muestras">
            <p className="text-sm text-gray-600">Estos datos aplican a todas las muestras de este envío.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm"><span className="mb-1 block font-medium text-gray-700">Conservación *</span><select name="conservation" value={form.conservation} onChange={updateField} required className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5"><option value="">Selecciona</option><option value="AMBIENTE">Ambiente</option><option value="REFRIGERADA">Refrigerada</option><option value="CONGELADA">Congelada</option></select></label>
              <Field label="Tipo de muestra" name="sampleType" value={form.sampleType} onChange={updateField} required maxLength={300} />
              <label className="flex items-center gap-2 text-sm text-gray-700 sm:col-span-2"><input type="checkbox" checked={sameLocation} onChange={(event) => setSameLocation(event.target.checked)} className="accent-green-700" />La muestra es de la misma provincia y cantón del solicitante</label>
              {!sameLocation && <LocationFields suffix=" de procedencia" province={form.sampleProvince} canton={form.sampleCanton} required onChange={({ province, canton }) => setForm((previous) => ({ ...previous, sampleProvince: province, sampleCanton: canton }))} />}
              <Field label="Parroquia" name="sampleParish" value={form.sampleParish} onChange={updateField} maxLength={120} />
              <Field label="Responsable de la toma" name="sampleCollectedBy" value={form.sampleCollectedBy} onChange={updateField} maxLength={200} />
              <Field label="Fecha de toma" name="sampleCollectedAt" value={form.sampleCollectedAt} onChange={updateField} type="date" max={todayInEcuador()} />
              <Field label="Envase" name="container" value={form.container} onChange={updateField} maxLength={300} />
              <Field label="Cantidad por envase" name="quantityPerContainer" value={form.quantityPerContainer} onChange={updateField} maxLength={200} />
            </div>
          </PublicPanel>

          <PublicPanel title="3. Muestras y análisis solicitados">
            <div className="space-y-4">
              {samples.map((sample, index) => (
                <article key={sample.key} className="space-y-4 rounded-xl border border-gray-200 p-4">
                  <div className="flex items-center justify-between"><h3 className="font-semibold text-gray-800">Muestra {index + 1}</h3><button type="button" onClick={() => setSamples((previous) => previous.length > 1 ? previous.filter((item) => item.key !== sample.key) : previous)} disabled={samples.length === 1} className="rounded-lg p-2 text-red-700 disabled:opacity-40" aria-label="Quitar muestra"><Trash2 className="h-4 w-4" /></button></div>
                  <div className="grid gap-4 sm:grid-cols-2"><Field label="Identificación / tratamiento" value={sample.sampleName} onChange={(event) => updateSample(sample.key, 'sampleName', event.target.value)} required maxLength={300} /><Field label="Lote" value={sample.lote} onChange={(event) => updateSample(sample.key, 'lote', event.target.value)} maxLength={300} /><Field label="Fecha de elaboración" value={sample.fechaElaboracion} onChange={(event) => updateSample(sample.key, 'fechaElaboracion', event.target.value)} type="date" max={todayInEcuador()} /></div>
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium text-gray-700">Análisis solicitados * (puedes elegir varios)</legend>
                    {catalog.length === 0 ? <p className="text-sm text-amber-700">No hay análisis activos disponibles actualmente.</p> : <>
                      {sample.serviceCodes.length > 0 && <div className="mb-3 flex flex-wrap gap-2" aria-label={`Análisis seleccionados para la muestra ${index + 1}`}>
                        {sample.serviceCodes.map((code) => {
                          const selectedService = catalog.find((service) => service.code === code);
                          return <span key={code} className="inline-flex max-w-full items-center gap-2 rounded-full bg-green-50 px-3 py-1.5 text-xs text-green-900 ring-1 ring-green-200">
                            <span className="break-words">{selectedService?.name || code} · {code}{selectedService?.area ? ` · ${selectedService.area}` : ''}</span>
                            <button type="button" onClick={() => toggleAnalysis(sample, code)} aria-label={`Quitar ${selectedService?.name || code}`} className="shrink-0 rounded-full px-1 font-bold hover:bg-green-100">×</button>
                          </span>;
                        })}
                      </div>}
                      <label className="block text-sm font-medium text-gray-700" htmlFor={`analysis-search-${index}`}>Buscar análisis</label>
                      <input
                        id={`analysis-search-${index}`}
                        type="search"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded={sample.analysisOpen}
                        aria-controls={`analysis-options-${index}`}
                        aria-activedescendant={sample.analysisOpen ? `analysis-option-${index}-${sample.activeAnalysisIndex}` : undefined}
                        value={sample.analysisSearch}
                        onFocus={() => updateSample(sample.key, 'analysisOpen', true)}
                        onChange={(event) => setSamples((previous) => previous.map((item) => item.key === sample.key ? { ...item, analysisSearch: event.target.value, activeAnalysisIndex: 0, analysisOpen: true } : item))}
                        onKeyDown={(event) => handleAnalysisKeys(event, sample, getMatchingAnalyses(sample.analysisSearch))}
                        placeholder="Escribe nombre, código o grupo…"
                        className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100"
                      />
                      {sample.analysisOpen && <div id={`analysis-options-${index}`} role="listbox" aria-label="Análisis disponibles" className="mt-1 max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-md">
                        {getMatchingAnalyses(sample.analysisSearch).length === 0 ? <p className="p-3 text-sm text-gray-600">No se encontró ningún análisis.</p> : getMatchingAnalyses(sample.analysisSearch).map((service, optionIndex) => {
                          const selected = sample.serviceCodes.includes(service.code);
                          return <button
                            type="button"
                            role="option"
                            aria-selected={selected}
                            id={`analysis-option-${index}-${optionIndex}`}
                            key={service.code}
                            onMouseDown={(event) => event.preventDefault()}
                            onMouseEnter={() => updateSample(sample.key, 'activeAnalysisIndex', optionIndex)}
                            onClick={() => toggleAnalysis(sample, service.code)}
                            className={`flex w-full items-start justify-between gap-3 border-b border-gray-100 px-3 py-2.5 text-left last:border-0 hover:bg-green-50 ${sample.activeAnalysisIndex === optionIndex ? 'bg-green-50' : ''}`}
                          >
                            <span><span className="block text-sm font-medium text-gray-900">{service.name}</span><span className="mt-0.5 block text-xs text-gray-600">Grupo: {service.area || 'Sin grupo'} · Código: {service.code}</span></span>
                            <span className="shrink-0 text-xs text-green-800">{selected ? 'Seleccionado ✓' : 'Agregar'}</span>
                          </button>;
                        })}
                      </div>}
                    </>}
                  </fieldset>
                </article>
              ))}
            </div>
            <button type="button" onClick={() => setSamples((previous) => [...previous, newSample()])} disabled={samples.length >= 100} className="inline-flex items-center rounded-xl border border-green-700 px-4 py-2 text-sm font-medium text-green-800 disabled:opacity-40"><Plus className="mr-2 h-4 w-4" />Agregar muestra</button>
          </PublicPanel>

          <PublicPanel title="4. Observaciones y entrega">
            <div className="grid gap-4 sm:grid-cols-2"><label className="flex items-center gap-2 text-sm text-gray-700 sm:col-span-2"><input type="checkbox" checked={selfDelivery} onChange={(event) => setSelfDelivery(event.target.checked)} className="accent-green-700" />Entrego yo las muestras</label>{!selfDelivery && <><Field label="Nombre de quien entrega" name="deliveredByName" value={form.deliveredByName} onChange={updateField} maxLength={200} /><Field label="Cédula de quien entrega" name="deliveredByCedula" value={form.deliveredByCedula} onChange={updateField} maxLength={30} /></>}<Field label="Observaciones" name="observations" value={form.observations} onChange={updateField} maxLength={5000} className="sm:col-span-2" /></div>
            <label className="flex items-start gap-3 rounded-xl bg-gray-50 p-4 text-sm text-gray-700"><input type="checkbox" checked={form.personalDataConsent} onChange={(event) => setForm((previous) => ({ ...previous, personalDataConsent: event.target.checked }))} required className="mt-1 accent-green-700" /><span>Autorizo el tratamiento de los datos personales incluidos en este formulario para gestionar y dar seguimiento a esta solicitud. *</span></label>
            <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden"><Field label="Sitio web" name="website" value={form.website} onChange={updateField} tabIndex={-1} autoComplete="off" /></div>
            <p className="text-xs text-gray-500">El envío quedará pendiente de revisión. No crea una solicitud operativa ni inicia análisis.</p>
          </PublicPanel>

          <div className="flex justify-end"><button type="submit" disabled={saving || catalog.length === 0} className="inline-flex items-center rounded-xl bg-green-700 px-6 py-3 font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"><Send className="mr-2 h-4 w-4" />{saving ? 'Enviando…' : 'Enviar para revisión'}</button></div>
        </form>
      </div>
    </main>
  );
}
