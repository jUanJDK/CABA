import { Percent, DollarSign } from 'lucide-react';

// Campos de descuento de toda la cotización (solo ADMIN).
// value = { type: 'PERCENT' | 'AMOUNT', value: string, reason: string }
export default function DiscountFields({ value, onChange, maxPercent, error }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const isPercent = value.type === 'PERCENT';

  return (
    <div
      className="rounded-xl border p-4 space-y-3"
      style={{ backgroundColor: '#FFFDF3', borderColor: '#F0E3A0' }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold" style={{ color: '#333333' }}>
          Descuento (opcional)
        </h3>
        <span className="text-xs" style={{ color: '#666666' }}>
          Máximo {maxPercent} % del subtotal
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-3">
        <div className="inline-flex rounded-lg border overflow-hidden bg-white" role="group" aria-label="Tipo de descuento">
          {[
            { id: 'PERCENT', label: 'Porcentaje', icon: <Percent className="w-4 h-4" /> },
            { id: 'AMOUNT', label: 'Monto', icon: <DollarSign className="w-4 h-4" /> },
          ].map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => set({ type: id })}
              className="px-3 py-2 text-sm flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor: value.type === id ? '#009933' : 'transparent',
                color: value.type === id ? '#fff' : '#333333',
              }}
              aria-pressed={value.type === id}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>

        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={value.value}
          onChange={(e) => set({ value: e.target.value })}
          placeholder={isPercent ? 'Ej. 10 (%)' : 'Ej. 5.00 ($)'}
          aria-label={isPercent ? 'Porcentaje de descuento' : 'Monto de descuento'}
          className="w-full px-3 py-2 border rounded-lg bg-white text-sm focus:outline-none focus:ring-2"
          style={{ borderColor: '#E5E5E5' }}
        />
      </div>

      <input
        type="text"
        maxLength={500}
        value={value.reason}
        onChange={(e) => set({ reason: e.target.value })}
        placeholder="Motivo del descuento (obligatorio si hay descuento)"
        aria-label="Motivo del descuento"
        className="w-full px-3 py-2 border rounded-lg bg-white text-sm focus:outline-none focus:ring-2"
        style={{ borderColor: error ? '#DC2626' : '#E5E5E5' }}
      />

      {error && (
        <p className="text-xs font-medium" style={{ color: '#DC2626' }} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
