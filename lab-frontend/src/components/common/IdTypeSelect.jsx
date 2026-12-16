export default function IdTypeSelect({ value, onChange }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-gray-700">Tipo de identificación</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm">
        <option value="CEDULA_RUC">Cédula o RUC</option>
        <option value="PASAPORTE">Pasaporte</option>
      </select>
    </label>
  );
}
