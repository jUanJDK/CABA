import Swal from "sweetalert2";
import { quoteService } from "../services/quoteService";

// Pide confirmación y borra un borrador. Devuelve true si se borró.
export async function confirmAndDeleteQuote(quote) {
  const result = await Swal.fire({
    title: "¿Borrar este borrador?",
    text: `Se borrará la cotización ${quote.quoteNumber} y no se podrá recuperar.`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonColor: "#DC2626",
    cancelButtonColor: "#666666",
    confirmButtonText: "Sí, borrar",
    cancelButtonText: "Cancelar",
    reverseButtons: true,
  });
  if (!result.isConfirmed) return false;

  try {
    await quoteService.remove(quote.id);
    await Swal.fire({
      icon: "success",
      title: "Borrador borrado",
      timer: 1800,
      timerProgressBar: true,
      showConfirmButton: false,
    });
    return true;
  } catch (error) {
    await Swal.fire({
      icon: "error",
      title: "No se pudo borrar",
      text: error.response?.data?.message || "Inténtalo de nuevo",
      confirmButtonColor: "#009933",
    });
    return false;
  }
}
