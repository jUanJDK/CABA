import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, ClipboardList, Eye, RefreshCw, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import SubmissionActions from '../../components/requests/SubmissionActions';
import { externalRequestService } from '../../services/externalRequestService';
import { formatDate } from '../../lib/utils';

const statusNames = {
  PENDING_REVIEW: 'Pendiente de revisión',
  APPROVED: 'Aprobada',
  OBSERVED: 'Observada',
  REJECTED: 'Rechazada',
};

export default function ExternalRequestsInbox() {
  const [status, setStatus] = useState('PENDING_REVIEW');
  const [submissions, setSubmissions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingReview, setPendingReview] = useState('');
  const [reviewNote, setReviewNote] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await externalRequestService.getAll(status);
      setSubmissions(data);
    } catch (loadError) {
      setError(loadError.response?.data?.message || 'No se pudo cargar la bandeja de envíos externos.');
    } finally { setLoading(false); }
  }, [status]);

  const loadDetail = async (id) => {
    try {
      const { data } = await externalRequestService.getById(id);
      setSelected(data);
    } catch (detailError) {
      setError(detailError.response?.data?.message || 'No se pudo cargar el detalle.');
    }
  };

  useEffect(() => { loadList(); }, [loadList]);

  const beginReview = (reviewStatus) => {
    setPendingReview(reviewStatus);
    setReviewNote('');
    setError('');
    setNotice('');
  };

  const cancelReview = () => {
    setPendingReview('');
    setReviewNote('');
  };

  const review = async () => {
    if (!selected) return;
    if (!pendingReview) return;
    if (pendingReview === 'OBSERVED' && !reviewNote.trim()) {
      setError('Escribe la nota que ADMIN comunicará al cliente para guardar la observación.');
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data: updated } = await externalRequestService.review(selected.id, pendingReview, reviewNote.trim());
      setSelected((current) => current ? { ...current, ...updated } : current);
      if (updated.reviewStatus === 'APPROVED') await loadDetail(selected.id);
      setNotice(`El envío ${updated.reference} quedó ${statusNames[updated.reviewStatus].toLowerCase()}.`);
      cancelReview();
      try {
        const { data } = await externalRequestService.getAll(status);
        setSubmissions(data);
      } catch {
        setError('La decisión se guardó, pero no se pudo actualizar la lista. Pulsa «Actualizar» para recargarla.');
      }
    } catch (reviewError) {
      setError(reviewError.response?.data?.message || 'No se pudo guardar la decisión.');
    } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><Link to="/requests" className="mb-2 inline-flex items-center text-sm text-gray-600"><ArrowLeft className="mr-1 h-4 w-4" />Volver a Solicitudes</Link><h1 className="flex items-center gap-2 text-2xl font-bold text-green-800"><ClipboardList className="h-6 w-6" />Envíos externos</h1><p className="mt-1 text-sm text-gray-600">Revisa los pedidos públicos antes de continuar el flujo de trabajo.</p></div>
        <button onClick={loadList} className="inline-flex items-center rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm"><RefreshCw className="mr-2 h-4 w-4" />Actualizar</button>
      </div>

      <div className="flex flex-wrap gap-2">
        {Object.entries(statusNames).map(([key, label]) => <button key={key} onClick={() => setStatus(key)} className={`rounded-xl px-4 py-2 text-sm ${status === key ? 'bg-green-800 text-white' : 'border border-gray-300 bg-white text-gray-700'}`}>{label}</button>)}
      </div>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,0.9fr)]">
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          {loading ? <p className="p-6 text-sm text-gray-600">Cargando envíos…</p> : submissions.length === 0 ? <p className="p-6 text-sm text-gray-600">No hay envíos en este estado.</p> : <div className="divide-y divide-gray-100">{submissions.map((item) => <button key={item.id} onClick={() => loadDetail(item.id)} className={`block w-full p-4 text-left hover:bg-gray-50 ${selected?.id === item.id ? 'bg-green-50' : ''}`}><span className="flex items-center justify-between gap-2"><strong className="font-mono text-sm text-green-800">{item.reference}</strong><span className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-700">{statusNames[item.reviewStatus]}</span></span><span className="mt-2 block text-sm font-medium text-gray-800">{item.requesterName}</span><span className="mt-1 block text-xs text-gray-600">{item.email} · {item.phone}</span><span className="mt-1 block text-xs text-gray-500">{formatDate(item.createdAt)} · {item._count.samples} muestra(s)</span></button>)}</div>}
        </section>

        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          {!selected ? <div className="py-10 text-center text-sm text-gray-500"><Eye className="mx-auto mb-2 h-6 w-6" />Selecciona un envío para revisar sus datos.</div> : <>
            <div className="flex items-start justify-between gap-2"><div><p className="font-mono text-sm text-green-800">{selected.reference}</p><h2 className="text-lg font-semibold">{selected.requesterName}</h2><p className="text-sm text-gray-600">{selected.email} · {selected.phone}</p></div><span className="rounded-full bg-gray-100 px-2 py-1 text-xs">{statusNames[selected.reviewStatus]}</span></div>
            <div className="grid grid-cols-2 gap-2 text-sm"><p><b>Cédula/RUC:</b> {selected.cedulaRuc || '—'}</p>{selected.city && <p><b>Ciudad:</b> {selected.city}</p>}<p className="col-span-2"><b>Dirección:</b> {selected.address}</p><p><b>Provincia/Cantón:</b> {selected.province} / {selected.canton}</p><p><b>Tema:</b> {selected.researchTopic || '—'}</p><p><b>Tutor:</b> {selected.tutor || '—'}</p><p><b>Conservación:</b> {selected.conservation}</p><p><b>Procedencia:</b> {[selected.sampleProvince, selected.sampleCanton, selected.sampleParish].filter(Boolean).join(' / ')}</p><p><b>Tipo:</b> {selected.sampleType}</p><p><b>Envase / cantidad:</b> {[selected.container, selected.quantityPerContainer].filter(Boolean).join(' / ') || '—'}</p><p className="col-span-2"><b>Responsable / fecha de toma:</b> {[selected.sampleCollectedBy, selected.sampleCollectedAt ? formatDate(selected.sampleCollectedAt) : ''].filter(Boolean).join(' / ') || '—'}</p><p className="col-span-2"><b>Observaciones del solicitante:</b> {selected.observations || '—'}</p><p className="col-span-2"><b>Consentimiento:</b> {selected.personalDataConsent ? 'Aceptado' : 'No registrado'}</p></div>
            <div><h3 className="mb-2 font-semibold">Muestras y análisis</h3><div className="space-y-2">{selected.samples.map((sample, index) => <div key={sample.id} className="rounded-xl bg-gray-50 p-3 text-sm"><p className="font-medium">{index + 1}. {sample.sampleName}</p><p className="text-xs text-gray-600">Lote: {sample.lote || '—'} · Elaboración: {sample.fechaElaboracion ? formatDate(sample.fechaElaboracion) : '—'}</p><p className="mt-1">{sample.analyses.map(({ service }) => `${service.code} — ${service.name}${service.area ? ` (${service.area})` : ''}`).join('; ')}</p></div>)}</div></div>
            {selected.reviewObservation && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><b>Observación de ADMIN:</b> {selected.reviewObservation}</p>}
            {['PENDING_REVIEW', 'OBSERVED'].includes(selected.reviewStatus) && !pendingReview && <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-4"><button type="button" disabled={busy} onClick={() => beginReview('APPROVED')} className="inline-flex items-center rounded-lg bg-green-700 px-3 py-2 text-sm text-white disabled:opacity-50"><Check className="mr-1 h-4 w-4" />Aprobar</button><button type="button" disabled={busy} onClick={() => beginReview('OBSERVED')} className="rounded-lg border border-amber-500 px-3 py-2 text-sm text-amber-800 disabled:opacity-50">Observar</button><button type="button" disabled={busy} onClick={() => beginReview('REJECTED')} className="inline-flex items-center rounded-lg border border-red-300 px-3 py-2 text-sm text-red-700 disabled:opacity-50"><X className="mr-1 h-4 w-4" />Rechazar</button></div>}
            {pendingReview && <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
              <h3 className="font-semibold text-gray-800">Confirmar: {statusNames[pendingReview]}</h3>
              {pendingReview === 'APPROVED' ? <p className="text-sm text-gray-700">Cambiará el estado del envío. Después podrás crear el cliente y cotizar o registrar la muestra.</p> : <label className="block text-sm font-medium text-gray-700">{pendingReview === 'OBSERVED' ? 'Nota que ADMIN comunicará al cliente *' : 'Motivo de rechazo (opcional)'}<textarea value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={3000} rows={3} className="mt-1 w-full rounded-lg border border-gray-300 p-3 text-sm" placeholder={pendingReview === 'OBSERVED' ? 'Describe qué información necesita aclarar el cliente' : 'Puedes añadir una explicación'} /></label>}
              <div className="flex gap-2"><button type="button" disabled={busy || (pendingReview === 'OBSERVED' && !reviewNote.trim())} onClick={review} className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Guardando…' : 'Confirmar'}</button><button type="button" disabled={busy} onClick={cancelReview} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm">Cancelar</button></div>
            </div>}
            {selected.reviewStatus === 'APPROVED' && !pendingReview && <SubmissionActions key={selected.id} submission={selected} onChanged={loadDetail} />}
          </>}
        </section>
      </div>
    </div>
  );
}
