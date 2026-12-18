// components/samples/SampleAnalysesTable.jsx
import React, { useState } from "react";
import {
  Play,
  CheckCircle,
  FileText,
  AlertCircle,
  Download,
  FlaskConical,
  UserPlus,
} from "lucide-react";
import Badge from "../ui/Badge";
import Swal from "sweetalert2";
import RegistrarConsumoModal from "../inventario/RegistrarConsumoModal";
import AsignarAnalistaModal from "./AsignarAnalistaModal";
import ResultVersionPanel from "./ResultVersionPanel";
import { REVIEW_COLORS, REVIEW_LABELS } from "./reviewLabels";
import { useAuthStore } from "../../store/authStore";
import api from "../../lib/axios";
import { sampleService } from "../../services/sampleService";
import { formatQuantity, parseQuantity, UNIDADES as REACTIVO_UNIDADES } from "../../lib/reactivoUnits";

const statusColors = {
  PENDING: "bg-yellow-100 text-yellow-700 border-yellow-200",
  RUNNING: "bg-blue-100 text-blue-700 border-blue-200",
  DONE: "bg-green-100 text-green-700 border-green-200",
};

const statusLabels = {
  PENDING: "Pendiente",
  RUNNING: "En Proceso",
  DONE: "Completado",
};

export default function SampleAnalysesTable({
  analyses,
  onStatusChange,
  onRegisterResult,
  readOnly = false,
  onReload,
}) {
  const [expandedRow, setExpandedRow] = useState(null);
  const [showConsumoModal, setShowConsumoModal] = useState(false);
  const [analysisParaConsumo, setAnalysisParaConsumo] = useState(null);
  const [showAsignarModal, setShowAsignarModal] = useState(false);
  const [analysisParaAsignar, setAnalysisParaAsignar] = useState(null);
  const [updatingNoReactives, setUpdatingNoReactives] = useState(null);
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  // Responde sobre reactivos el analista asignado; ADMIN solo si el análisis no tiene analista.
  const answersReactives = (analysis) =>
    analysis.assignedToId ? analysis.assignedToId === user?.id : isAdmin;
  const hasConsumption = (analysis) =>
    (analysis.movimientosReactivos || []).some((movement) => movement.tipo === "CONSUMO");

  const toggleNoReactivesUsed = async (analysis, value) => {
    setUpdatingNoReactives(analysis.id);
    try {
      await sampleService.updateNoReactivesUsed(analysis.id, value);
      await onReload?.();
    } catch (error) {
      await Swal.fire({
        icon: "error",
        title: "No se pudo guardar",
        text: error.response?.data?.message || "Revisa el estado del análisis y sus consumos.",
        confirmButtonColor: "#009933",
      });
    } finally {
      setUpdatingNoReactives(null);
    }
  };

  const openEvidence = async (file) => {
    const preview = window.open("about:blank", "_blank");
    try {
      const response = await api.get(file.path, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      if (preview) preview.location.href = url;
      else {
        const link = document.createElement("a");
        link.href = url;
        link.download = file.filename;
        link.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      preview?.close();
      window.alert("No se pudo abrir el archivo. Comprueba que tu sesión siga activa y que tengas acceso al análisis.");
    }
  };

  if (!analyses || analyses.length === 0) {
    return (
      <div className="text-center py-12">
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
          style={{ backgroundColor: "#F9F9F9" }}
        >
          <AlertCircle className="w-8 h-8" style={{ color: "#CCCCCC" }} />
        </div>
        <p
          className="text-sm"
          style={{ color: "#666666", fontFamily: "'Montserrat', sans-serif" }}
        >
          No hay análisis asignados a esta muestra
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full">
        {/* Table Header */}
        <thead>
          <tr className="border-b" style={{ borderColor: "#E5E5E5" }}>
            <th
              className="px-6 py-4 text-left text-xs font-medium uppercase tracking-wider"
              style={{ color: "#666666" }}
            >
              Análisis
            </th>
            <th
              className="px-6 py-4 text-left text-xs font-medium uppercase tracking-wider"
              style={{ color: "#666666" }}
            >
              Estado
            </th>
            <th
              className="px-6 py-4 text-left text-xs font-medium uppercase tracking-wider"
              style={{ color: "#666666" }}
            >
              Asignado a
            </th>
            <th
              className="px-6 py-4 text-left text-xs font-medium uppercase tracking-wider"
              style={{ color: "#666666" }}
            >
              Resultado
            </th>
            <th
              className="px-6 py-4 text-right text-xs font-medium uppercase tracking-wider"
              style={{ color: "#666666" }}
            >
              Acciones
            </th>
          </tr>
        </thead>

        {/* Table Body */}
        <tbody className="divide-y" style={{ borderColor: "#E5E5E5" }}>
          {analyses.map((analysis) => (
            <React.Fragment key={analysis.id}>
              <tr className="hover:bg-gray-50/50 transition-colors">
                <td className="px-6 py-4 whitespace-nowrap">
                  <div
                    className="text-sm font-medium"
                    style={{ color: "#009933" }}
                  >
                    {analysis.service?.name}
                  </div>
                  {analysis.service?.code && (
                    <div className="text-xs" style={{ color: "#666666" }}>
                      {analysis.service?.code}
                    </div>
                  )}
                </td>

                <td className="px-6 py-4 whitespace-nowrap">
                  <Badge className={statusColors[analysis.status]}>
                    {statusLabels[analysis.status]}
                  </Badge>
                  {analysis.reviewStatus && analysis.reviewStatus !== "PENDIENTE" && (
                    <div className="mt-1">
                      <Badge className={REVIEW_COLORS[analysis.reviewStatus]}>
                        {REVIEW_LABELS[analysis.reviewStatus]}
                      </Badge>
                    </div>
                  )}
                </td>

                <td
                  className="px-6 py-4 whitespace-nowrap text-sm"
                  style={{ color: "#666666" }}
                >
                  {analysis.assignedTo || "No asignado"}
                </td>

                <td className="px-6 py-4 whitespace-nowrap">
                  {analysis.result || analysis.resultVersions?.length ? (
                    <button
                      onClick={() =>
                        setExpandedRow(
                          expandedRow === analysis.id ? null : analysis.id,
                        )
                      }
                      className="text-sm flex items-center gap-1 transition-colors"
                      style={{ color: "#009933" }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.color = "#00802b")
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.color = "#009933")
                      }
                    >
                      <FileText className="w-4 h-4" />
                      Ver resultado
                    </button>
                  ) : (
                    <span className="text-sm" style={{ color: "#999999" }}>
                      Sin resultado
                    </span>
                  )}
                </td>

                <td className="px-6 py-4 whitespace-nowrap text-right">
                  {!readOnly && (
                    <div className="flex justify-end gap-2">
                      <span className="text-xs self-center" style={{ color: analysis.noReactivesUsed || hasConsumption(analysis) ? "#666666" : "#996600" }}>
                        {analysis.noReactivesUsed
                          ? "No usó reactivos"
                          : hasConsumption(analysis) ? "Usó reactivos (ver detalle)" : "Reactivos sin responder"}
                      </span>
                      {analysis.noReactivesUsed && answersReactives(analysis) && (
                        <button
                          type="button"
                          onClick={() => toggleNoReactivesUsed(analysis, false)}
                          disabled={updatingNoReactives === analysis.id}
                          className="text-xs self-center underline text-green-700 disabled:opacity-50"
                          aria-label={`Cambiar la respuesta sobre reactivos: ${analysis.service?.name}`}
                        >
                          Cambiar
                        </button>
                      )}
                      {isAdmin && !analysis.result && (
                        <button
                          onClick={() => {
                            setAnalysisParaAsignar(analysis);
                            setShowAsignarModal(true);
                          }}
                          className="p-2 rounded-lg transition-colors"
                          style={{ color: "#666666" }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.backgroundColor = "#E8F5E9";
                            e.currentTarget.style.color = "#009933";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.backgroundColor =
                              "transparent";
                            e.currentTarget.style.color = "#666666";
                          }}
                          title={
                            analysis.assignedTo
                              ? `Asignado: ${analysis.assignedTo}`
                              : "Asignar analista"
                          }
                        >
                          <UserPlus className="w-4 h-4" />
                        </button>
                      )}
                      {analysis.status === "PENDING" &&
                        (!isAdmin || !analysis.assignedToId) && (
                          <button
                            onClick={() =>
                              onStatusChange(analysis.id, "RUNNING")
                            }
                            className="p-2 rounded-lg transition-colors"
                            style={{ color: "#666666" }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.backgroundColor = "#E8F5E9";
                              e.currentTarget.style.color = "#009933";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor =
                                "transparent";
                              e.currentTarget.style.color = "#666666";
                            }}
                            title="Iniciar análisis"
                          >
                            <Play className="w-4 h-4" />
                          </button>
                        )}
                      {analysis.status === "RUNNING" && (
                        <>
                          <button
                            onClick={() =>
                              onStatusChange(analysis.id, "PENDING")
                            }
                            className="p-2 rounded-lg transition-colors"
                            style={{ color: "#666666" }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.backgroundColor = "#FFF9E8";
                              e.currentTarget.style.color = "#FFCC33";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor =
                                "transparent";
                              e.currentTarget.style.color = "#666666";
                            }}
                            title="Pausar"
                          >
                            <AlertCircle className="w-4 h-4" />
                          </button>
                          {!isAdmin && (
                          <button
                            onClick={() => onRegisterResult(analysis)}
                            className="p-2 rounded-lg transition-colors"
                            style={{ color: "#666666" }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.backgroundColor = "#E8F5E9";
                              e.currentTarget.style.color = "#009933";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor =
                                "transparent";
                              e.currentTarget.style.color = "#666666";
                            }}
                            title="Registrar resultado"
                          >
                            <CheckCircle className="w-4 h-4" />
                          </button>
                          )}
                        </>
                      )}
                      {analysis.status === "DONE" && (analysis.result || analysis.resultVersions?.length > 0) && (
                        <button
                          onClick={() =>
                            setExpandedRow(
                              expandedRow === analysis.id ? null : analysis.id,
                            )
                          }
                          className="p-2 rounded-lg transition-colors"
                          style={{ color: "#666666" }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.backgroundColor = "#F5F5F5";
                            e.currentTarget.style.color = "#009933";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.backgroundColor =
                              "transparent";
                            e.currentTarget.style.color = "#666666";
                          }}
                          title="Ver resultado"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                      )}
                      {analysis.status === "DONE" && !analysis.noReactivesUsed && answersReactives(analysis) && (
                        <button
                          onClick={() => {
                            setAnalysisParaConsumo(analysis);
                            setShowConsumoModal(true);
                          }}
                          className={`p-2 rounded-lg transition-colors ${
                            analysis.movimientosReactivos?.length === 0
                              ? "animate-pulse"
                              : ""
                          }`}
                          style={{
                            color:
                              analysis.movimientosReactivos?.length === 0
                                ? "#DC2626"
                                : "#666666",
                            backgroundColor:
                              analysis.movimientosReactivos?.length === 0
                                ? "#FEF2F2"
                                : "transparent",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.backgroundColor = "#E8F5E9";
                            e.currentTarget.style.color = "#009933";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.backgroundColor =
                              analysis.movimientosReactivos?.length === 0
                                ? "#FEF2F2"
                                : "transparent";
                            e.currentTarget.style.color =
                              analysis.movimientosReactivos?.length === 0
                                ? "#DC2626"
                                : "#666666";
                          }}
                          title={
                            analysis.movimientosReactivos?.length === 0
                              ? "⚠ Indica si usaste reactivos"
                              : "Ver consumos registrados"
                          }
                        >
                          <FlaskConical className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>

              {/* Fila expandida para mostrar resultado */}
              {expandedRow === analysis.id && analysis.resultVersions?.length > 0 && (
                <tr className="hover:bg-gray-50/50">
                  <td colSpan="5" className="px-6 py-4">
                    <ResultVersionPanel analysis={analysis} isAdmin={isAdmin} onReload={onReload} />
                  </td>
                </tr>
              )}

              {expandedRow === analysis.id && analysis.result && !analysis.resultVersions?.length && (
                <tr className="hover:bg-gray-50/50">
                  <td colSpan="5" className="px-6 py-4">
                    <div
                      className="rounded-xl p-4"
                      style={{
                        backgroundColor: "#F9F9F9",
                        border: "1px solid #E5E5E5",
                      }}
                    >
                      <div className="flex items-center gap-2 mb-3">
                        <div
                          className="w-6 h-6 rounded-full flex items-center justify-center"
                          style={{ backgroundColor: "#E8F5E9" }}
                        >
                          <FileText
                            className="w-3 h-3"
                            style={{ color: "#009933" }}
                          />
                        </div>
                        <h4
                          className="text-sm font-semibold"
                          style={{ color: "#009933" }}
                        >
                          Resultado del análisis
                        </h4>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                        {analysis.result.readings && (
                          <table className="sm:col-span-2 w-full text-sm bg-white text-center">
                            <thead>
                              <tr style={{ color: "#666666" }}>
                                <th className="p-2 text-left">{analysis.result.unit || "Lectura"}</th>
                                {[1, 2, 3].map((n) => <th key={n} className="p-2">{n}</th>)}
                              </tr>
                            </thead>
                            <tbody>
                              {[["dry", "Base seca"], ["wet", "Base húmeda"]]
                                .filter(([key]) => analysis.result.readings[key]?.some(Boolean))
                                .map(([key, label]) => (
                                  <tr key={key} className="border-t" style={{ borderColor: "#E5E5E5" }}>
                                    <th className="p-2 text-left font-medium">{label}</th>
                                    {analysis.result.readings[key].map((cell, i) => (
                                      <td key={i} className="p-2">
                                        {cell?.n && cell?.t ? `${cell.n.replace(".", ",")} (${cell.t})` : cell?.n?.replace(".", ",") || cell?.t || "—"}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        )}
                        {!analysis.result.readings && analysis.result.resultText && (
                          <div
                            className="p-3 rounded-lg"
                            style={{
                              backgroundColor: "#FFFFFF",
                              border: "1px solid #E5E5E5",
                            }}
                          >
                            <p
                              className="text-xs font-medium uppercase tracking-wider mb-1"
                              style={{ color: "#666666" }}
                            >
                              Resultado
                            </p>
                            <p
                              className="font-medium"
                              style={{ color: "#333333" }}
                            >
                              {analysis.result.resultText}
                            </p>
                          </div>
                        )}
                        {!analysis.result.readings && analysis.result.resultNumber && (
                          <div
                            className="p-3 rounded-lg"
                            style={{
                              backgroundColor: "#FFFFFF",
                              border: "1px solid #E5E5E5",
                            }}
                          >
                            <p
                              className="text-xs font-medium uppercase tracking-wider mb-1"
                              style={{ color: "#666666" }}
                            >
                              Valor
                            </p>
                            <p
                              className="font-medium"
                              style={{ color: "#009933" }}
                            >
                              {analysis.result.resultNumber}{" "}
                              {analysis.result.unit || ""}
                              {analysis.result.resultNumber2 && (
                                <span className="block">
                                  {analysis.result.resultNumber2} {analysis.result.unit2}
                                </span>
                              )}
                            </p>
                          </div>
                        )}
                        <div
                          className="p-3 rounded-lg"
                          style={{
                            backgroundColor: "#FFFFFF",
                            border: "1px solid #E5E5E5",
                          }}
                        >
                          <p
                            className="text-xs font-medium uppercase tracking-wider mb-1"
                            style={{ color: "#666666" }}
                          >
                            Registrado por
                          </p>
                          <p
                            className="font-medium"
                            style={{ color: "#333333" }}
                          >
                            {analysis.assignedTo || "No registrado"}
                          </p>
                        </div>
                        <div
                          className="p-3 rounded-lg"
                          style={{
                            backgroundColor: "#FFFFFF",
                            border: "1px solid #E5E5E5",
                          }}
                        >
                          <p
                            className="text-xs font-medium uppercase tracking-wider mb-1"
                            style={{ color: "#666666" }}
                          >
                            Fecha
                          </p>
                          <p
                            className="font-medium"
                            style={{ color: "#333333" }}
                          >
                            {new Date(
                              analysis.result.recordedAt,
                            ).toLocaleString()}
                          </p>
                        </div>
                        {analysis.result.observaciones && (
                          <div
                            className="p-3 rounded-lg sm:col-span-2"
                            style={{
                              backgroundColor: "#FFFFFF",
                              border: "1px solid #E5E5E5",
                            }}
                          >
                            <p
                              className="text-xs font-medium uppercase tracking-wider mb-1"
                              style={{ color: "#666666" }}
                            >
                              Observaciones
                            </p>
                            <p
                              className="font-medium"
                              style={{ color: "#333333" }}
                            >
                              {analysis.result.observaciones}
                            </p>
                          </div>
                        )}
                        {/* Mostrar archivos de evidencia si existen */}
                        {analysis.result.archivos?.length > 0 && (
                          <div
                            className="p-3 rounded-lg sm:col-span-2"
                            style={{
                              backgroundColor: "#FFFFFF",
                              border: "1px solid #E5E5E5",
                            }}
                          >
                            <p
                              className="text-xs font-medium uppercase tracking-wider mb-2"
                              style={{ color: "#666666" }}
                            >
                              Archivos de evidencia (
                              {analysis.result.archivos.length})
                            </p>
                            <div className="space-y-1">
                              {analysis.result.archivos.map((archivo) => (
                                <button
                                  key={archivo.id}
                                  type="button"
                                  onClick={() => openEvidence(archivo)}
                                  className="flex items-center gap-2 text-sm font-medium transition-colors"
                                  style={{ color: "#009933" }}
                                  onMouseEnter={(e) =>
                                    (e.currentTarget.style.color = "#00802b")
                                  }
                                  onMouseLeave={(e) =>
                                    (e.currentTarget.style.color = "#009933")
                                  }
                                >
                                  <Download className="w-4 h-4 flex-shrink-0" />
                                  {archivo.filename}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {/* Consumo de reactivos */}
                        {analysis.movimientosReactivos?.length > 0 && (
                          <div
                            className="p-3 rounded-lg sm:col-span-2"
                            style={{
                              backgroundColor: "#FFFFFF",
                              border: "1px solid #E5E5E5",
                            }}
                          >
                            <p
                              className="text-xs font-medium uppercase tracking-wider mb-2"
                              style={{ color: "#666666" }}
                            >
                              Reactivos utilizados (
                              {analysis.movimientosReactivos.length})
                            </p>
                            <div className="space-y-2">
                              {analysis.movimientosReactivos.map((mov) => (
                                <div
                                  key={mov.id}
                                  className="flex items-center justify-between py-1 border-b last:border-0"
                                  style={{ borderColor: "#F5F5F5" }}
                                >
                                  <div className="flex items-center gap-2">
                                    <FlaskConical
                                      className="w-3 h-3 flex-shrink-0"
                                      style={{ color: "#009933" }}
                                    />
                                    <span
                                      className="text-sm font-medium"
                                      style={{ color: "#333333" }}
                                    >
                                      {mov.reactivo?.nombre}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3 text-sm">
                                    <span
                                      className="font-mono font-semibold"
                                      style={{ color: "#009933" }}
                                    >
                                      {formatQuantity(parseQuantity(String(mov.cantidadOriginal ?? mov.cantidad)))}{" "}
                                      {REACTIVO_UNIDADES[mov.unidadOriginal || mov.reactivo?.unidad] || mov.unidadOriginal || mov.reactivo?.unidad}
                                    </span>
                                    {mov.observaciones && (
                                      <span
                                        className="text-xs italic"
                                        style={{ color: "#999999" }}
                                      >
                                        {mov.observaciones}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                      {analysis.result.isFinal && (
                        <div className="mt-3 flex justify-end">
                          <Badge variant="utm_green">Resultado Final</Badge>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </React.Fragment>
          ))}
        </tbody>
      </table>

      {/*Modales */}
      <RegistrarConsumoModal
        isOpen={showConsumoModal}
        onClose={() => {
          setShowConsumoModal(false);
          setAnalysisParaConsumo(null);
        }}
        analysis={analysisParaConsumo}
        onNoReactives={
          analysisParaConsumo && !hasConsumption(analysisParaConsumo)
            ? async () => {
                const analysis = analysisParaConsumo;
                setShowConsumoModal(false);
                setAnalysisParaConsumo(null);
                await toggleNoReactivesUsed(analysis, true);
              }
            : undefined
        }
        onSaved={() => {
          setShowConsumoModal(false);
          setAnalysisParaConsumo(null);
          onReload();
        }}
      />
      <AsignarAnalistaModal
        isOpen={showAsignarModal}
        onClose={() => {
          setShowAsignarModal(false);
          setAnalysisParaAsignar(null);
        }}
        analysis={analysisParaAsignar}
        onSaved={onReload}
      />
    </div>
  );
}
