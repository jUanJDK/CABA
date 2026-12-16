import CANTONS from '../../lib/ecuador.json';

const OUTSIDE = 'Fuera de Ecuador';
const BOX = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100 disabled:bg-gray-50';

// Provincia y cantón en cascada. Un texto antiguo que no está en la lista se conserva.
export default function LocationFields({ province, canton, onChange, required = false, suffix = '', notes = {} }) {
  const provinces = Object.keys(CANTONS);
  const cantons = CANTONS[province] || [];
  const mark = required ? ' *' : '';
  const label = (text) => <span className="mb-1 block font-medium text-gray-700">{text}{suffix}{mark}</span>;
  const changeProvince = (value) => onChange({ province: value, canton: (CANTONS[value] || []).includes(canton) ? canton : '' });
  return (
    <>
      <div>
        <label className="block text-sm">
          {label('Provincia')}
          <select value={province || ''} onChange={(event) => changeProvince(event.target.value)} required={required} className={BOX}>
            <option value="">Selecciona</option>
            {province && !provinces.includes(province) && province !== OUTSIDE && <option value={province}>{province} (escrito antes)</option>}
            {provinces.map((name) => <option key={name} value={name}>{name}</option>)}
            <option value={OUTSIDE}>{OUTSIDE}</option>
          </select>
        </label>
        {notes.province}
      </div>
      <div>
        <label className="block text-sm">
          {label(province === OUTSIDE ? 'Ciudad y país' : 'Cantón')}
          {province === OUTSIDE ? (
            <input value={canton || ''} onChange={(event) => onChange({ province, canton: event.target.value })} required={required} maxLength={120} className={BOX} />
          ) : (
            <select value={canton || ''} onChange={(event) => onChange({ province, canton: event.target.value })} required={required} disabled={!province} className={BOX}>
              <option value="">{province ? 'Selecciona' : 'Elige primero la provincia'}</option>
              {canton && !cantons.includes(canton) && <option value={canton}>{canton} (escrito antes)</option>}
              {cantons.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          )}
        </label>
        {notes.canton}
      </div>
    </>
  );
}
