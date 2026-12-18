// components/samples/SampleCard.jsx
import { useNavigate } from "react-router-dom";
import { Calendar, User, UserCheck, UserX } from "lucide-react";
import Badge from "../ui/Badge";

const ASSIGNMENT_STYLE = {
  NONE: { bg: "#FFF4E5", color: "#B45309", border: "#F9D8A8" },
  PARTIAL: { bg: "#FFF9E8", color: "#755B00", border: "#F0D777" },
  ALL: { bg: "#E8F5E9", color: "#0B5D2A", border: "#BFE3C4" },
};

// Quién tiene asignados los análisis de la muestra.
function AssignmentLine({ assignment }) {
  const { level, assigned, total, analysts } = assignment;
  const style = ASSIGNMENT_STYLE[level];
  const Icon = level === "ALL" ? UserCheck : UserX;
  const text = level === "NONE"
    ? "Sin asignar"
    : level === "PARTIAL"
      ? `${assigned} de ${total} asignados`
      : analysts.join(", ") || "Asignado";
  const detail = level === "PARTIAL" && analysts.length ? ` · ${analysts.join(", ")}` : "";
  return (
    <div
      className="mt-3 flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium"
      style={{ backgroundColor: style.bg, color: style.color, borderColor: style.border }}
      title={analysts.length ? `Analistas: ${analysts.join(", ")}` : "Ningún análisis tiene analista"}
    >
      <Icon className="h-3.5 w-3.5 flex-shrink-0" />
      <span className="truncate">{text}{detail}</span>
    </div>
  );
}

export default function SampleCard({ sample }) {
  const navigate = useNavigate();

  const getStatusColor = (status) => {
    const colors = {
      EN_COLA: "bg-gray-100 text-gray-700 border-gray-200",
      EN_PROCESO: "bg-blue-100 text-blue-700 border-blue-200",
      LISTO_PARA_INFORME: "bg-yellow-100 text-yellow-700 border-yellow-200",
      TERMINADO: "bg-green-100 text-green-700 border-green-200",
    };
    return colors[status] || "bg-gray-100 text-gray-700 border-gray-200";
  };

  const getStatusLabel = (status) => {
    const labels = {
      EN_COLA: "En Cola",
      EN_PROCESO: "En Proceso",
      LISTO_PARA_INFORME: "Listo para Informe",
      TERMINADO: "Terminado",
    };
    return labels[status] || status?.replace(/_/g, " ") || "Sin estado";
  };

  const getStatusVariant = (status) => {
    const variants = {
      EN_COLA: "utm_gray",
      EN_PROCESO: "utm_gold",
      LISTO_PARA_INFORME: "utm_green",
      TERMINADO: "utm_green",
    };
    return variants[status] || "utm_gray";
  };

  return (
    <div
      onClick={() => navigate(`/samples/${sample.id}`)}
      className="group bg-white rounded-xl p-4 hover:shadow-lg transition-all duration-200 cursor-pointer border"
      style={{ borderColor: '#E5E5E5' }}
      onMouseEnter={(e) => e.currentTarget.style.borderColor = '#009933'}
      onMouseLeave={(e) => e.currentTarget.style.borderColor = '#E5E5E5'}
    >
      <div className="flex flex-wrap justify-between items-start gap-x-2 gap-y-1 mb-2">
        <div className="flex-1 min-w-[8rem]">
          <p className="font-mono font-medium break-all" style={{ color: '#009933' }}>
            {sample.sampleCode}
          </p>
          <p className="text-sm truncate mt-0.5" style={{ color: '#666666' }}>
            {sample.sampleName || "Sin nombre"}
          </p>
        </div>
        <Badge variant={getStatusVariant(sample.status)} className="flex-shrink-0">
          {getStatusLabel(sample.status)}
        </Badge>
      </div>

      {sample.objetivoAnalisis && (
        <p className="text-xs mb-3 line-clamp-2 p-2 rounded-lg" style={{ color: '#666666', backgroundColor: '#F9F9F9' }}>
          {sample.objetivoAnalisis}
        </p>
      )}

      <div className="flex flex-wrap items-center text-xs gap-x-3 gap-y-1 mt-2" style={{ color: '#666666' }}>
        <div className="flex items-center gap-1">
          <Calendar className="w-3 h-3" />
          <span>{new Date(sample.receivedAt).toLocaleDateString()}</span>
        </div>

        {sample.clientName && (
          <div className="flex items-center gap-1">
            <User className="w-3 h-3" />
            <span className="min-w-0 break-words">{sample.clientName}</span>
          </div>
        )}
      </div>

      {sample.assignment && <AssignmentLine assignment={sample.assignment} />}

      {/* Mini indicador de progreso de análisis */}
      {sample.analysesProgress && (
        <div className="mt-3">
          <div className="flex justify-between text-xs mb-1">
            <span style={{ color: '#666666' }}>Progreso</span>
            <span style={{ color: '#009933' }}>
              {sample.analysesProgress.completed}/{sample.analysesProgress.total}
            </span>
          </div>
          <div className="w-full rounded-full h-1.5" style={{ backgroundColor: '#E5E5E5' }}>
            <div
              className="h-1.5 rounded-full transition-all duration-300"
              style={{
                width: `${(sample.analysesProgress.completed / sample.analysesProgress.total) * 100}%`,
                backgroundColor: '#009933'
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}