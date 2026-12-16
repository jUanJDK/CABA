import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ClipboardList, Plus, Trash2, AlertTriangle, FlaskConical } from 'lucide-react';
import Swal from 'sweetalert2';
import { clientService } from '../../services/clientService';
import { requestService } from '../../services/requestService';
import { serviceService } from '../../services/serviceService';
import { userService } from '../../services/userService';
import { externalRequestService } from '../../services/externalRequestService';
import { quoteService } from '../../services/quoteService';
import { filterAnalysisCatalog } from '../../lib/analysisSearch';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import LocationFields from '../../components/common/LocationFields';
import { todayInEcuador } from '../../lib/dates';

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const blankSample = () => ({
  key: `${Date.now()}-${Math.random()}`,
  sampleName: '',
  lote: '',
  fechaElaboracion: '',
  serviceIds: [],
});

// Datos del envío externo que pasan tal cual al formulario de solicitud.
const formFromSubmission = (data) => ({
  clientId: data.client?.id || '',
  solicitanteProvincia: data.province || '',
  solicitanteCanton: data.canton || '',
  temaInvestigacion: data.researchTopic || '',
  tutor: data.tutor || '',
  conservacion: data.conservation || '',
  procedenciaProvincia: data.sampleProvince || '',
  procedenciaCanton: data.sampleCanton || '',
  procedenciaParroquia: data.sampleParish || '',
  responsableToma: data.sampleCollectedBy || '',
  fechaToma: data.sampleCollectedAt?.slice(0, 10) || '',
  tipoMuestra: data.sampleType || '',
  envase: data.container || '',
  cantidadPorEnvase: data.quantityPerContainer || '',
  observaciones: data.observations || '',
  entregadoPorNombre: data.deliveredByName || '',
  entregadoPorCedula: data.deliveredByCedula || '',
});

const initialForm = () => ({
  modo: 'PENDIENTE',
  clientId: '',
  solicitanteProvincia: '',
  solicitanteCanton: '',
  temaInvestigacion: '',
  tutor: '',
  conservacion: '',
  procedenciaProvincia: '',
  procedenciaCanton: '',
  procedenciaParroquia: '',
  responsableToma: '',
  fechaToma: '',
  tipoMuestra: '',
  envase: '',
  cantidadPorEnvase: '',
  observaciones: '',
  recibidoPorNombre: '',
  entregadoPorNombre: '',
  entregadoPorCedula: '',
  receptadoPorId: '',
  aceptada: '',
  fechaRecepcion: today(),
});

// Datos de la ficha que se copian a la solicitud y se pueden corregir solo para este pedido.
const CONTACT_FIELDS = [
  ['solicitanteDireccion', 'Dirección', 'address'],
  ['solicitanteTelefono', 'Teléfono', 'phone'],
  ['solicitanteCorreo', 'Correo', 'email'],
];

function SourceNote({ value, source, origin }) {
  const [text, color] = String(value ?? '') === ''
    ? [source ? `Vaciado (antes: ${source})` : 'Falta llenar', source ? '#92400E' : '#6B7280']
    : !source ? ['Escrito ahora', '#1D4ED8']
      : value === source ? [origin, '#15803D'] : [`Corregido (antes: ${source})`, '#92400E'];
  return <p className="mt-1 text-xs" style={{ color }}>● {text}</p>;
}

// Muestras del formulario público; los análisis se limitan a lo cotizado.
function samplesForQuote(quote) {
  const submitted = quote.externalSubmission?.samples ?? [];
  if (!submitted.length) return [blankSample()];
  const left = new Map(quote.items.map((item) => [item.serviceId, item.quantity]));
  return submitted.map((sample) => {
    const fields = { sampleName: sample.sampleName || '', lote: sample.lote || '', fechaElaboracion: sample.fechaElaboracion?.slice(0, 10) || '' };
    const serviceIds = sample.analyses.map(({ serviceId }) => serviceId).filter((serviceId) => {
      const available = left.get(serviceId) || 0;
      if (available > 0) left.set(serviceId, available - 1);
      return available > 0;
    });
    return { key: `${Math.random()}`, ...fields, serviceIds, source: fields };
  });
}

// Análisis de una muestra limitados a lo cotizado; admite repeticiones.
function QuotedAnalyses({ items, selectedIds, used, onAdd, onRemove }) {
  return (
    <ul className="divide-y rounded-lg border">
      {items.map((item) => {
        const mine = selectedIds.filter((id) => id === item.serviceId).length;
        const left = item.quantity - (used[item.serviceId] || 0);
        return (
          <li key={item.serviceId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span>{item.serviceName}<span className="block text-xs text-gray-500">{left} de {item.quantity} sin asignar</span></span>
            <span className="flex items-center gap-2">
              <button type="button" className="h-8 w-8 rounded-lg border disabled:opacity-40" disabled={mine === 0} onClick={() => onRemove(item.serviceId)} aria-label={`Quitar ${item.serviceName}`}>−</button>
              <b>{mine}</b>
              <button type="button" className="h-8 w-8 rounded-lg border disabled:opacity-40" disabled={left <= 0} onClick={() => onAdd(item.serviceId)} aria-label={`Agregar ${item.serviceName}`}>+</button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Section({ title, children }) {
  return (
    <section className="bg-white rounded-2xl border p-5 sm:p-7 shadow-sm space-y-5" style={{ borderColor: '#E5E5E5' }}>
      <h2 className="text-lg font-semibold" style={{ color: '#009933', fontFamily: "'Montserrat', sans-serif" }}>{title}</h2>
      {children}
    </section>
  );
}

function AnalysisPicker({ services, selectedIds, onToggle }) {
  const [query, setQuery] = useState('');
  const matches = filterAnalysisCatalog(services, query);
  const selected = services.filter((service) => selectedIds.includes(service.id));
  return (
    <div className="space-y-2">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selected.map((service) => (
            <button type="button" key={service.id} onClick={() => onToggle(service.id)} title="Quitar análisis" className="rounded-full bg-green-50 border border-green-200 px-3 py-1 text-xs text-green-800">{service.name} ×</button>
          ))}
        </div>
      )}
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} placeholder="Buscar análisis por nombre, código o área" aria-label="Buscar análisis" className="w-full rounded-lg border px-3 py-2 text-sm" style={{ borderColor: '#E5E5E5' }} />
      {matches.length === 0 ? <p className="text-sm text-gray-600">No se encontró ningún análisis.</p> : (
        <div className="grid sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto">
          {matches.map((service) => (
            <label key={service.id} className="flex items-start gap-2 rounded-lg border p-3 text-sm cursor-pointer" style={{ borderColor: '#E5E5E5', color: '#444444' }}>
              <input type="checkbox" checked={selectedIds.includes(service.id)} onChange={() => onToggle(service.id)} className="mt-0.5 accent-green-700" />
              <span><span className="font-medium">{service.name}</span><span className="block text-xs text-gray-500">{service.code}</span></span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export default function NewRequest() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const submissionId = searchParams.get('submission');
  // Recepción de una cotización aceptada: no se llena nada que no exista.
  const quoteId = searchParams.get('quote');
  const [quote, setQuote] = useState(null);
  const [sources, setSources] = useState({});
  const [submissionNotice, setSubmissionNotice] = useState(null);
  const [form, setForm] = useState(() => ({ ...initialForm(), ...(quoteId ? { fechaRecepcion: '' } : {}) }));
  const [samples, setSamples] = useState([blankSample()]);
  const [clients, setClients] = useState([]);
  const [services, setServices] = useState([]);
  const [users, setUsers] = useState([]);
  const [loadingCatalogs, setLoadingCatalogs] = useState(true);
  const [saving, setSaving] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [formError, setFormError] = useState('');
  const [sameLocation, setSameLocation] = useState(false);
  const [selfDelivery, setSelfDelivery] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      clientService.getAll(), serviceService.getActive(), userService.getAll(),
      submissionId ? externalRequestService.getById(submissionId) : null,
      quoteId ? quoteService.getById(quoteId) : null,
    ])
      .then(([clientResult, serviceResult, userResult, submissionResult, quoteResult]) => {
        if (!active) return;
        if (quoteResult) {
          const data = quoteResult.data;
          if (data.status !== 'APPROVED') {
            setCatalogError('Esta cotización no se puede recibir. Vuelve a la cotización.');
          } else {
            const sent = data.externalSubmission;
            const client = clientResult.data.find((item) => item.id === data.clientId);
            const contact = sent
              ? { solicitanteDireccion: sent.address, solicitanteCiudad: sent.city, solicitanteTelefono: sent.phone, solicitanteCorreo: sent.email }
              : { ...Object.fromEntries(CONTACT_FIELDS.map(([name, , field]) => [name, client?.[field]])), solicitanteProvincia: client?.province, solicitanteCanton: client?.canton };
            const fromForm = sent ? formFromSubmission(sent) : {};
            delete fromForm.clientId;
            const prefilled = Object.fromEntries(Object.entries({ ...fromForm, ...contact }).map(([name, value]) => [name, value || '']));
            setQuote(data);
            setSources(prefilled);
            setForm((previous) => ({ ...previous, ...prefilled, clientId: data.clientId }));
            setSamples(samplesForQuote(data));
          }
        }
        if (submissionResult) {
          const data = submissionResult.data;
          const activeIds = new Set(serviceResult.data.map((service) => service.id));
          const requested = data.samples.flatMap((sample) => sample.analyses.map(({ service }) => service));
          setSubmissionNotice({
            reference: data.reference,
            removed: [...new Set(requested.filter((service) => !activeIds.has(service.id)).map((service) => service.name))],
          });
          setForm((previous) => ({ ...previous, ...formFromSubmission(data) }));
          setSamples(data.samples.map((sample) => ({
            key: sample.id,
            sampleName: sample.sampleName,
            lote: sample.lote || '',
            fechaElaboracion: sample.fechaElaboracion?.slice(0, 10) || '',
            serviceIds: sample.analyses.map(({ service }) => service.id).filter((id) => activeIds.has(id)),
          })));
        }
        setClients(clientResult.data.filter((client) => client.isActive || client.id === quoteResult?.data.clientId));
        setServices(serviceResult.data);
        setUsers(userResult.data || []);
      })
      .catch(() => {
        if (active) setCatalogError('No se pudieron cargar clientes, análisis o usuarios. Actualiza la página e inténtalo de nuevo.');
      })
      .finally(() => { if (active) setLoadingCatalogs(false); });
    return () => { active = false; };
  }, [submissionId, quoteId]);

  const selectedClient = clients.find((client) => client.id === form.clientId);

  const used = {};
  samples.forEach((sample) => sample.serviceIds.forEach((id) => { used[id] = (used[id] || 0) + 1; }));
  const unassigned = quote ? quote.items.reduce((total, item) => total + item.quantity - (used[item.serviceId] || 0), 0) : 0;

  // En la recepción de una cotización cada campo muestra de dónde salió.
  const sent = quote?.externalSubmission;
  const origin = sent ? 'Del formulario' : 'De la ficha del cliente';
  const withNote = (name, field) => (quoteId
    ? <div>{field}<SourceNote value={form[name]} source={sources[name]} origin={origin} /></div>
    : field);
  const sampleNote = (sample, name) => (quoteId && sample.source
    ? <SourceNote value={sample[name]} source={sample.source[name]} origin={origin} />
    : null);
  const editSampleAnalyses = (sampleKey, change) => {
    setSamples((previous) => previous.map((sample) => (
      sample.key === sampleKey ? { ...sample, serviceIds: change(sample.serviceIds) } : sample
    )));
    setFormError('');
  };

  const changeField = (event) => {
    const { name, value } = event.target;
    // Al elegir cliente se traen la provincia y el cantón de su ficha.
    const chosen = name === 'clientId' ? clients.find((client) => client.id === value) : null;
    setForm((previous) => ({
      ...previous,
      [name]: value,
      ...(name === 'clientId' ? { solicitanteProvincia: chosen?.province || '', solicitanteCanton: chosen?.canton || '' } : {}),
    }));
    setFormError('');
  };

  const changeSample = (sampleKey, field, value) => {
    setSamples((previous) => previous.map((sample) => (
      sample.key === sampleKey ? { ...sample, [field]: value } : sample
    )));
    setFormError('');
  };

  const toggleAnalysis = (sampleKey, serviceId) => {
    setSamples((previous) => previous.map((sample) => {
      if (sample.key !== sampleKey) return sample;
      const selected = sample.serviceIds.includes(serviceId);
      return {
        ...sample,
        serviceIds: selected
          ? sample.serviceIds.filter((id) => id !== serviceId)
          : [...sample.serviceIds, serviceId],
      };
    }));
    setFormError('');
  };

  const addSample = () => setSamples((previous) => [...previous, blankSample()]);
  const removeSample = (sampleKey) => {
    setSamples((previous) => previous.length > 1 ? previous.filter((sample) => sample.key !== sampleKey) : previous);
  };

  // Casillas «mismo lugar» y «entrego yo»: los datos se copian al guardar.
  const copied = () => ({
    ...(sameLocation ? { procedenciaProvincia: form.solicitanteProvincia, procedenciaCanton: form.solicitanteCanton } : {}),
    ...(selfDelivery && selectedClient ? { entregadoPorNombre: selectedClient.name, entregadoPorCedula: selectedClient.cedula } : {}),
  });

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selectedClient) {
      setFormError('Selecciona un cliente registrado.');
      return;
    }
    if (samples.some((sample) => !sample.sampleName.trim() || sample.serviceIds.length === 0)) {
      setFormError('Cada muestra necesita una identificación y al menos un análisis.');
      return;
    }

    if (quoteId && unassigned !== 0) {
      setFormError(`Faltan ${unassigned} análisis cotizados por asignar a una muestra.`);
      return;
    }

    setSaving(true);
    setFormError('');
    if (quoteId) {
      const reception = Object.fromEntries(Object.entries({ ...form, ...copied() }).filter(([name]) => name !== 'modo' && name !== 'clientId'));
      try {
        const response = await quoteService.convert(
          quoteId,
          samples.map(({ sampleName, lote, fechaElaboracion, cantidadRecibida, objetivoAnalisis, serviceIds }) => (
            { sampleName: sampleName.trim(), lote, fechaElaboracion, cantidadRecibida, objetivoAnalisis, serviceIds }
          )),
          { ...reception, aceptada: form.aceptada === 'true', fechaToma: form.fechaToma || null },
        );
        await Swal.fire({ icon: 'success', title: 'Recepción registrada', text: 'La cotización se convirtió en solicitud.', confirmButtonColor: '#009933' });
        navigate(`/requests/${response.data.requestId}`);
      } catch (error) {
        setFormError(error.response?.data?.issues?.map((issue) => `${issue.field}: ${issue.message}`).join('. ')
          || error.response?.data?.message || 'No se pudo guardar la recepción.');
      } finally {
        setSaving(false);
      }
      return;
    }
    const payload = {
      ...form,
      ...copied(),
      ...(submissionId ? { externalSubmissionId: submissionId } : {}),
      aceptada: form.aceptada === 'true',
      fechaToma: form.fechaToma || null,
      samples: samples.map(({ sampleName, lote, fechaElaboracion, serviceIds }) => ({
        sampleName: sampleName.trim(),
        lote,
        fechaElaboracion: fechaElaboracion || null,
        serviceIds,
      })),
    };

    try {
      const response = await requestService.create(payload);
      await Swal.fire({
        icon: 'success',
        title: 'Solicitud creada',
        text: `Se registró la solicitud ${response.data.requestNumber}. ${form.modo === 'PENDIENTE' ? 'Quedó en espera, pendiente de cotización.' : 'Pasó a Producción sin cotización.'}`,
        confirmButtonColor: '#009933',
      });
      navigate(`/requests/${response.data.id}`);
    } catch (error) {
      const message = error.response?.data?.issues?.map((issue) => issue.message).join('. ')
        || error.response?.data?.message
        || 'No se pudo guardar la solicitud.';
      setFormError(message);
    } finally {
      setSaving(false);
    }
  };

  if (loadingCatalogs) return <LoadingSpinner message="Cargando datos para la solicitud..." />;

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10">
      <div>
        <Link to={quoteId ? `/quotes/${quoteId}` : '/requests'} className="inline-flex items-center mb-4 text-sm" style={{ color: '#666666' }}>
          <ArrowLeft className="w-4 h-4 mr-1" /> {quoteId ? 'Volver a la cotización' : 'Volver a solicitudes'}
        </Link>
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl flex items-center justify-center" style={{ backgroundColor: '#E8F5E9' }}>
            <ClipboardList className="w-6 h-6" style={{ color: '#009933' }} />
          </div>
          <div>
            <h1 className="text-2xl font-bold" style={{ color: '#009933', fontFamily: "'Trajan Pro Bold', serif" }}>{quoteId ? 'Recepción de muestra' : 'Nueva solicitud de análisis'}</h1>
            <p className="text-sm mt-1" style={{ color: '#666666' }}>{quoteId ? `Cotización ${quote?.quoteNumber ?? ''}. Completa lo que falta antes de convertirla en solicitud.` : 'Registra una recepción de muestras para un cliente existente.'}</p>
          </div>
        </div>
      </div>

      {catalogError && <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">{catalogError}</div>}
      {!quoteId && clients.length === 0 && !catalogError && (
        <div className="rounded-xl border p-4 text-sm" style={{ borderColor: '#E5E5E5', color: '#666666' }}>
          Primero registra un cliente. <Link to="/clients/new" className="font-medium underline" style={{ color: '#009933' }}>Ir a Nuevo Cliente</Link>
        </div>
      )}
      {formError && <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">{formError}</div>}

      {submissionNotice && (
        <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          Datos cargados del envío <b>{submissionNotice.reference}</b>. Revísalos y completa la recepción.
          {submissionNotice.removed.length > 0 && <p className="mt-1 text-amber-800">Ya no están en el catálogo; elige otro análisis: {submissionNotice.removed.join(', ')}.</p>}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {!quoteId && <Section title="Tipo de registro">
          <div className="grid sm:grid-cols-2 gap-3">
            {[
              ['PENDIENTE', 'Pendiente de cotización', 'Queda en espera y no entra a Producción.'],
              ['SIN_COTIZACION', 'Sin cotización, caso especial', 'Trabajo interno sin cobro. Entra directo a Producción. Solo ADMIN.'],
            ].map(([value, title, help]) => (
              <label key={value} className="flex items-start gap-2 rounded-lg border p-3 text-sm cursor-pointer" style={{ borderColor: '#E5E5E5' }}>
                <input type="radio" name="modo" value={value} checked={form.modo === value} onChange={changeField} disabled={Boolean(submissionId) && value !== 'PENDIENTE'} className="mt-0.5 accent-green-700" />
                <span><span className="font-medium">{title}</span><span className="block text-xs text-gray-500">{help}</span></span>
              </label>
            ))}
          </div>
        </Section>}

        <Section title="1. Datos del cliente">
          {quoteId ? selectedClient && (
            <div className="space-y-4">
              <p className="rounded-xl p-4 text-sm" style={{ backgroundColor: '#F9F9F9', color: '#555555' }}><strong>Solicitante:</strong> {sent ? sent.requesterName : selectedClient.name} · <strong>Cédula / RUC:</strong> {(sent ? sent.cedulaRuc : selectedClient.cedula) || '—'}
                {sent && <span className="block text-xs">Del formulario {sent.reference}. Ficha del cliente: {selectedClient.name} · {selectedClient.cedula || '—'}</span>}</p>
              <div className="grid sm:grid-cols-2 gap-4">
                {CONTACT_FIELDS.map(([name, label]) => <div key={name}>{withNote(name, <Input label={label} name={name} value={form[name] ?? ''} onChange={changeField} maxLength={500} />)}</div>)}
              </div>
              <p className="text-xs text-gray-500">Corregir aquí cambia solo esta solicitud, no la ficha del cliente.</p>
            </div>
          ) : (
          <Select label="Cliente registrado *" name="clientId" value={form.clientId} onChange={changeField} required disabled={Boolean(submissionId)}>
            <option value="">Selecciona un cliente</option>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.name}{client.cedula ? ` — ${client.cedula}` : ''}</option>)}
          </Select>
          )}
          {!quoteId && selectedClient && (
            <div className="grid sm:grid-cols-2 gap-3 rounded-xl p-4 text-sm" style={{ backgroundColor: '#F9F9F9', color: '#555555' }}>
              <p><strong>Solicitante:</strong> {selectedClient.name}</p>
              <p><strong>Cédula / RUC:</strong> {selectedClient.cedula || '—'}</p>
              <p><strong>Dirección:</strong> {selectedClient.address || '—'}</p>
              <p><strong>Teléfono:</strong> {selectedClient.phone || '—'}</p>
              <p><strong>Correo:</strong> {selectedClient.email || '—'}</p>
              <p className="sm:col-span-2 text-xs">Estos datos se copian a la solicitud al guardarla.</p>
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            <LocationFields suffix=" del solicitante" required province={form.solicitanteProvincia} canton={form.solicitanteCanton}
              notes={{ province: withNote('solicitanteProvincia', null), canton: withNote('solicitanteCanton', null) }}
              onChange={({ province, canton }) => setForm((previous) => ({ ...previous, solicitanteProvincia: province, solicitanteCanton: canton }))} />
            {withNote('temaInvestigacion', <Input label="Tema de investigación" name="temaInvestigacion" value={form.temaInvestigacion} onChange={changeField} maxLength={2000} />)}
            {withNote('tutor', <Input label="Tutor" name="tutor" value={form.tutor} onChange={changeField} maxLength={500} />)}
          </div>
        </Section>

        <Section title="2. Datos compartidos de las muestras">
          <p className="text-sm" style={{ color: '#666666' }}>Estos datos aplican a todas las muestras de esta solicitud. Si cambian la conservación o la procedencia, crea otra solicitud.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {withNote('conservacion', <Select label="Conservación *" name="conservacion" value={form.conservacion} onChange={changeField} required>
              <option value="">Selecciona</option><option value="AMBIENTE">Ambiente</option><option value="REFRIGERADA">Refrigerada</option><option value="CONGELADA">Congelada</option>
            </Select>)}
            {withNote('tipoMuestra', <Input label="Tipo de muestra *" name="tipoMuestra" value={form.tipoMuestra} onChange={changeField} required maxLength={300} />)}
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={sameLocation} onChange={(event) => setSameLocation(event.target.checked)} className="accent-green-700" />La muestra es de la misma provincia y cantón del solicitante</label>
            {!sameLocation && <LocationFields suffix=" de procedencia" required province={form.procedenciaProvincia} canton={form.procedenciaCanton}
              notes={{ province: withNote('procedenciaProvincia', null), canton: withNote('procedenciaCanton', null) }}
              onChange={({ province, canton }) => setForm((previous) => ({ ...previous, procedenciaProvincia: province, procedenciaCanton: canton }))} />}
            {withNote('procedenciaParroquia', <Input label="Parroquia de procedencia" name="procedenciaParroquia" value={form.procedenciaParroquia} onChange={changeField} maxLength={200} />)}
            {withNote('responsableToma', <Input label="Responsable de toma" name="responsableToma" value={form.responsableToma} onChange={changeField} maxLength={300} />)}
            {withNote('fechaToma', <Input label="Fecha de toma" type="date" name="fechaToma" max={todayInEcuador()} value={form.fechaToma} onChange={changeField} />)}
            {withNote('envase', <Input label="Envase" name="envase" value={form.envase} onChange={changeField} maxLength={300} />)}
            {withNote('cantidadPorEnvase', <Input label="Cantidad por envase" name="cantidadPorEnvase" value={form.cantidadPorEnvase} onChange={changeField} maxLength={200} />)}
          </div>
        </Section>

        <Section title="3. Tipos de análisis y muestras">
          <div className="space-y-4">
            {samples.map((sample, index) => (
              <div key={sample.key} className="rounded-xl border p-4 sm:p-5 space-y-4" style={{ borderColor: '#E5E5E5' }}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-semibold" style={{ color: '#333333' }}>Muestra {index + 1}</h3>
                  <Button type="button" variant="secondary" onClick={() => removeSample(sample.key)} disabled={samples.length === 1} className="px-3" title="Eliminar muestra">
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div><Input label="Identificación / tratamiento *" value={sample.sampleName} onChange={(event) => changeSample(sample.key, 'sampleName', event.target.value)} required maxLength={300} />{sampleNote(sample, 'sampleName')}</div>
                  <div><Input label="Lote" value={sample.lote} onChange={(event) => changeSample(sample.key, 'lote', event.target.value)} maxLength={300} />{sampleNote(sample, 'lote')}</div>
                  <div><Input label="Fecha de elaboración" type="date" max={todayInEcuador()} value={sample.fechaElaboracion} onChange={(event) => changeSample(sample.key, 'fechaElaboracion', event.target.value)} />{sampleNote(sample, 'fechaElaboracion')}</div>
                </div>
                {quoteId && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Input label="Cantidad recibida" value={sample.cantidadRecibida ?? ''} onChange={(event) => changeSample(sample.key, 'cantidadRecibida', event.target.value)} maxLength={300} />
                    <Input label="Objetivo del análisis" value={sample.objetivoAnalisis ?? ''} onChange={(event) => changeSample(sample.key, 'objetivoAnalisis', event.target.value)} maxLength={2000} />
                  </div>
                )}
                <fieldset>
                  <legend className="text-sm font-medium mb-2" style={{ color: '#555555' }}>{quoteId ? 'Análisis cotizados * (asigna cada uno a una muestra)' : 'Análisis solicitados * (selecciona uno o más)'}</legend>
                  {quoteId ? (quote && <QuotedAnalyses items={quote.items} selectedIds={sample.serviceIds} used={used}
                    onAdd={(serviceId) => editSampleAnalyses(sample.key, (ids) => [...ids, serviceId])}
                    onRemove={(serviceId) => editSampleAnalyses(sample.key, (ids) => ids.filter((_, i) => i !== ids.lastIndexOf(serviceId)))} />)
                  : services.length === 0 ? <p className="text-sm text-amber-700">No hay análisis activos registrados en el catálogo.</p> : (
                    <AnalysisPicker services={services} selectedIds={sample.serviceIds} onToggle={(serviceId) => toggleAnalysis(sample.key, serviceId)} />
                  )}
                </fieldset>
              </div>
            ))}
          </div>
          <Button type="button" variant="secondary" onClick={addSample}>
            <Plus className="w-4 h-4 mr-2" /> Agregar muestra
          </Button>
          {samples.length > 26 && (
            <div className="flex gap-3 rounded-xl border p-4 text-sm" style={{ borderColor: '#F0D777', backgroundColor: '#FFF9E8', color: '#755B00' }}>
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <p>La solicitud tiene {samples.length} muestras. El documento imprimible continuará automáticamente en hojas adicionales.</p>
            </div>
          )}
        </Section>

        <Section title="4. Recepción y aceptación">
          <div className="grid sm:grid-cols-2 gap-4">
            {withNote('observaciones', <Input label="Observaciones" name="observaciones" value={form.observaciones} onChange={changeField} maxLength={5000} />)}
            {withNote('fechaRecepcion', <Input label="Fecha de recepción *" type="date" name="fechaRecepcion" max={todayInEcuador()} value={form.fechaRecepcion} onChange={changeField} required />)}
            {withNote('recibidoPorNombre', <Input label="Recibido por (nombre)" name="recibidoPorNombre" value={form.recibidoPorNombre} onChange={changeField} maxLength={300} />)}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selfDelivery} onChange={(event) => setSelfDelivery(event.target.checked)} className="accent-green-700" />Entrega el mismo solicitante</label>
            {!selfDelivery && withNote('entregadoPorNombre', <Input label="Entregado por (nombre)" name="entregadoPorNombre" value={form.entregadoPorNombre} onChange={changeField} maxLength={300} />)}
            {!selfDelivery && withNote('entregadoPorCedula', <Input label="Cédula de quien entrega" name="entregadoPorCedula" value={form.entregadoPorCedula} onChange={changeField} maxLength={30} />)}
            {withNote('receptadoPorId', <Select label="Receptado por (laboratorio) *" name="receptadoPorId" value={form.receptadoPorId} onChange={changeField} required>
              <option value="">Selecciona un usuario activo</option>
              {users.map((user) => <option key={user.id} value={user.id}>{user.fullName} · {user.role}</option>)}
            </Select>)}
            {withNote('aceptada', <Select label="Aceptación *" name="aceptada" value={form.aceptada} onChange={changeField} required>
              <option value="">Selecciona</option><option value="true">Sí</option><option value="false">No</option>
            </Select>)}
          </div>
          <p className="text-xs" style={{ color: '#666666' }}>El número de muestras se calcula automáticamente. Las firmas se dejan en blanco para firmar en papel.</p>
        </Section>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <Button type="button" variant="secondary" onClick={() => navigate(quoteId ? `/quotes/${quoteId}` : '/requests')}>Cancelar</Button>
          <Button type="submit" disabled={saving || (quoteId ? !quote : clients.length === 0 || services.length === 0) || users.length === 0}>
            <FlaskConical className="w-4 h-4 mr-2" /> {saving ? 'Guardando...' : quoteId ? 'Registrar recepción' : 'Crear solicitud'}
          </Button>
        </div>
      </form>
    </div>
  );
}
