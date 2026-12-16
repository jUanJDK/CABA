// pages/quotes/NewQuote.jsx
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { quoteService } from "../../services/quoteService";
import { clientService } from "../../services/clientService";
import { serviceService } from "../../services/serviceService";
import { requestService } from "../../services/requestService";
import { externalRequestService } from "../../services/externalRequestService";
import QuoteForm from "../quotes/QuoteForm";
import Swal from "sweetalert2";

export default function NewQuote() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const submissionId = searchParams.get("submission");
  const requestId = Number(searchParams.get("request")) || null;
  const [origin, setOrigin] = useState(null);
  const [clients, setClients] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {
    try {
      setLoading(true);
      setError("");

      const [clientsRes, servicesRes] = await Promise.all([
        clientService.getAll(),
        serviceService.getActive(),
      ]);

      const clientsData = clientsRes.data || [];
      const servicesData = servicesRes.data || [];

      setClients(clientsData.filter((client) => client.isActive));
      setServices(servicesData);
      setOrigin(await loadOrigin(clientsData, servicesData));

    } catch (error) {
      setError(error.response?.data?.message || error.message || "Error al cargar datos");
    } finally {
      setLoading(false);
    }
  };

  // Precarga cliente y análisis cuando la cotización nace de un envío o solicitud.
  const loadOrigin = async (clientsData, servicesData) => {
    if (!submissionId && !requestId) return null;
    let clientId;
    let label;
    let requested;
    if (submissionId) {
      const { data } = await externalRequestService.getById(submissionId);
      clientId = data.client?.id;
      label = `Envío externo ${data.reference}`;
      const byId = new Map();
      data.samples.flatMap((sample) => sample.analyses).forEach(({ service }) => {
        const item = byId.get(service.id) ?? { serviceId: service.id, serviceName: service.name, quantity: 0 };
        item.quantity += 1;
        byId.set(service.id, item);
      });
      requested = [...byId.values()];
    } else {
      const { data } = await requestService.getQuoteDraft(requestId);
      clientId = data.clientId;
      label = `Solicitud ${data.requestNumber}`;
      requested = data.items;
    }
    const activeIds = new Set(servicesData.map((service) => service.id));
    const client = clientsData.find((item) => item.id === clientId);
    return {
      label,
      initialData: {
        clientId,
        priceList: client?.email?.endsWith("@utm.edu.ec") ? "ESTUDIANTE" : "EXTERNO",
        items: requested.filter((item) => activeIds.has(item.serviceId)),
      },
      removed: requested.filter((item) => !activeIds.has(item.serviceId)).map((item) => item.serviceName),
    };
  };

  const handleSubmit = async (formData) => {
    try {
      setError("");
      const response = await quoteService.create({
        ...formData,
        ...(submissionId ? { externalSubmissionId: submissionId } : {}),
        ...(requestId ? { requestId } : {}),
      });
      const newQuoteId = response.data?.id || response.id;
      if (newQuoteId) {
        await Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'success',
          text: 'La cotización ha sido creada correctamente.',
          timer: 1000,
          timerProgressBar: true,
          showConfirmButton: false
        });
        navigate(`/quotes/${newQuoteId}`);
      } else {
        throw new Error("No se recibió el ID de la cotización");
      }
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.response?.data?.error ||
        error.message ||
        "Error al crear la cotización";
      
      await Swal.fire({
        icon: 'error',
        title: 'Error al crear cotización',
        text: message,
      });
      
      setError(message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="w-12 h-12 border-4 rounded-full animate-spin mx-auto mb-4" style={{ borderColor: '#009933', borderTopColor: '#FFCC33' }}></div>
          <p className="text-sm" style={{ color: '#666666', fontFamily: "'Montserrat', sans-serif" }}>
            Cargando datos para nueva cotización...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">

      {/* Mensaje de error */}
      {error && (
        <div className="mb-6 p-4 border rounded-xl flex items-start gap-3 animate-shake" style={{ backgroundColor: '#FEF2F2', borderColor: '#FEE2E2' }}>
          <svg className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: '#DC2626' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div className="flex-1">
            <p className="font-medium" style={{ color: '#991B1B' }}>Error al crear la cotización</p>
            <p className="text-sm mt-1" style={{ color: '#DC2626' }}>{error}</p>
            <button
              onClick={loadInitialData}
              className="mt-3 text-sm px-3 py-1 rounded-lg transition-colors"
              style={{ backgroundColor: '#FEE2E2', color: '#DC2626' }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#FECACA'; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#FEE2E2'; }}
            >
              Reintentar
            </button>
          </div>
        </div>
      )}

      {origin && (
        <div className="mb-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          Cotización de: <b>{origin.label}</b>. Revisa los análisis y el precio antes de guardar.
          {origin.removed.length > 0 && <p className="mt-1 text-amber-800">Ya no están en el catálogo y no se cargaron: {origin.removed.join(", ")}.</p>}
        </div>
      )}

      {/* Formulario */}
      {!error && (
        <QuoteForm
          initialData={origin?.initialData}
          lockClient={Boolean(origin)}
          clients={clients}
          services={services}
          onSubmit={handleSubmit}
          onCancel={() => navigate("/quotes")}
        />
      )}

      <style jsx>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          10%, 30%, 50%, 70%, 90% { transform: translateX(-2px); }
          20%, 40%, 60%, 80% { transform: translateX(2px); }
        }
        .animate-shake {
          animation: shake 0.5s ease-in-out;
        }
      `}</style>
    </div>
  );
}