import Swal from 'sweetalert2';

// Descarga un documento recibido como blob y muestra el mensaje del servidor si falla.
export async function downloadDocument(fetchFile, filename) {
  try {
    const response = await fetchFile();
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    let message = 'No se pudo generar el documento. Inténtalo de nuevo.';
    try {
      message = JSON.parse(await error.response.data.text()).message || message;
    } catch { /* la respuesta no trae mensaje legible */ }
    await Swal.fire({ icon: 'error', title: 'No se pudo descargar', text: message, confirmButtonColor: '#009933' });
  }
}
