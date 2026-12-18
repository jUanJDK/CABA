import { useEffect, useState } from 'react';

// true en pantallas de menos de 1024 px (celular y tableta): la barra lateral va colapsada.
const QUERY = '(max-width: 1023px)';

export default function useNarrowScreen() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(QUERY);
    const onChange = (e) => setNarrow(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return narrow;
}
