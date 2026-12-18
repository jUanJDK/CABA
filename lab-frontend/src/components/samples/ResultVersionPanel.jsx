// components/samples/ResultVersionPanel.jsx
// Muestra la versión más reciente del resultado (solo lectura), su historial y, para ADMIN,
// los botones Aprobar y Devolver (con comentario obligatorio).
import { useState } from "react";
import { Download } from "lucide-react";
import Swal from "sweetalert2";
import Badge from "../ui/Badge";
import api from "../../lib/axios";
import { sampleService } from "../../services/sampleService";
import { REVIEW_COLORS } from "./reviewLabels";

const STATE_LABELS = {
  BORRADOR: "Borrador",
  POR_REVISAR: "Por revisar",
  DEVUELTO: "Devuelto",
  APROBADO: "Aprobado",
  REEMPLAZADO: "Reemplazada",
};
const ACTION_LABELS = { ENVIADO: "Enviado a revisión", APROBADO: "Aprobado", DEVUELTO: "Devuelto" };

const fmtNumber = (n) => Number(n).toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (value) => (value ? new Date(value).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short" }) : "—");

function finalText(p) {
  if (p.finalMode === "MANUAL") return p.finalText ?? (p.finalNumber !== null && p.finalNumber !== undefined ? fmtNumber(p.finalNumber) : "Por definir");
  const done = (p.measurements || []).filter((m) => m.valueText || m.valueNumber !== null);
  if (!done.length) return "Por definir";
  if (p.kind === "CUALITATIVO") {
    const set = [...new Set(done.map((m) => m.valueText))];
    return set.length === 1 ? set[0] : "Por definir";
  }
  if (done.some((m) => m.lessThan)) return "Por definir";
  const nums = done.map((m) => m.valueNumber);
  const mean = nums.reduce((a, n) => a + n, 0) / nums.length;
  if (nums.length === 1) return fmtNumber(mean);
  const sd = Math.sqrt(nums.reduce((a, n) => a + (n - mean) ** 2, 0) / (nums.length - 1));
  return `${fmtNumber(mean)} ± ${fmtNumber(sd)}`;
}

async function openEvidence(file) {
  const preview = window.open("about:blank", "_blank");
  try {
    const response = await api.get(file.path, { responseType: "blob" });
    const url = URL.createObjectURL(response.data);
    if (preview) preview.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    preview?.close();
    Swal.fire({ icon: "error", title: "No se pudo abrir el archivo", text: "Comprueba que tu sesión siga activa y que tengas acceso al análisis." });
  }
}

export default function ResultVersionPanel({ analysis, isAdmin, onReload }) {
  const versions = [...(analysis.resultVersions || [])].sort((a, b) => b.versionNumber - a.versionNumber);
  const latest = versions[0];
  const [busy, setBusy] = useState(false);
  if (!latest) return null;

  const review = async (action) => {
    let comment = "";
    if (action === "DEVUELTO") {
      const { value, isConfirmed } = await Swal.fire({
        title: "Devolver al analista",
        input: "textarea",
        inputLabel: "¿Qué debe corregir? (obligatorio)",
        inputPlaceholder: "Escribe el motivo de la devolución…",
        showCancelButton: true,
        confirmButtonColor: "#DC2626",
        confirmButtonText: "Devolver",
        cancelButtonText: "Cancelar",
        inputValidator: (v) => (!v || !v.trim() ? "El comentario es obligatorio." : undefined),
      });
      if (!isConfirmed) return;
      comment = value.trim();
    } else {
      const { isConfirmed } = await Swal.fire({
        title: "¿Aprobar este resultado?",
        text: "Quedará listo para el informe. Si lo corriges después, tendrá que aprobarse de nuevo.",
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: "#009933",
        confirmButtonText: "Aprobar",
        cancelButtonText: "Cancelar",
      });
      if (!isConfirmed) return;
    }
    setBusy(true);
    try {
      await sampleService.reviewVersion(analysis.id, { action, comment });
      await Swal.fire({ icon: "success", title: action === "APROBADO" ? "Resultado aprobado" : "Devuelto al analista", timer: 1500, showConfirmButton: false });
      await onReload?.();
    } catch (error) {
      await Swal.fire({ icon: "error", title: "No se pudo completar", text: error.response?.data?.message || "Inténtalo de nuevo." });
    } finally {
      setBusy(false);
    }
  };

  const canReview = isAdmin && (latest.state === "POR_REVISAR" || latest.state === "APROBADO");

  return (
    <div className="rounded-xl p-4 space-y-4" style={{ backgroundColor: "#F9F9F9", border: "1px solid #E5E5E5" }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold" style={{ color: "#009933" }}>
          Resultado · versión {latest.versionNumber}
        </h4>
        <Badge className={REVIEW_COLORS[latest.state === "BORRADOR" ? "PENDIENTE" : latest.state] || REVIEW_COLORS.PENDIENTE}>{STATE_LABELS[latest.state] || latest.state}</Badge>
      </div>

      <dl className="grid gap-2 sm:grid-cols-3 text-sm">
        <div><dt className="text-xs uppercase" style={{ color: "#666666" }}>Método</dt><dd>{latest.method || "—"}</dd></div>
        <div><dt className="text-xs uppercase" style={{ color: "#666666" }}>Fecha de análisis</dt><dd>{latest.analysisDate ? String(latest.analysisDate).slice(0, 10) : "—"}</dd></div>
        <div><dt className="text-xs uppercase" style={{ color: "#666666" }}>Analista</dt><dd>{analysis.assignedTo || "—"}</dd></div>
      </dl>

      {(latest.parameters || []).map((p) => (
        <div key={p.id} className="rounded-lg bg-white border p-3" style={{ borderColor: "#E5E5E5" }}>
          <div className="flex flex-wrap justify-between gap-2 mb-2">
            <p className="text-sm font-medium">
              {p.name}
              {p.basis ? ` · ${p.basis === "SECA" ? "base seca" : "base húmeda"}` : ""}
              {p.unit ? ` · ${p.unit}` : ""}
            </p>
            <p className="text-sm font-semibold" style={{ color: finalText(p) === "Por definir" ? "#B45309" : "#065F46" }}>{finalText(p)}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {(p.measurements || []).map((m) => (
              <span key={m.id || m.repetition} className="px-2 py-1 rounded-md" style={{ backgroundColor: "#F3F4F6" }}>
                R{m.repetition}: {m.lessThan && !String(m.valueText).startsWith("<") ? "< " : ""}{m.valueText ?? "—"}
              </span>
            ))}
          </div>
        </div>
      ))}

      {latest.observations && <p className="text-sm"><span className="text-xs uppercase" style={{ color: "#666666" }}>Observaciones: </span>{latest.observations}</p>}

      {(latest.files || []).length > 0 && (
        <div className="space-y-1">
          <p className="text-xs uppercase" style={{ color: "#666666" }}>Archivos de evidencia ({latest.files.length})</p>
          {latest.files.map((f) => (
            <button key={f.id} type="button" onClick={() => openEvidence(f)} className="flex items-center gap-2 text-sm font-medium" style={{ color: "#009933" }}>
              <Download className="w-4 h-4 flex-shrink-0" />
              {f.filename}
            </button>
          ))}
        </div>
      )}

      {canReview && (
        <div className="flex flex-wrap gap-2 pt-1">
          {latest.state === "POR_REVISAR" && (
            <button type="button" disabled={busy} onClick={() => review("APROBADO")} className="px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "#009933" }}>Aprobar</button>
          )}
          <button type="button" disabled={busy} onClick={() => review("DEVUELTO")} className="px-4 py-2 rounded-lg text-sm font-medium border disabled:opacity-50" style={{ borderColor: "#DC2626", color: "#DC2626" }}>Devolver con comentario</button>
        </div>
      )}

      {versions.length > 1 || (latest.events || []).length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-medium" style={{ color: "#666666" }}>Historial ({versions.length} {versions.length === 1 ? "versión" : "versiones"})</summary>
          <ul className="mt-2 space-y-2">
            {versions.map((v) => (
              <li key={v.id} className="rounded-lg bg-white border p-2" style={{ borderColor: "#E5E5E5" }}>
                <p className="text-xs font-medium">Versión {v.versionNumber} · {STATE_LABELS[v.state] || v.state}</p>
                {(v.events || []).map((e) => (
                  <p key={e.id} className="text-xs" style={{ color: "#666666" }}>
                    {fmtDate(e.createdAt)} — {ACTION_LABELS[e.action] || e.action}{e.comment ? `: ${e.comment}` : ""}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
