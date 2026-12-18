// components/samples/ResultFormModal.jsx
// Formulario «Registrar resultado» del analista: parámetros, repeticiones y resultado final por parámetro.
// Guarda como borrador o envía a revisión. No inventa unidades, métodos ni fórmulas: todo lo escribe el analista
// (o viene sugerido por el servicio) y el promedio es solo aritmética sobre lo escrito.
import { useMemo, useState } from "react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Swal from "sweetalert2";
import { Info, UploadCloud, X as XIcon, FileText } from "lucide-react";

const UNITS = ["%", "mg/kg", "mg/L", "g/100 g", "ppm", "UFC/g", "UFC/mL", "NMP/g", "°Brix", "NTU", "cP", "g/mL", "meq/kg", "mmol/L"];
const OPTIONS = ["Presencia", "Ausencia", "Positivo", "Negativo"];
const BASES = [["", "Sin base"], ["SECA", "Base seca"], ["HUMEDA", "Base húmeda"]];
const MAX_REPETITIONS = 20;
const NUMBER = /^-?\d+([.,]\d+)?$/;
const LESS_THAN_NUMBER = /^<?\s*-?\d+([.,]\d+)?$/;
const GREEN = "#009933";
const BORDER = "#E5E5E5";
const RED = "#DC2626";
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_TYPES = /\.(xlsx|xls|csv|pdf|png|jpe?g)$/i;

const bc = (invalid) => (invalid ? RED : BORDER);
const fileSize = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const badMeasurement = (p, m) => m.value.trim() === "" || (p.kind === "NUMERICO" && !NUMBER.test(m.value.trim()));
const badFinal = (p) => {
  if (p.finalMode !== "MANUAL") return false;
  const v = p.finalValue.trim();
  return !v || (p.kind === "NUMERICO" && !LESS_THAN_NUMBER.test(v));
};

// Ayuda breve que aparece al pasar el mouse (o con el teclado) sobre el icono.
function Hint({ text }) {
  return (
    <span className="group relative ml-1 inline-flex align-middle" tabIndex={0} role="note" aria-label={text}>
      <Info className="h-3.5 w-3.5" style={{ color: "#9CA3AF" }} />
      <span
        className="pointer-events-none absolute left-0 top-full z-30 mt-1 hidden w-60 rounded-lg px-3 py-2 text-xs font-normal normal-case leading-snug tracking-normal text-white shadow-lg group-hover:block group-focus:block"
        style={{ backgroundColor: "#0B5D2A" }}
      >
        {text}
      </span>
    </span>
  );
}

const toNumber = (v) => Number(String(v).trim().replace(",", "."));
const fmt = (n) => n.toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const emptyMeasurement = () => ({ value: "", lessThan: false });
const emptyParameter = (name = "", kind = "NUMERICO") => ({
  name,
  kind,
  unit: "",
  basis: "",
  finalMode: "PROMEDIO",
  finalValue: "",
  measurements: [emptyMeasurement(), emptyMeasurement(), emptyMeasurement()],
});

const fromVersionParameter = (p) => ({
  name: p.name,
  kind: p.kind,
  unit: p.unit || "",
  basis: p.basis || "",
  finalMode: p.finalMode || "PROMEDIO",
  finalValue:
    p.finalMode === "MANUAL"
      ? p.finalText ?? (p.finalNumber !== null && p.finalNumber !== undefined ? String(p.finalNumber).replace(".", ",") : "")
      : "",
  measurements: (p.measurements || []).map((m) => ({ value: m.valueText ?? "", lessThan: m.lessThan === true })),
});

// Resultado final que se mostrará (misma regla que el servidor).
function finalOf(p) {
  const unit = p.unit.trim();
  if (p.finalMode === "MANUAL") {
    const v = p.finalValue.trim();
    if (!v) return { text: "Escribe el valor final", pending: true };
    if (p.kind === "NUMERICO" && !LESS_THAN_NUMBER.test(v)) return { text: `«${v}» no es un número`, pending: true };
    return { text: unit && p.kind === "NUMERICO" ? `${v} ${unit}` : v, pending: false };
  }
  const filled = p.measurements.filter((m) => m.value.trim() !== "");
  if (!filled.length) return { text: "—", pending: true };
  if (p.kind === "CUALITATIVO") {
    const set = [...new Set(filled.map((m) => m.value))];
    return set.length === 1
      ? { text: set[0], pending: false }
      : { text: "Las repeticiones no coinciden: el laboratorio debe definir el resultado", pending: true };
  }
  if (filled.some((m) => m.lessThan)) return { text: "Hay valores «menor que»: el laboratorio debe definir el resultado", pending: true };
  const nums = filled.map((m) => toNumber(m.value));
  if (nums.some(Number.isNaN)) return { text: "—", pending: true };
  const mean = nums.reduce((a, n) => a + n, 0) / nums.length;
  if (nums.length === 1) return { text: `${fmt(mean)}${unit ? ` ${unit}` : ""}`, pending: false };
  const sd = Math.sqrt(nums.reduce((a, n) => a + (n - mean) ** 2, 0) / (nums.length - 1));
  return { text: `${fmt(mean)} ± ${fmt(sd)}${unit ? ` ${unit}` : ""}`, pending: false };
}

// Problemas que impiden enviar a revisión (el borrador no los exige).
function problems(params, method, reactivesPending) {
  const list = [];
  if (!method.trim()) list.push("Escribe el método de ensayo.");
  params.forEach((p, i) => {
    const label = p.name.trim() ? `«${p.name.trim()}»` : `El parámetro ${i + 1}`;
    if (!p.name.trim()) list.push(`${label}: escribe el nombre.`);
    if (p.kind === "NUMERICO" && !p.unit.trim()) list.push(`${label}: elige la unidad.`);
    if (p.measurements.some((m) => m.value.trim() === "")) {
      list.push(`${label}: completa todas las repeticiones o quita las que sobren.`);
    } else if (p.kind === "NUMERICO") {
      const bad = p.measurements.find((m) => !NUMBER.test(m.value.trim()));
      if (bad) list.push(`${label}: «${bad.value}» no es un número.`);
    }
    if (p.finalMode === "MANUAL") {
      const v = p.finalValue.trim();
      if (!v) list.push(`${label}: escribe el resultado final.`);
      else if (p.kind === "NUMERICO" && !LESS_THAN_NUMBER.test(v)) list.push(`${label}: el resultado final no es un número.`);
    }
  });
  if (reactivesPending) list.push("Indica si usaste reactivos.");
  return list;
}

function Section({ step, title, hint, children }) {
  return (
    <section className="rounded-xl border bg-white" style={{ borderColor: BORDER }}>
      <header className="flex items-baseline gap-2 px-4 py-2.5 rounded-t-xl" style={{ backgroundColor: "#F5FAF5", borderBottom: `1px solid ${BORDER}` }}>
        <span className="flex items-center justify-center w-5 h-5 rounded-full text-xs font-semibold text-white" style={{ backgroundColor: GREEN }}>{step}</span>
        <h4 className="text-sm font-semibold" style={{ color: "#333333" }}>{title}</h4>
        {hint && <span className="text-xs" style={{ color: "#888888" }}>{hint}</span>}
      </header>
      <div className="p-4 space-y-3">{children}</div>
    </section>
  );
}

const inputCls = "w-full px-3 py-1.5 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600/30";
const fieldLabel = "block text-xs font-medium mb-1";

export default function ResultFormModal({ isOpen, onClose, analysis, sample, onSave, askReactives = false }) {
  const versions = useMemo(
    () => [...(analysis?.resultVersions || [])].sort((a, b) => b.versionNumber - a.versionNumber),
    [analysis],
  );
  const latest = versions[0] || null;
  const returned = latest?.state === "DEVUELTO" ? latest : null;
  const returnComment = returned ? [...(returned.events || [])].reverse().find((e) => e.action === "DEVUELTO")?.comment : null;
  const base = latest && (latest.state === "BORRADOR" || latest.state === "DEVUELTO") ? latest : null;
  const templates = analysis?.service?.parameterTemplates || [];

  const [method, setMethod] = useState(base?.method ?? analysis?.service?.method ?? "");
  const [analysisDate, setAnalysisDate] = useState(base?.analysisDate ? String(base.analysisDate).slice(0, 10) : todayLocal());
  const [observations, setObservations] = useState(base?.observations ?? "");
  const [params, setParams] = useState(() =>
    base?.parameters?.length ? base.parameters.map(fromVersionParameter) : [emptyParameter(analysis?.service?.name || "")],
  );
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState("");

  const hasConsumption = (analysis?.movimientosReactivos || []).some((m) => m.tipo === "CONSUMO");
  const needsAnswer = askReactives && !hasConsumption;
  const [usedReactives, setUsedReactives] = useState(analysis?.noReactivesUsed ? "no" : "");

  const setParam = (index, patch) => setParams((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  const setMeasurement = (pi, mi, patch) =>
    setParams((prev) =>
      prev.map((p, i) => (i === pi ? { ...p, measurements: p.measurements.map((m, j) => (j === mi ? { ...m, ...patch } : m)) } : p)),
    );
  const addRepetition = (pi) =>
    setParams((prev) =>
      prev.map((p, i) => (i === pi && p.measurements.length < MAX_REPETITIONS ? { ...p, measurements: [...p.measurements, emptyMeasurement()] } : p)),
    );
  const removeRepetition = (pi, mi) =>
    setParams((prev) =>
      prev.map((p, i) => (i === pi && p.measurements.length > 1 ? { ...p, measurements: p.measurements.filter((_, j) => j !== mi) } : p)),
    );
  const changeKind = (pi, kind) =>
    setParams((prev) =>
      prev.map((p, i) =>
        i === pi
          ? { ...p, kind, unit: kind === "CUALITATIVO" ? "" : p.unit, basis: kind === "CUALITATIVO" ? "" : p.basis, finalValue: "", measurements: p.measurements.map(emptyMeasurement) }
          : p,
      ),
    );
  const addFiles = (incoming) => {
    const rejected = [];
    const accepted = [];
    for (const f of incoming) {
      if (!FILE_TYPES.test(f.name)) rejected.push(`«${f.name}»: tipo no permitido`);
      else if (f.size > MAX_FILE_BYTES) rejected.push(`«${f.name}»: supera 10 MB`);
      else accepted.push(f);
    }
    setFileError(rejected.join(" · "));
    setFiles((prev) => [...prev, ...accepted.filter((f) => !prev.some((g) => g.name === f.name && g.size === f.size))]);
  };
  const removeFile = (index) => setFiles((prev) => prev.filter((_, i) => i !== index));
  const addParameter = () => setParams((prev) => [...prev, emptyParameter()]);
  const removeParameter = (pi) => setParams((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== pi) : prev));
  const useTemplates = () => setParams(templates.map((t) => ({ ...emptyParameter(t.name, t.kind), unit: t.unit || "", basis: t.basis || "" })));

  const list = problems(params, method, needsAnswer && !usedReactives);
  const finals = params.map(finalOf);
  const hasPending = finals.some((f) => f.pending);

  const buildPayload = () => ({
    method,
    analysisDate,
    observations,
    parameters: params.map((p) => ({
      name: p.name,
      kind: p.kind,
      unit: p.kind === "NUMERICO" ? p.unit.trim() : null,
      basis: p.basis || null,
      finalMode: p.finalMode,
      finalValue: p.finalMode === "MANUAL" ? p.finalValue : "",
      measurements: p.measurements.map((m) => ({ value: m.value, lessThan: p.kind === "NUMERICO" && m.lessThan })),
    })),
  });

  const submit = async (send) => {
    setServerError("");
    if (send) {
      setShowErrors(true);
      if (list.length) return;
      const ok = await Swal.fire({
        title: "¿Enviar a revisión?",
        text: "El administrador revisará el resultado. No podrás editarlo mientras esté en revisión.",
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: GREEN,
        cancelButtonColor: "#666666",
        confirmButtonText: "Sí, enviar",
        cancelButtonText: "Cancelar",
        reverseButtons: true,
      });
      if (!ok.isConfirmed) return;
    }
    setLoading(true);
    try {
      await onSave(analysis.id, { payload: buildPayload(), submit: send, files }, needsAnswer && usedReactives ? usedReactives === "yes" : null);
      await Swal.fire({
        icon: "success",
        title: send ? "Enviado a revisión" : "Borrador guardado",
        text: send ? "El administrador lo revisará." : "Puedes continuar más tarde.",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (e) {
      setServerError(e.response?.data?.message || e.message || "No se pudo guardar el resultado.");
    } finally {
      setLoading(false);
    }
  };

  const requestNumber = sample?.request?.requestNumber || sample?.requestNumber || "—";
  const identification = [
    ["Solicitud", requestNumber],
    ["Muestra", [sample?.sampleCode, sample?.sampleName].filter(Boolean).join(" · ") || "—"],
    ["Ensayo", analysis?.service?.name || "—"],
    ["Fecha de análisis", analysisDate || "—"],
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Registrar resultado" size="2xl">
      <div className="space-y-4">
        {/* Identificación */}
        <div className="rounded-xl px-4 py-3 text-white grid grid-cols-2 sm:grid-cols-4 gap-3" style={{ backgroundColor: "#0B5D2A" }}>
          {identification.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide opacity-70">{k}</p>
              <p className="text-sm font-medium truncate" title={v}>{v}</p>
            </div>
          ))}
        </div>

        {returned && (
          <div className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "#F59E0B", backgroundColor: "#FFFBEB", color: "#92400E" }}>
            <p className="font-semibold">El administrador devolvió este resultado</p>
            <p className="mt-1">{returnComment || "Sin comentario."}</p>
            <p className="mt-1 text-xs">Al guardar se crea una versión nueva y la anterior se conserva en el historial.</p>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[1fr_16rem] items-start">
          <div className="space-y-4 min-w-0">
            {/* 1. Datos del ensayo */}
            <Section step="1" title="Datos del ensayo">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className={fieldLabel} style={{ color: "#666666" }}>Método de ensayo * <Hint text="Norma o procedimiento con el que hiciste el ensayo. Viene del servicio; cámbialo solo si ese día usaste otro." /></label>
                  <input className={inputCls} style={{ borderColor: bc(showErrors && !method.trim()) }} value={method} maxLength={200} onChange={(e) => setMethod(e.target.value)} placeholder="Norma o procedimiento que usó" />
                  <p className="text-xs mt-1" style={{ color: "#888888" }}>
                    {analysis?.service?.method
                      ? "Viene del servicio. Cámbialo solo si ese día usaste otro método del laboratorio."
                      : "Este servicio no tiene método guardado: escríbelo."}
                  </p>
                  {showErrors && !method.trim() && <p className="text-xs mt-1 font-medium" style={{ color: RED }}>Falta el método de ensayo.</p>}
                </div>
                <div>
                  <label className={fieldLabel} style={{ color: "#666666" }}>Fecha de análisis <Hint text="Día en que hiciste el análisis. No puede ser una fecha futura." /></label>
                  <input type="date" className={inputCls} style={{ borderColor: BORDER }} value={analysisDate} max={todayLocal()} onChange={(e) => setAnalysisDate(e.target.value)} />
                </div>
              </div>
            </Section>

            {/* 2. Mediciones */}
            <Section step="2" title="Mediciones" hint="Cada parámetro tiene sus propias repeticiones">
              {templates.length > 0 && !base && (
                <button type="button" onClick={useTemplates} className="text-xs underline" style={{ color: GREEN }}>
                  Usar la estructura sugerida por el servicio ({templates.map((t) => t.name).join(", ")})
                </button>
              )}
              {params.map((p, pi) => {
                const numeric = p.kind === "NUMERICO";
                const knownUnit = UNITS.includes(p.unit);
                return (
                  <div key={pi} className="rounded-lg border p-3 space-y-3" style={{ borderColor: BORDER }}>
                    <div className="grid gap-2 sm:grid-cols-[1fr_8rem_7rem_8rem_auto] items-end">
                      <div>
                        <label className={fieldLabel} style={{ color: "#666666" }}>Parámetro * <Hint text="Lo que mides en este análisis, por ejemplo Humedad, Proteína o pH. Si mide una sola cosa, deja el nombre del análisis." /></label>
                        <input className={inputCls} style={{ borderColor: bc(showErrors && !p.name.trim()) }} value={p.name} maxLength={120} onChange={(e) => setParam(pi, { name: e.target.value })} placeholder="Nombre del parámetro" />
                      </div>
                      <div>
                        <label className={fieldLabel} style={{ color: "#666666" }}>Tipo <Hint text="Número si el resultado es un valor con unidad. Cualitativo si es Presencia, Ausencia, Positivo o Negativo." /></label>
                        <select className={inputCls} style={{ borderColor: BORDER }} value={p.kind} onChange={(e) => changeKind(pi, e.target.value)}>
                          <option value="NUMERICO">Número</option>
                          <option value="CUALITATIVO">Cualitativo</option>
                        </select>
                      </div>
                      {numeric ? (
                        <>
                          <div>
                            <label className={fieldLabel} style={{ color: "#666666" }}>Unidad * <Hint text="Unidad en que expresas el valor (%, mg/kg, UFC/g…). Si no está, elige Otra y escríbela." /></label>
                            <select
                              className={inputCls}
                              style={{ borderColor: bc(showErrors && numeric && !p.unit.trim()) }}
                              value={p.unit === "" || knownUnit ? p.unit : "__other"}
                              onChange={(e) => setParam(pi, { unit: e.target.value === "__other" ? " " : e.target.value })}
                            >
                              <option value="">Elegir…</option>
                              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                              <option value="__other">Otra…</option>
                            </select>
                            {p.unit !== "" && !knownUnit && (
                              <input className={`${inputCls} mt-1`} style={{ borderColor: BORDER }} value={p.unit.trim() === "" ? "" : p.unit} maxLength={30} onChange={(e) => setParam(pi, { unit: e.target.value || " " })} placeholder="Escribe la unidad" />
                            )}
                          </div>
                          <div>
                            <label className={fieldLabel} style={{ color: "#666666" }}>Base <Hint text="Solo si el resultado va en base seca o húmeda. Si no, deja Sin base." /></label>
                            <select className={inputCls} style={{ borderColor: BORDER }} value={p.basis} onChange={(e) => setParam(pi, { basis: e.target.value })}>
                              {BASES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                            </select>
                          </div>
                        </>
                      ) : (
                        <><span /><span /></>
                      )}
                      <button type="button" onClick={() => removeParameter(pi)} disabled={params.length === 1} className="text-xs px-2 py-1.5 rounded-lg border disabled:opacity-30" style={{ borderColor: BORDER, color: "#B91C1C" }} title="Quitar parámetro">Quitar</button>
                    </div>

                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-left" style={{ color: "#666666" }}>
                          <th className="w-28 py-1 font-medium">Repetición</th>
                          <th className="py-1 font-medium">Valor{numeric && p.unit.trim() ? ` (${p.unit.trim()})` : ""}{numeric && <Hint text="Escribe el número medido (coma o punto). Marca « < » si el valor es «menor que», por ejemplo <10." />}</th>
                          <th className="w-8" />
                        </tr>
                      </thead>
                      <tbody>
                        {p.measurements.map((m, mi) => (
                          <tr key={mi}>
                            <td className="py-1 pr-2 text-xs" style={{ color: "#666666" }}>Repetición {mi + 1}</td>
                            <td className="py-1 pr-2">
                              {numeric ? (
                                <div className="flex items-center gap-2">
                                  <label className="flex items-center gap-1 text-sm" title="Marca si el valor es «menor que»">
                                    <input type="checkbox" checked={m.lessThan} onChange={(e) => setMeasurement(pi, mi, { lessThan: e.target.checked })} className="accent-green-700" />
                                    <span aria-hidden>&lt;</span>
                                  </label>
                                  <input inputMode="decimal" className={inputCls} style={{ borderColor: bc(showErrors && badMeasurement(p, m)) }} value={m.value} onChange={(e) => setMeasurement(pi, mi, { value: e.target.value })} placeholder="Número" />
                                </div>
                              ) : (
                                <select className={inputCls} style={{ borderColor: bc(showErrors && badMeasurement(p, m)) }} value={m.value} onChange={(e) => setMeasurement(pi, mi, { value: e.target.value })}>
                                  <option value="">Elegir…</option>
                                  {OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                                </select>
                              )}
                            </td>
                            <td className="text-right">
                              <button type="button" onClick={() => removeRepetition(pi, mi)} disabled={p.measurements.length === 1} className="px-1 text-base leading-none disabled:opacity-20" style={{ color: "#B91C1C" }} title="Quitar esta repetición" aria-label={`Quitar repetición ${mi + 1}`}>×</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <button type="button" onClick={() => addRepetition(pi)} disabled={p.measurements.length >= MAX_REPETITIONS} className="text-xs font-medium disabled:opacity-40" style={{ color: GREEN }}>+ Añadir repetición</button>

                    {/* Resultado final del parámetro, separado de las mediciones */}
                    <div className="rounded-lg px-3 py-2" style={{ backgroundColor: "#F8FAF8" }}>
                      <div className="flex flex-wrap items-center gap-4 text-sm">
                        <span className="text-xs font-semibold" style={{ color: "#333333" }}>Resultado final<Hint text="Promedio automático: se calcula con las repeticiones. Escribir el valor: lo defines tú, por ejemplo cuando hay valores «menor que»." /></span>
                        {[["PROMEDIO", numeric ? "Promedio automático" : "Según las repeticiones"], ["MANUAL", "Escribir el valor"]].map(([v, l]) => (
                          <label key={v} className="flex items-center gap-1.5 cursor-pointer">
                            <input type="radio" name={`final-${pi}`} checked={p.finalMode === v} onChange={() => setParam(pi, { finalMode: v, finalValue: "" })} className="accent-green-700" />
                            {l}
                          </label>
                        ))}
                      </div>
                      {p.finalMode === "MANUAL" &&
                        (numeric ? (
                          <input className={`${inputCls} mt-2 sm:w-64`} style={{ borderColor: bc(showErrors && badFinal(p)) }} value={p.finalValue} onChange={(e) => setParam(pi, { finalValue: e.target.value })} placeholder="Ej.: 12,5 o <10" />
                        ) : (
                          <select className={`${inputCls} mt-2 sm:w-64`} style={{ borderColor: bc(showErrors && badFinal(p)) }} value={p.finalValue} onChange={(e) => setParam(pi, { finalValue: e.target.value })}>
                            <option value="">Elegir…</option>
                            {OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ))}
                      <p className="text-sm mt-2 font-semibold" style={{ color: finals[pi].pending ? "#B45309" : "#065F46" }}>{finals[pi].text}</p>
                    </div>
                  </div>
                );
              })}
              <button type="button" onClick={addParameter} className="text-sm font-medium" style={{ color: GREEN }}>+ Añadir parámetro</button>
              <p className="text-xs" style={{ color: "#888888" }}>Para expresar el mismo ensayo en base seca y en base húmeda, añade un parámetro por cada base.</p>
            </Section>

            {/* 3. Reactivos */}
            <Section step="3" title="Reactivos" hint="Independiente del resultado">
              {needsAnswer ? (
                <fieldset>
                  <legend className="text-sm mb-2" style={{ color: "#333333" }}>¿Usaste reactivos en este análisis? * <Hint text="Si usaste reactivos se registran aparte. Si no, marca «No usé reactivos»: el informe lo exige." /></legend>
                  <div className="flex flex-wrap gap-6 text-sm">
                    {[["yes", "Sí, los registro ahora"], ["no", "No usé reactivos"]].map(([value, label]) => (
                      <label key={value} className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" name="usedReactives" value={value} checked={usedReactives === value} onChange={() => setUsedReactives(value)} className="accent-green-700" />
                        {label}
                      </label>
                    ))}
                  </div>
                  {showErrors && !usedReactives && <p className="mt-2 text-sm" style={{ color: "#DC2626" }}>Indica si usaste reactivos.</p>}
                </fieldset>
              ) : (
                <p className="text-sm" style={{ color: "#666666" }}>
                  {hasConsumption
                    ? "Este análisis ya tiene reactivos registrados."
                    : analysis?.noReactivesUsed
                      ? "Se marcó que este análisis no usó reactivos."
                      : "No es necesario registrar reactivos aquí."}
                </p>
              )}
            </Section>

            {/* 4. Observaciones y evidencia */}
            <Section step="4" title="Observaciones y evidencia" hint="Opcional">
              <div>
                <label className={fieldLabel} style={{ color: "#666666" }}>Observaciones</label>
                <textarea rows={2} className={`${inputCls} resize-none`} style={{ borderColor: BORDER }} value={observations} onChange={(e) => setObservations(e.target.value)} placeholder="Notas adicionales sobre el resultado…" />
              </div>
              <div>
                <label className={fieldLabel} style={{ color: "#666666" }}>
                  Archivos de evidencia <Hint text="Adjunta los respaldos del análisis: hoja de cálculo, PDF o fotos. Se guardan con esta versión del resultado." />
                </label>
                {(base?.files || []).length > 0 && (
                  <p className="text-xs mb-2" style={{ color: "#666666" }}>Ya guardados: {base.files.map((f) => f.filename).join(", ")}</p>
                )}
                <label
                  htmlFor="evidence-files"
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(Array.from(e.dataTransfer.files)); }}
                  className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:ring-2 focus-within:ring-green-600/40"
                  style={{ borderColor: dragging ? GREEN : "#9CCFA8", backgroundColor: dragging ? "#E8F5E9" : "#F8FBF8" }}
                >
                  <UploadCloud className="h-8 w-8" style={{ color: GREEN }} />
                  <span className="text-sm font-semibold" style={{ color: "#0B5D2A" }}>Arrastra tus archivos aquí o haz clic para elegirlos</span>
                  <span className="text-xs" style={{ color: "#666666" }}>Excel, CSV, PDF o imagen (PNG, JPG) · máximo 10 MB cada uno</span>
                  <span className="mt-2 rounded-lg px-4 py-1.5 text-sm font-medium text-white" style={{ backgroundColor: GREEN }}>Elegir archivos</span>
                  <input
                    id="evidence-files"
                    type="file"
                    multiple
                    accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg"
                    className="sr-only"
                    onChange={(e) => { addFiles(Array.from(e.target.files)); e.target.value = ""; }}
                  />
                </label>
                {fileError && <p className="mt-2 text-xs font-medium" style={{ color: RED }}>No se agregó: {fileError}</p>}
                {files.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {files.map((f, i) => (
                      <li key={`${f.name}-${f.size}`} className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm" style={{ borderColor: BORDER }}>
                        <FileText className="h-4 w-4 flex-shrink-0" style={{ color: GREEN }} />
                        <span className="min-w-0 flex-1 truncate" title={f.name}>{f.name}</span>
                        <span className="text-xs" style={{ color: "#888888" }}>{fileSize(f.size)}</span>
                        <button type="button" onClick={() => removeFile(i)} aria-label={`Quitar ${f.name}`} className="rounded p-0.5 hover:bg-gray-100">
                          <XIcon className="h-4 w-4" style={{ color: "#B91C1C" }} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Section>
          </div>

          {/* Panel lateral */}
          <aside className="space-y-3 lg:sticky lg:top-2">
            <div className="rounded-xl border bg-white p-3" style={{ borderColor: BORDER }}>
              <h4 className="text-sm font-semibold mb-2" style={{ color: "#333333" }}>Antes de enviar</h4>
              {list.length === 0 ? (
                <p className="text-sm" style={{ color: "#065F46" }}>Todo listo para enviar a revisión.</p>
              ) : (
                <ul className="space-y-1 text-xs" style={{ color: showErrors ? "#B91C1C" : "#666666" }}>
                  {list.map((t) => <li key={t}>• {t}</li>)}
                </ul>
              )}
              {hasPending && <p className="mt-2 text-xs" style={{ color: "#B45309" }}>Hay resultados finales por definir. En el informe saldrán como «Por definir».</p>}
            </div>
            <div className="rounded-xl border bg-white p-3" style={{ borderColor: BORDER }}>
              <h4 className="text-sm font-semibold mb-2" style={{ color: "#333333" }}>Así saldrá en el informe</h4>
              <ul className="space-y-1 text-xs">
                {params.map((p, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span style={{ color: "#666666" }}>{p.name.trim() || `Parámetro ${i + 1}`}{p.basis ? ` (${p.basis === "SECA" ? "base seca" : "base húmeda"})` : ""}</span>
                    <span className="font-medium text-right" style={{ color: finals[i].pending ? "#B45309" : "#333333" }}>{finals[i].pending ? "—" : finals[i].text}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs" style={{ color: "#888888" }}>Método: {method.trim() || "—"}</p>
            </div>
            {serverError && <p className="text-sm rounded-lg px-3 py-2" style={{ color: "#B91C1C", backgroundColor: "#FEF2F2" }}>{serverError}</p>}
            <div className="flex flex-col gap-2">
              <Button onClick={() => submit(true)} disabled={loading}>{loading ? "Guardando…" : "Enviar a revisión"}</Button>
              <Button variant="secondary" onClick={() => submit(false)} disabled={loading}>Guardar borrador</Button>
              <Button variant="secondary" onClick={onClose} disabled={loading}>Cancelar</Button>
            </div>
          </aside>
        </div>
      </div>
    </Modal>
  );
}
