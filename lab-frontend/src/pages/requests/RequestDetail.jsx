// pages/requests/RequestDetail.jsx
import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Package,
  FlaskConical,
  Calendar,
  Users,
  FileText,
  Clock,
  PlayCircle,
  CheckCircle,
  XCircle,
  AlertCircle,
  Download,
  ClipboardList,
} from "lucide-react";
import { requestService } from "../../services/requestService";
import { downloadDocument } from "../../lib/downloadDocument";
import { formatDate } from "../../lib/utils";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";
import Swal from "sweetalert2";
import { REVIEW_COLORS, REVIEW_LABELS } from "../../components/samples/reviewLabels";

const statusLabels = {
  EN_ESPERA: "En espera",
  OPEN: "Abierta",
  IN_PROGRESS: "En Progreso",
  READY_REPORT: "Listo para informe",
  DONE: "Completada",
  CANCELLED: "Cancelada",
};

const statusIcons = {
  EN_ESPERA: Clock,
  OPEN: Clock,
  IN_PROGRESS: PlayCircle,
  READY_REPORT: ClipboardList,
  DONE: CheckCircle,
  CANCELLED: XCircle,
};

const sampleStatusLabels = {
  EN_ESPERA: "En espera",
  EN_COLA: "En Cola",
  EN_PROCESO: "En Proceso",
  LISTO_PARA_INFORME: "Listo para Informe",
  TERMINADO: "Terminado",
};

function DetailField({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wider mb-1" style={{ color: '#777777' }}>{label}</p>
      <p className="text-sm break-words" style={{ color: '#333333' }}>{value || '—'}</p>
    </div>
  );
}

function displayDate(value) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('es-EC');
}

export default function RequestDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [request, setRequest] = useState(null);
  const [samples, setSamples] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState('');
  const [check, setCheck] = useState(null);
  const [checkError, setCheckError] = useState('');

  const loadRequestData = useCallback(async () => {
    try {
      const [requestRes, samplesRes] = await Promise.all([
        requestService.getById(id),
        requestService.getSamples(id),
      ]);
      setRequest(requestRes.data);
      setSamples(samplesRes.data);
      //eslint-disable-next-line
    } catch (error) {
      // Error cargando solicitud
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadCheck = useCallback(async () => {
    try {
      setCheck(await requestService.checkReport(id));
      setCheckError('');
    } catch (error) {
      setCheckError(error.response?.data?.message || 'No se pudo revisar el estado del informe.');
    }
  }, [id]);

  useEffect(() => {
    loadRequestData();
    loadCheck();
  }, [loadRequestData, loadCheck]);

  const preview = async () => {
    const tab = window.open('about:blank', '_blank');
    setDownloading('vista');
    try {
      const response = await requestService.previewReport(id);
      const url = URL.createObjectURL(response.data);
      if (tab) tab.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      tab?.close();
      let message = 'No se pudo generar la vista previa.';
      try { message = JSON.parse(await error.response.data.text()).message || message; } catch { /* sin mensaje legible */ }
      await Swal.fire({ icon: 'error', title: 'Vista previa no disponible', text: message, confirmButtonColor: '#009933' });
    }
    setDownloading('');
  };

  const download = async (kind, formato) => {
    setDownloading(`${kind}-${formato}`);
    const fetchFile = kind === 'informe' ? requestService.downloadReport : requestService.downloadRequestForm;
    await downloadDocument(() => fetchFile(id, formato), `${kind}-${request.requestNumber}.${formato}`);
    setDownloading('');
    if (kind === 'informe') loadCheck();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="w-12 h-12 border-4 rounded-full animate-spin mx-auto mb-4" style={{ borderColor: '#009933', borderTopColor: '#FFCC33' }}></div>
          <p className="text-sm" style={{ color: '#666666', fontFamily: "'Montserrat', sans-serif" }}>Cargando solicitud...</p>
        </div>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="text-center py-12">
        <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: '#F5F5F5' }}>
          <AlertCircle className="w-10 h-10" style={{ color: '#CCCCCC' }} />
        </div>
        <h3 className="text-lg font-medium mb-2" style={{ color: '#333333', fontFamily: "'Montserrat', sans-serif" }}>
          Solicitud no encontrada
        </h3>
        <p className="text-sm mt-2" style={{ color: '#666666' }}>
          La solicitud que buscas no existe o ha sido eliminada.
        </p>
        <Button onClick={() => navigate("/requests")} className="mt-4" style={{ backgroundColor: '#009933' }}>
          Volver a solicitudes
        </Button>
      </div>
    );
  }

  const StatusIcon = statusIcons[request.status] || Package;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header con navegación */}
      <div>
        <button
          onClick={() => navigate("/requests")}
          className="flex items-center mb-4 transition-colors group"
          style={{ color: '#666666' }}
          onMouseEnter={(e) => e.currentTarget.style.color = '#009933'}
          onMouseLeave={(e) => e.currentTarget.style.color = '#666666'}
        >
          <ArrowLeft className="w-4 h-4 mr-1 group-hover:-translate-x-1 transition-transform" />
          Volver a solicitudes
        </button>

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-xl flex items-center justify-center" style={{ backgroundColor: '#E8F5E9' }}>
              <Package className="w-7 h-7" style={{ color: '#009933' }} />
            </div>
            <div>
              <h1 className="text-2xl font-bold" style={{ color: '#009933', fontFamily: "'Trajan Pro Bold', serif" }}>
                Solicitud {request.requestNumber}
              </h1>
              <div className="flex items-center gap-2 mt-1 text-sm" style={{ color: '#666666' }}>
                <Calendar className="w-4 h-4" />
                <span>Creada el {formatDate(request.createdAt)}</span>
              </div>
            </div>
          </div>

          <Badge variant={
            request.status === 'OPEN' ? 'utm_green' :
            request.status === 'IN_PROGRESS' ? 'utm_gold' :
            request.status === 'READY_REPORT' ? 'utm_green' :
            request.status === 'DONE' ? 'utm_gray' :
            'utm_gray'
          } className="px-4 py-2 text-sm">
            <StatusIcon className="w-4 h-4 mr-2 inline" />
            {statusLabels[request.status] || request.status}
          </Badge>
        </div>
      </div>

      {/* Grid de información */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Tarjeta de información del cliente */}
        <div className="bg-white rounded-2xl border p-6 shadow-sm" style={{ borderColor: '#E5E5E5' }}>
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-5 h-5" style={{ color: '#666666' }} />
            <h2 className="text-lg font-semibold" style={{ color: '#009933', fontFamily: "'Montserrat', sans-serif" }}>
              Información del Cliente
            </h2>
          </div>

          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider mb-1" style={{ color: '#666666' }}>Cliente</p>
              <p className="font-medium" style={{ color: '#333333' }}>{request.client || "Cliente"}</p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wider mb-1" style={{ color: '#666666' }}>Cotización Origen</p>
              {request.quoteNumber ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg" style={{ backgroundColor: '#E8F5E9', color: '#009933' }}>
                  <FileText className="w-4 h-4" />
                  <span className="font-mono">{request.quoteNumber}</span>
                </div>
              ) : (
                request.status === 'EN_ESPERA' ? (
                  <div className="space-y-2">
                    <p className="italic" style={{ color: '#666666' }}>Pendiente de cotización</p>
                    <Button onClick={() => navigate(`/quotes/new?request=${request.id}`)}>Cotizar</Button>
                  </div>
                ) : (
                  <p className="italic" style={{ color: '#666666' }}>Sin cotización asociada</p>
                )
              )}
            </div>
          </div>
        </div>

        {/* Tarjeta de resumen de muestras */}
        <div className="bg-white rounded-2xl border p-6 shadow-sm" style={{ borderColor: '#E5E5E5' }}>
          <div className="flex items-center gap-2 mb-4">
            <FlaskConical className="w-5 h-5" style={{ color: '#666666' }} />
            <h2 className="text-lg font-semibold" style={{ color: '#009933', fontFamily: "'Montserrat', sans-serif" }}>
              Resumen de Muestras
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl p-4 text-center" style={{ backgroundColor: '#F9F9F9' }}>
              <p className="text-3xl font-bold" style={{ color: '#009933' }}>{samples.length}</p>
              <p className="text-sm mt-1" style={{ color: '#666666' }}>Total muestras</p>
            </div>

            <div className="rounded-xl p-4 text-center" style={{ backgroundColor: '#F9F9F9' }}>
              <p className="text-3xl font-bold" style={{ color: '#009933' }}>{samples.filter((s) => s.status === "EN_PROCESO").length}</p>
              <p className="text-sm mt-1" style={{ color: '#666666' }}>En proceso</p>
            </div>

            <div className="rounded-xl p-4 text-center" style={{ backgroundColor: '#F9F9F9' }}>
              <p className="text-3xl font-bold" style={{ color: '#009933' }}>{samples.filter((s) => s.status === "TERMINADO").length}</p>
              <p className="text-sm mt-1" style={{ color: '#666666' }}>Terminadas</p>
            </div>

            <div className="rounded-xl p-4 text-center" style={{ backgroundColor: '#FFF9E8' }}>
              <p className="text-3xl font-bold" style={{ color: '#FFCC33' }}>{samples.filter((s) => s.status === "LISTO_PARA_INFORME").length}</p>
              <p className="text-sm mt-1" style={{ color: '#666666' }}>Listas para informe</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-5" style={{ borderColor: '#E5E5E5' }}>
          <h2 className="text-lg font-semibold" style={{ color: '#009933' }}>Datos guardados del solicitante</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <DetailField label="Persona o empresa" value={request.solicitanteNombre || request.client} />
            <DetailField label="Cédula / RUC" value={request.solicitanteCedula} />
            <DetailField label="Dirección" value={request.solicitanteDireccion} />
            {request.solicitanteCiudad && <DetailField label="Ciudad" value={request.solicitanteCiudad} />}
            <DetailField label="Provincia" value={request.solicitanteProvincia} />
            <DetailField label="Cantón" value={request.solicitanteCanton} />
            <DetailField label="Teléfono" value={request.solicitanteTelefono} />
            <DetailField label="Correo" value={request.solicitanteCorreo} />
            <DetailField label="Tema de investigación" value={request.temaInvestigacion} />
            <DetailField label="Tutor" value={request.tutor} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-5" style={{ borderColor: '#E5E5E5' }}>
          <h2 className="text-lg font-semibold" style={{ color: '#009933' }}>Datos compartidos de las muestras</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <DetailField label="Conservación" value={request.conservacion} />
            <DetailField label="Tipo de muestra" value={request.tipoMuestra} />
            <DetailField label="Provincia de procedencia" value={request.procedenciaProvincia} />
            <DetailField label="Cantón de procedencia" value={request.procedenciaCanton} />
            <DetailField label="Parroquia" value={request.procedenciaParroquia} />
            <DetailField label="Responsable de toma" value={request.responsableToma} />
            <DetailField label="Fecha de toma" value={displayDate(request.fechaToma)} />
            <DetailField label="Envase" value={request.envase} />
            <DetailField label="Cantidad por envase" value={request.cantidadPorEnvase} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-5 lg:col-span-2" style={{ borderColor: '#E5E5E5' }}>
          <h2 className="text-lg font-semibold" style={{ color: '#009933' }}>Recepción y aceptación</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <DetailField label="Fecha de recepción" value={displayDate(request.fechaRecepcion)} />
            <DetailField label="Número de muestras" value={request.numeroMuestras ?? samples.length} />
            <DetailField label="Recibido por" value={request.recibidoPorNombre} />
            <DetailField label="Receptado por (laboratorio)" value={request.receptadoPor?.fullName} />
            <DetailField label="Entregado por" value={request.entregadoPorNombre} />
            <DetailField label="Cédula de quien entrega" value={request.entregadoPorCedula} />
            <DetailField label="Aceptación" value={request.aceptada == null ? '—' : request.aceptada ? 'Sí' : 'No'} />
            <DetailField label="Observaciones" value={request.observaciones} />
          </div>
        </div>
      </div>

      {/* Muestras Registradas */}
      <div className="bg-white rounded-2xl border p-6 shadow-sm" style={{ borderColor: '#E5E5E5' }}>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5" style={{ color: '#666666' }} />
            <h2 className="text-lg font-semibold" style={{ color: '#009933', fontFamily: "'Montserrat', sans-serif" }}>
              Muestras Registradas
            </h2>
          </div>

          <Badge variant="utm_green">
            {samples.length} {samples.length === 1 ? "muestra" : "muestras"}
          </Badge>
        </div>

        {samples.length === 0 ? (
          <div className="text-center py-12">
            <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: '#F5F5F5' }}>
              <Package className="w-10 h-10" style={{ color: '#CCCCCC' }} />
            </div>
            <p className="text-sm" style={{ color: '#666666' }}>No hay muestras registradas para esta solicitud</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {samples.map((sample) => (
              <div
                key={sample.id}
                // Una muestra en espera no tiene detalle de Producción.
                onClick={() => sample.status !== 'EN_ESPERA' && navigate(`/samples/${sample.id}`)}
                className={`group relative bg-white border rounded-xl p-5 hover:shadow-lg transition-all duration-200 ${sample.status === 'EN_ESPERA' ? '' : 'cursor-pointer'}`}
                style={{ borderColor: '#E5E5E5' }}
                onMouseEnter={(e) => e.currentTarget.style.borderColor = '#009933'}
                onMouseLeave={(e) => e.currentTarget.style.borderColor = '#E5E5E5'}
              >
                {/* Decoración de hover */}
                <div className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" style={{ background: 'linear-gradient(135deg, #E8F5E9 0%, #FFF9E8 100%)' }} />

                <div className="relative">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <FlaskConical className="w-5 h-5 flex-shrink-0" style={{ color: '#009933' }} />
                        <p className="font-mono font-medium truncate" style={{ color: '#009933' }}>{sample.sampleCode}</p>
                      </div>
                      <p className="text-sm mt-1 truncate" style={{ color: '#666666' }}>{sample.sampleName || "Sin nombre"}</p>
                    </div>
                  </div>

                  {sample.description && (
                    <p className="text-sm mb-3 line-clamp-2 p-2 rounded-lg" style={{ color: '#666666', backgroundColor: '#F9F9F9' }}>
                      {sample.description}
                    </p>
                  )}

                  {(sample.lote || sample.fechaElaboracion) && (
                    <div className="mt-3 text-xs space-y-1" style={{ color: '#666666' }}>
                      {sample.lote && <p><span className="font-medium">Lote:</span> {sample.lote}</p>}
                      {sample.fechaElaboracion && <p><span className="font-medium">Elaboración:</span> {displayDate(sample.fechaElaboracion)}</p>}
                    </div>
                  )}

                  {sample.services?.length > 0 && (
                    <div className="mt-3">
                      <p className="text-xs font-medium mb-1" style={{ color: '#666666' }}>Análisis solicitados</p>
                      <ul className="text-xs space-y-1" style={{ color: '#555555' }}>
                        {sample.services.map((service) => <li key={service.id}>• {service.serviceName}</li>)}
                      </ul>
                    </div>
                  )}

                  <div className="flex items-center justify-between mt-4">
                    <Badge variant={
                      sample.status === 'EN_COLA' ? 'utm_gray' :
                      sample.status === 'EN_PROCESO' ? 'utm_gold' :
                      sample.status === 'LISTO_PARA_INFORME' ? 'utm_green' :
                      sample.status === 'TERMINADO' ? 'utm_green' :
                      'utm_gray'
                    }>
                      {sampleStatusLabels[sample.status] || sample.status.replace("_", " ")}
                    </Badge>

                    <div className="flex items-center gap-1 text-xs" style={{ color: '#666666' }}>
                      <Calendar className="w-3 h-3" />
                      <span>{new Date(sample.receivedAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Timeline o historial */}
      <div className="bg-white rounded-2xl border p-6 shadow-sm" style={{ borderColor: '#E5E5E5' }}>
        <div className="flex items-center gap-2 mb-4">
          <Clock className="w-5 h-5" style={{ color: '#666666' }} />
          <h2 className="text-lg font-semibold" style={{ color: '#009933', fontFamily: "'Montserrat', sans-serif" }}>
            Historial de la Solicitud
          </h2>
        </div>

        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5" style={{ backgroundColor: '#E8F5E9' }}>
              <CheckCircle className="w-3 h-3" style={{ color: '#009933' }} />
            </div>
            <div>
              <p className="text-sm font-medium" style={{ color: '#333333' }}>Solicitud creada</p>
              <p className="text-xs" style={{ color: '#666666' }}>{formatDate(request.createdAt)}</p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5" style={{ backgroundColor: '#FFF9E8' }}>
              <Package className="w-3 h-3" style={{ color: '#FFCC33' }} />
            </div>
            <div>
              <p className="text-sm font-medium" style={{ color: '#333333' }}>
                {samples.length} muestras registradas
              </p>
              <p className="text-xs" style={{ color: '#666666' }}>Al momento del registro</p>
            </div>
          </div>
        </div>
      </div>

      {/* Informe de resultados: estado de cada ensayo y generación */}
      <div className="bg-white rounded-2xl border p-6 space-y-4" style={{ borderColor: '#E5E5E5' }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold" style={{ color: '#009933', fontFamily: "'Montserrat', sans-serif" }}>Informe de resultados</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={preview} disabled={Boolean(downloading) || !check?.ready} title={!check?.ready ? 'Disponible cuando todos los ensayos estén aprobados' : undefined}>
              {downloading === 'vista' ? 'Preparando…' : 'Vista previa'}
            </Button>
            {['pdf', 'docx'].map((formato) => (
              <Button key={formato} onClick={() => download('informe', formato)} disabled={Boolean(downloading) || !check?.ready} title={!check?.ready ? 'Se activa cuando todos los ensayos estén aprobados' : undefined}>
                <Download className="w-4 h-4 mr-2" />
                {downloading === `informe-${formato}` ? 'Generando...' : `Generar ${formato === 'pdf' ? 'PDF' : 'Word'}`}
              </Button>
            ))}
          </div>
        </div>

        {checkError && <p className="text-sm" style={{ color: '#B91C1C' }}>{checkError}</p>}

        {check && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase" style={{ color: '#666666' }}>
                    <th className="py-2 pr-4">Muestra</th>
                    <th className="py-2 pr-4">Ensayo</th>
                    <th className="py-2">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {check.analyses.map((a) => (
                    <tr key={a.id} className="border-t" style={{ borderColor: '#F0F0F0' }}>
                      <td className="py-2 pr-4">
                        <button type="button" className="underline" style={{ color: '#009933' }} onClick={() => navigate(`/samples/${a.sampleId}`)}>{a.sampleLabel}</button>
                      </td>
                      <td className="py-2 pr-4">{a.serviceName}</td>
                      <td className="py-2"><Badge className={REVIEW_COLORS[a.reviewStatus] || REVIEW_COLORS.PENDIENTE}>{REVIEW_LABELS[a.reviewStatus] || a.reviewStatus}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {check.blockers.length > 0 && (
              <div className="rounded-xl px-4 py-3 text-sm" style={{ backgroundColor: '#FEF2F2', color: '#B91C1C' }}>
                <p className="font-semibold mb-1">Antes de generar el informe:</p>
                <ul className="list-disc pl-5 space-y-0.5">{check.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
              </div>
            )}
            {check.warnings.length > 0 && (
              <div className="rounded-xl px-4 py-3 text-sm" style={{ backgroundColor: '#FFFBEB', color: '#92400E' }}>
                <p className="font-semibold mb-1">Revisa estas celdas, quedarán como «Por definir»:</p>
                <ul className="list-disc pl-5 space-y-0.5">{check.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              </div>
            )}
            {check.versions?.length > 0 && (
              <p className="text-xs" style={{ color: '#666666' }}>
                Versiones generadas: {check.versions.map((v) => `v${v.versionNumber} (${new Date(v.generatedAt).toLocaleDateString('es-EC')})`).join(', ')}
              </p>
            )}
          </>
        )}
      </div>

      {/* Botón para acciones adicionales */}
      <div className="flex flex-wrap items-center justify-end gap-4">
        {['solicitud'].map((kind) => (
          <div key={kind} className="flex items-center gap-2">
            <span className="text-sm font-medium" style={{ color: '#666666' }}>{kind === 'informe' ? 'Informe' : 'Solicitud'}</span>
            {['pdf', 'docx'].map((formato) => (
              <Button
                key={formato}
                onClick={() => download(kind, formato)}
                disabled={Boolean(downloading)}
              >
                <Download className="w-4 h-4 mr-2" />
                {downloading === `${kind}-${formato}` ? 'Generando...' : formato === 'pdf' ? 'PDF' : 'Word'}
              </Button>
            ))}
          </div>
        ))}
        <Button 
          variant="secondary" 
          onClick={() => navigate("/production")}
          className="transition-colors"
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#009933'; e.currentTarget.style.color = '#009933'; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#E5E5E5'; e.currentTarget.style.color = '#666666'; }}
        >
          <FlaskConical className="w-4 h-4 mr-2" />
          Ir a Producción
        </Button>
      </div>
    </div>
  );
}
