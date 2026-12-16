// pages/samples/SampleDetail.jsx
import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  FileText,
  Package,
  Calendar,
  User,
  CheckCircle,
  Clock,
  FlaskConical,
  Download,
} from "lucide-react";
import { sampleService } from "../../services/sampleService";
import SampleAnalysesTable from "../../components/samples/SampleAnalysesTable";
import ResultFormModal from "../../components/samples/ResultFormModal";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";
import { formatDate } from "../../lib/utils";
import { PDFDownloadLink } from "@react-pdf/renderer";
import { settingsService } from "../../services/settingsService";
import SampleReportPDF from "../../components/samples/SampleReportPDF";
import Swal from "sweetalert2";
import { useAuthStore } from "../../store/authStore";
import { generateSampleDocx } from "../../components/samples/SampleReportDOCX";
import utmLogo from "../../assets/logos/utm.png";
import cabaLogo from "../../assets/logos/logocaba.png";

const statusLabels = {
  EN_COLA: "En Cola",
  EN_PROCESO: "En Proceso",
  LISTO_PARA_INFORME: "Listo para Informe",
  TERMINADO: "Terminado",
};

const statusIcons = {
  EN_COLA: Clock,
  EN_PROCESO: FlaskConical,
  LISTO_PARA_INFORME: FileText,
  TERMINADO: CheckCircle,
};

export default function SampleDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [sample, setSample] = useState(null);
  const [analyses, setAnalyses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedAnalysis, setSelectedAnalysis] = useState(null);
  const [showResultModal, setShowResultModal] = useState(false);
  const [labInfo, setLabInfo] = useState(null);
  const { user } = useAuthStore();

  const loadSampleData = useCallback(async () => {
    try {
      const [sampleRes, analysesRes] = await Promise.all([
        sampleService.getById(id),
        sampleService.getAnalyses(id),
      ]);
      setSample(sampleRes.data);

      const allAnalyses = analysesRes.data;
      if (user?.role === "ANALYST") {
        setAnalyses(allAnalyses.filter((a) => a.assignedToId === user.id));
      } else {
        setAnalyses(allAnalyses);
      }

      if (user?.role === "ADMIN") {
        try {
          const labInfoRes = await settingsService.getLabInfo();
          setLabInfo(labInfoRes);
        } catch {
          // La información del laboratorio solo se usa en documentos de ADMIN.
        }
      }
    } catch {
      await Swal.fire({
        icon: "error",
        title: "Error",
        text: "No se pudo cargar la muestra.",
      });
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    loadSampleData();
    const interval = setInterval(loadSampleData, 30000);
    return () => clearInterval(interval);
  }, [loadSampleData]);

  const handleStatusChange = async (analysisId, newStatus) => {
    try {
      await sampleService.updateAnalysisStatus(analysisId, newStatus);

      await Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        icon: "success",
        text: "El estado del análisis ha sido actualizado correctamente.",
        timer: 1500,
        timerProgressBar: true,
      });

      loadSampleData();
    } catch {
      await Swal.fire({
        icon: "error",
        title: "Error",
        text: "No se pudo actualizar el estado del análisis.",
      });
    }
  };

  const handleRegisterResult = async (analysisId, resultData) => {
    try {
      await sampleService.registerResult(analysisId, resultData);
      setShowResultModal(false);
      setSelectedAnalysis(null);
      loadSampleData();
    } catch {
      await Swal.fire({
        icon: "error",
        title: "Error",
        text: "No se pudo registrar el resultado.",
      });
    }
  };

  const handleEmitReport = async () => {
    const result = await Swal.fire({
      title: "¿Emitir informe final?",
      text: "La muestra quedará en estado TERMINADO y no podrá modificarse.",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#009933",
      cancelButtonColor: "#666666",
      confirmButtonText: "Sí, emitir informe",
      cancelButtonText: "Cancelar",
      reverseButtons: true,
    });

    if (!result.isConfirmed) return;

    try {
      await sampleService.emitReport(id);

      await Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "¡Informe generado!",
        showConfirmButton: false,
        timer: 2000,
        timerProgressBar: true,
      });

      loadSampleData();
    } catch (error) {
      await Swal.fire({
        icon: "error",
        title: "Error",
        text: error.response?.data?.message || "No se pudo emitir el informe. Revisa los análisis y sus consumos.",
      });
    }
  };

  const handleDownloadResultsReport = async () => {
    try {
      const response = await sampleService.downloadResultsReport(id);
      const url = window.URL.createObjectURL(new Blob([response.data], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `informe-resultados-${sample.sampleCode}.pdf`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      let message = "No se pudo generar el informe de resultados.";
      try {
        message = JSON.parse(await error.response.data.text()).message || message;
      } catch { /* respuesta sin mensaje legible */ }
      await Swal.fire({ icon: "error", title: "Error", text: message });
    }
  };

  const handleDownloadDocx = async () => {
    await generateSampleDocx({
      sample,
      analyses,
      labInfo,
      utmLogoUrl: utmLogo,
      cabaLogoUrl: cabaLogo,
    });
  };


  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div
            className="w-12 h-12 border-4 rounded-full animate-spin mx-auto mb-4"
            style={{ borderColor: "#009933", borderTopColor: "#FFCC33" }}
          ></div>
          <p
            className="text-sm"
            style={{ color: "#666666", fontFamily: "'Montserrat', sans-serif" }}
          >
            Cargando muestra...
          </p>
        </div>
      </div>
    );
  }

  if (!sample) {
    return (
      <div className="text-center py-12">
        <div
          className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4"
          style={{ backgroundColor: "#F5F5F5" }}
        >
          <Package className="w-10 h-10" style={{ color: "#CCCCCC" }} />
        </div>
        <h3
          className="text-lg font-medium mb-2"
          style={{ color: "#333333", fontFamily: "'Montserrat', sans-serif" }}
        >
          Muestra no encontrada
        </h3>
        <p className="text-sm mt-2" style={{ color: "#666666" }}>
          La muestra que buscas no existe o ha sido eliminada.
        </p>
        <Button
          onClick={() => navigate("/production")}
          className="mt-4"
          style={{ backgroundColor: "#009933" }}
        >
          Volver a producción
        </Button>
      </div>
    );
  }

  const StatusIcon = statusIcons[sample.status] || Package;
  const allAnalysesDone = analyses.every((a) => a.status === "DONE");
  const canEmitReport =
    sample.status === "LISTO_PARA_INFORME" && allAnalysesDone;
  const todosCumplenConsumo = analyses.length > 0 && analyses.every((analysis) =>
    analysis.status === "DONE" && (
      analysis.noReactivesUsed ||
      analysis.movimientosReactivos?.some((movement) => movement.tipo === 'CONSUMO')
    )
  );
  const analysesMissingConsumption = analyses.filter((analysis) =>
    analysis.status === 'DONE' && !analysis.noReactivesUsed &&
    !analysis.movimientosReactivos?.some((movement) => movement.tipo === 'CONSUMO')
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header con navegación */}
      <div>
        <button
          onClick={() => navigate("/production")}
          className="flex items-center mb-4 transition-colors group"
          style={{ color: "#666666" }}
          onMouseEnter={(e) => (e.currentTarget.style.color = "#009933")}
          onMouseLeave={(e) => (e.currentTarget.style.color = "#666666")}
        >
          <ArrowLeft className="w-4 h-4 mr-1 group-hover:-translate-x-1 transition-transform" />
          Volver a producción
        </button>

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className="w-14 h-14 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: "#E8F5E9" }}
            >
              <Package className="w-7 h-7" style={{ color: "#009933" }} />
            </div>
            <div>
              <h1
                className="text-2xl font-bold"
                style={{
                  color: "#009933",
                  fontFamily: "'Trajan Pro Bold', serif",
                }}
              >
                Muestra {sample.sampleCode}
              </h1>
              <div
                className="flex items-center gap-2 mt-1 text-sm"
                style={{ color: "#666666" }}
              >
                <Calendar className="w-4 h-4" />
                <span>Recibida el {formatDate(sample.receivedAt)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Badge
              variant={
                sample.status === "EN_COLA"
                  ? "utm_gray"
                  : sample.status === "EN_PROCESO"
                    ? "utm_gold"
                    : sample.status === "LISTO_PARA_INFORME"
                      ? "utm_green"
                      : sample.status === "TERMINADO"
                        ? "utm_green"
                        : "utm_gray"
              }
              className="px-4 py-2 text-sm"
            >
              <StatusIcon className="w-4 h-4 mr-2 inline" />
              {statusLabels[sample.status] ||
                sample.status?.replace(/_/g, " ") ||
                "Sin estado"}
            </Badge>

            {canEmitReport && user.role === "ADMIN" && (
              <div className="flex flex-col items-end gap-1">
                <Button
                  onClick={handleEmitReport}
                  disabled={!todosCumplenConsumo}
                  className="shadow-sm"
                  style={{
                    backgroundColor: todosCumplenConsumo ? "#009933" : "#CCCCCC",
                  }}
                >
                  <FileText className="w-4 h-4 mr-2" />
                  Emitir Informe
                </Button>
                {!todosCumplenConsumo && (
                  <p className="text-xs" style={{ color: "#DC2626" }}>
                    {analysesMissingConsumption.length > 0
                      ? `Falta consumo o marcar «no usó reactivos»: ${analysesMissingConsumption.map((analysis) => `${analysis.service?.code} — ${analysis.service?.name}`).join('; ')}`
                      : 'Completa todos los análisis antes de emitir el informe.'}
                  </p>
                )}
              </div>
            )}
            {sample.status === "TERMINADO" && labInfo && (
              <Button
                variant="secondary"
                onClick={handleDownloadDocx}
                className="shadow-sm"
              >
                <Download className="w-4 h-4 mr-2" />
                Descargar Word
              </Button>
            )}
            {sample.status === "TERMINADO" && user?.role === "ADMIN" && (
              <Button
                variant="secondary"
                onClick={handleDownloadResultsReport}
                className="shadow-sm"
              >
                <Download className="w-4 h-4 mr-2" />
                Informe de resultados (PDF)
              </Button>
            )}
            {sample.status === "TERMINADO" && labInfo && user?.role === "ADMIN" && (
              <PDFDownloadLink
                document={
                  <SampleReportPDF
                    sample={sample}
                    analyses={analyses}
                    labInfo={labInfo}
                  />
                }
                fileName={`informe-${sample.sampleCode}.pdf`}
              >
                {({ loading: pdfLoading }) => (
                  <Button
                    variant="secondary"
                    disabled={pdfLoading}
                    className="shadow-sm"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    {pdfLoading ? "Generando..." : "Descargar PDF"}
                  </Button>
                )}
              </PDFDownloadLink>
            )}
          </div>
        </div>
      </div>

      {/* Grid de información */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Tarjeta de información de la muestra */}
        <div
          className="bg-white rounded-2xl border p-6 shadow-sm"
          style={{ borderColor: "#E5E5E5" }}
        >
          <div className="flex items-center gap-2 mb-4">
            <Package className="w-5 h-5" style={{ color: "#666666" }} />
            <h2
              className="text-lg font-semibold"
              style={{
                color: "#009933",
                fontFamily: "'Montserrat', sans-serif",
              }}
            >
              Información de la Muestra
            </h2>
          </div>

          <div className="space-y-4">
            <div>
              <p
                className="text-xs font-medium uppercase tracking-wider mb-1"
                style={{ color: "#666666" }}
              >
                Objetivo del Análisis
              </p>
              <p className="text-sm" style={{ color: "#333333" }}>
                {sample.objetivoAnalisis || (
                  <span className="italic" style={{ color: "#999999" }}>
                    Sin objetivo
                  </span>
                )}
              </p>
            </div>

            <div>
              <p
                className="text-xs font-medium uppercase tracking-wider mb-1"
                style={{ color: "#666666" }}
              >
                Cantidad Recibida
              </p>
              <p className="text-sm" style={{ color: "#333333" }}>
                {sample.cantidadRecibida || (
                  <span className="italic" style={{ color: "#999999" }}>
                    No especificada
                  </span>
                )}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <p
                  className="text-xs font-medium uppercase tracking-wider mb-1"
                  style={{ color: "#666666" }}
                >
                  Solicitud
                </p>
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4" style={{ color: "#666666" }} />
                  <span
                    className="font-mono text-sm"
                    style={{ color: "#009933" }}
                  >
                    {sample.requestNumber || "N/A"}
                  </span>
                </div>
              </div>

              <div>
                <p
                  className="text-xs font-medium uppercase tracking-wider mb-1"
                  style={{ color: "#666666" }}
                >
                  Cliente
                </p>
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4" style={{ color: "#666666" }} />
                  <span className="text-sm" style={{ color: "#333333" }}>
                    {sample.clientName || "N/A"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tarjeta de progreso */}
        <div
          className="bg-white rounded-2xl border p-6 shadow-sm"
          style={{ borderColor: "#E5E5E5" }}
        >
          <div className="flex items-center gap-2 mb-4">
            <CheckCircle className="w-5 h-5" style={{ color: "#666666" }} />
            <h2
              className="text-lg font-semibold"
              style={{
                color: "#009933",
                fontFamily: "'Montserrat', sans-serif",
              }}
            >
              Progreso de Análisis
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div
              className="rounded-xl p-4 text-center"
              style={{ backgroundColor: "#F9F9F9" }}
            >
              <p className="text-3xl font-bold" style={{ color: "#009933" }}>
                {analyses.length}
              </p>
              <p className="text-sm mt-1" style={{ color: "#666666" }}>
                Total análisis
              </p>
            </div>

            <div
              className="rounded-xl p-4 text-center"
              style={{ backgroundColor: "#F9F9F9" }}
            >
              <p className="text-3xl font-bold" style={{ color: "#009933" }}>
                {analyses.filter((a) => a.status === "DONE").length}
              </p>
              <p className="text-sm mt-1" style={{ color: "#666666" }}>
                Completados
              </p>
            </div>

            <div
              className="rounded-xl p-4 text-center"
              style={{ backgroundColor: "#FFF9E8" }}
            >
              <p className="text-3xl font-bold" style={{ color: "#FFCC33" }}>
                {analyses.filter((a) => a.status === "PENDING").length}
              </p>
              <p className="text-sm mt-1" style={{ color: "#666666" }}>
                Pendientes
              </p>
            </div>

            <div
              className="rounded-xl p-4 text-center"
              style={{ backgroundColor: "#FFF9E8" }}
            >
              <p className="text-3xl font-bold" style={{ color: "#FFCC33" }}>
                {analyses.filter((a) => a.status === "RUNNING").length}
              </p>
              <p className="text-sm mt-1" style={{ color: "#666666" }}>
                En proceso
              </p>
            </div>
          </div>

          {/* Barra de progreso */}
          {analyses.length > 0 && (
            <div className="mt-4">
              <div className="flex justify-between text-xs mb-1">
                <span style={{ color: "#666666" }}>Progreso general</span>
                <span style={{ color: "#009933" }}>
                  {Math.round(
                    (analyses.filter((a) => a.status === "DONE").length /
                      analyses.length) *
                      100,
                  )}
                  %
                </span>
              </div>
              <div
                className="w-full rounded-full h-2"
                style={{ backgroundColor: "#E5E5E5" }}
              >
                <div
                  className="h-2 rounded-full transition-all duration-300"
                  style={{
                    width: `${(analyses.filter((a) => a.status === "DONE").length / analyses.length) * 100}%`,
                    backgroundColor: "#009933",
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Análisis asignados */}
      <div
        className="bg-white rounded-2xl border p-6 shadow-sm"
        style={{ borderColor: "#E5E5E5" }}
      >
        <div className="flex items-center gap-2 mb-6">
          <FlaskConical className="w-5 h-5" style={{ color: "#666666" }} />
          <h2
            className="text-lg font-semibold"
            style={{ color: "#009933", fontFamily: "'Montserrat', sans-serif" }}
          >
            Análisis Asignados
          </h2>
          <Badge variant="utm_green" className="ml-auto">
            {analyses.length} {analyses.length === 1 ? "análisis" : "análisis"}
          </Badge>
        </div>

        <SampleAnalysesTable
          analyses={analyses}
          onStatusChange={handleStatusChange}
          onRegisterResult={(analysis) => {
            setSelectedAnalysis(analysis);
            setShowResultModal(true);
          }}
          readOnly={sample.status === "TERMINADO"}
          onReload={loadSampleData}
        />
      </div>

      {/* Modal de resultado */}
      {selectedAnalysis && (
        <ResultFormModal
          isOpen={showResultModal}
          onClose={() => {
            setShowResultModal(false);
            setSelectedAnalysis(null);
          }}
          analysis={selectedAnalysis}
          onSave={handleRegisterResult}
        />
      )}

    </div>
  );
}
