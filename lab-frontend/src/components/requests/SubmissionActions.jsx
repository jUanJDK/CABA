import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { externalRequestService } from '../../services/externalRequestService';

const primary = 'rounded-lg bg-green-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-50';
const secondary = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:opacity-50';
const link = 'font-medium text-green-800 underline';

// Pasos de un envío aprobado: cliente y después cotizar o registrar la muestra.
export default function SubmissionActions({ submission, onChanged }) {
  const navigate = useNavigate();
  const [match, setMatch] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState([]);
  const { id, client, quote, request } = submission;

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (actionError) {
      setError(actionError.response?.data?.message || 'No se pudo completar la acción.');
    } finally { setBusy(false); }
  };

  const searchClient = () => run(async () => {
    const { data } = await externalRequestService.getClientMatch(id);
    setMatch(data);
  });

  const confirmClient = (clientId) => run(async () => {
    const { data } = await externalRequestService.linkClient(id, clientId);
    setWarnings(data.warnings);
    setMatch(null);
    await onChanged(id);
  });

  return (
    <div className="space-y-3 border-t border-gray-200 pt-4">
      <h3 className="font-semibold text-gray-800">Siguiente paso</h3>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {warnings.map((warning) => <p key={warning} className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{warning}</p>)}

      {!client && !match && <button type="button" className={primary} disabled={busy} onClick={searchClient}>Crear cliente</button>}

      {!client && match?.matches.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm text-gray-700">Ya existe un cliente con la cédula {submission.cedulaRuc}. Confirma si es la misma persona. Sus datos no se modificarán.</p>
          {match.matches.map((found) => (
            <div key={found.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 p-3 text-sm">
              <span><b>{found.name}</b> · {found.cedula}{found.email ? ` · ${found.email}` : ''}{found.phone ? ` · ${found.phone}` : ''}</span>
              {found.isActive
                ? <button type="button" className={primary} disabled={busy} onClick={() => confirmClient(found.id)}>Usar este cliente</button>
                : <span className="text-red-700">Cliente desactivado: no se puede usar.</span>}
            </div>
          ))}
          <button type="button" className={secondary} disabled={busy} onClick={() => setMatch(null)}>Cancelar</button>
        </div>
      )}

      {!client && match && match.matches.length === 0 && (
        <div className="space-y-2">
          <p className="text-sm text-gray-700">No hay un cliente con la cédula {submission.cedulaRuc}. Se creará <b>{submission.requesterName}</b> con los datos del envío.</p>
          {match.related.map((other) => (
            <div key={other.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <span>Cédula y RUC de la misma persona: coincide con <b>{other.name}</b> ({other.cedula}). Sus datos no se modificarán.</span>
              {other.isActive
                ? <button type="button" className={primary} disabled={busy} onClick={() => confirmClient(other.id)}>Usar este cliente</button>
                : <span className="text-red-700">Cliente desactivado: no se puede usar.</span>}
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" className={primary} disabled={busy} onClick={() => confirmClient()}>Crear cliente nuevo</button>
            <button type="button" className={secondary} disabled={busy} onClick={() => setMatch(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {client && <p className="text-sm text-gray-700">Cliente: <b>{client.name}</b> · {client.cedula}</p>}
      {request && <p className="text-sm text-gray-700">Solicitud: <Link className={link} to={`/requests/${request.id}`}>{request.requestNumber}</Link></p>}
      {quote && <p className="text-sm text-gray-700">Cotización: <Link className={link} to={`/quotes/${quote.id}`}>{quote.quoteNumber}</Link></p>}

      {client && !client.isActive && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Este cliente está desactivado; no se puede continuar.</p>}
      {client?.isActive && !quote && !request && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} onClick={() => navigate(`/quotes/new?submission=${id}`)}>Cotizar</button>
            <button type="button" className={secondary} onClick={() => navigate(`/requests/new?submission=${id}`)}>Registrar muestra recibida</button>
          </div>
          <p className="text-xs text-gray-500">«Cotizar» si la muestra aún no llega. «Registrar muestra recibida» si ya está en el laboratorio: quedará en espera hasta tener precio aceptado.</p>
        </div>
      )}
      {request && !quote && <p className="text-xs text-gray-500">Abre la solicitud para cotizarla.</p>}
      {quote && !request && <p className="text-xs text-gray-500">Todavía no se puede registrar la llegada de una muestra ya cotizada.</p>}
    </div>
  );
}
