import Swal from 'sweetalert2';

// Muestra los avisos del servidor. No bloquea: el dato ya quedó guardado.
export async function showWarnings(warnings) {
  if (!warnings?.length) return;
  await Swal.fire({
    icon: 'warning',
    title: 'Guardado, pero revisa esto',
    text: warnings.join(' '),
    confirmButtonColor: '#009933',
  });
}
