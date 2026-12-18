// pages/auth/Login.jsx
import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../../store/authStore";
import { authService } from "../../services/authService";
import { Mail, Lock, Eye, EyeOff, AlertCircle, ArrowRight, Pause, Play } from "lucide-react";
import cabaLogo from "../../assets/logos/caba-transparente.png";
import utmLogo from "../../assets/logos/utm-web.png";

const GREEN = "#009933";
const GREEN_DARK = "#0B5D2A";
const YELLOW = "#FFCC33";

// Carga /animacion-caba.js una sola vez y la inicia cuando el div ya está en pantalla.
function cargarAnimacion() {
  if (window.iniciarAnimacionCaba) return window.iniciarAnimacionCaba();
  if (document.querySelector('script[data-animacion-caba]')) return;
  const script = document.createElement("script");
  script.src = "/animacion-caba.js";
  script.dataset.animacionCaba = "1";
  script.onload = () => window.iniciarAnimacionCaba?.();
  document.body.appendChild(script);
}

const FIELD_BORDER = "rgba(255,255,255,0.95)";
const fieldStyle = { borderColor: FIELD_BORDER, fontFamily: "'Montserrat', sans-serif", color: "#14401f" };
const focusOn = (e) => { e.target.style.borderColor = GREEN; e.target.style.boxShadow = `0 0 0 3px ${GREEN}30`; };
const focusOff = (e) => { e.target.style.borderColor = FIELD_BORDER; e.target.style.boxShadow = ""; };

// Onda que separa el formulario de la animación, en coordenadas 0..1 del recuadro.
function ondaPuntos(t) {
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const y = i / 48;
    const x = 0.075 + 0.04 * Math.sin(Math.PI * 2 * 0.85 * y + t * 0.7) + 0.018 * Math.sin(Math.PI * 2 * 2.2 * y - t * 1.1 + 1.3);
    pts.push(`${x.toFixed(4)},${y.toFixed(4)}`);
  }
  return pts;
}

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuthStore();

  const [formData, setFormData] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    setMounted(true);
    cargarAnimacion();
  }, []);

  const togglePause = () => {
    if (paused) window.animacionCaba?.reanudar();
    else window.animacionCaba?.pausar();
    setPaused((v) => !v);
  };

  // La línea amarilla se mece y una luz la recorre; se detiene con el botón de pausa.
  const clipRef = useRef(null);
  const lineRef = useRef(null);
  const glowRef = useRef(null);
  useEffect(() => {
    let frame;
    const dibujar = (t) => {
      const pts = ondaPuntos(t);
      const linea = `M${pts.join(" L")}`;
      clipRef.current?.setAttribute("d", `${linea} L1,1 L1,0 Z`);
      lineRef.current?.setAttribute("d", linea);
      const p = Math.min(1, Math.max(0, ((t * 0.12) % 1.3) - 0.15));
      const offsets = [0, Math.max(0, p - 0.12), p, Math.min(1, p + 0.12), 1];
      glowRef.current?.querySelectorAll("stop").forEach((stop, i) => stop.setAttribute("offset", offsets[i]));
    };
    if (paused) { dibujar(0); return undefined; }
    const inicio = performance.now();
    const cuadro = (ms) => { dibujar((ms - inicio) / 1000); frame = requestAnimationFrame(cuadro); };
    frame = requestAnimationFrame(cuadro);
    return () => cancelAnimationFrame(frame);
  }, [paused]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      if (!formData.email || !formData.password) {
        throw new Error("Por favor completa todos los campos");
      }

      const response = await authService.login(formData);
      login(response.data.user, response.data.token);

      setCelebrating(true);
      window.animacionCaba?.celebrar();
      setTimeout(() => {
        navigate("/quotes", { replace: true });
      }, 1500);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Error al iniciar sesión");
    } finally {
      setLoading(false);
    }
  };

  const posicion = window.matchMedia("(min-width: 1024px)").matches ? "0.55" : "0.5";
  const inputClass = "h-[52px] w-full rounded-2xl border bg-white/90 pl-12 text-[15px] shadow-[0_6px_18px_rgba(11,93,42,0.10)] transition-all placeholder:text-[#14401f]/55 focus:outline-none disabled:opacity-60";

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4 sm:p-8" style={{ background: "linear-gradient(135deg, #e9f6e4 0%, #f4faf1 50%, #e3f3dc 100%)" }}>
      {/* Círculos decorativos de fondo */}
      <div className="pointer-events-none absolute -top-40 -left-32 h-[26rem] w-[26rem] rounded-full border-[14px] border-white/60 bg-[#bfe3b4]/60" />
      <div className="pointer-events-none absolute top-8 right-[8%] h-28 w-28 rounded-full border-8 border-white/60 bg-[#cdeac4]/70" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 h-[22rem] w-[22rem] rounded-full border-[14px] border-white/60" style={{ backgroundColor: `${YELLOW}99` }} />

      {/* Define el borde ondulado de la animación */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <clipPath id="caba-seam" clipPathUnits="objectBoundingBox"><path ref={clipRef} d="M0.075,0 L0.075,1 L1,1 L1,0 Z" /></clipPath>
        </defs>
      </svg>

      <div
        className={`relative flex w-full max-w-6xl flex-col overflow-hidden rounded-[2rem] border-[6px] border-white/70 shadow-[0_30px_80px_rgba(11,93,42,0.25)] transition-all duration-700 ease-out lg:min-h-[640px] lg:h-[min(86vh,760px)] lg:flex-row ${mounted ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"}`}
        style={{ background: "linear-gradient(135deg, #e6f4e0 0%, #d6eed0 60%, #cbe8c3 100%)" }}
      >
        {/* Animación: derecha de la tarjeta en computadora; arriba (260px) en celular */}
        <div className="relative order-first h-[260px] w-full lg:absolute lg:inset-y-0 lg:right-0 lg:h-full lg:w-[58%] lg:[clip-path:url(#caba-seam)]">
          <div id="animacion-caba" data-posicion={posicion} className="h-full w-full" />
          <button
            type="button"
            onClick={togglePause}
            className="absolute bottom-4 right-4 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur transition hover:bg-black/40 focus:outline-none focus:ring-2 focus:ring-white/70"
            aria-label={paused ? "Reanudar animación" : "Pausar animación"}
            title={paused ? "Reanudar animación" : "Pausar animación"}
          >
            {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>
        </div>

        {/* Línea amarilla con brillo, en movimiento */}
        <svg
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden h-full w-[58%] lg:block"
          style={{ filter: "drop-shadow(0 0 7px rgba(255,204,51,0.95))" }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient ref={glowRef} id="caba-seam-glow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FFC400" />
              <stop offset="0.3" stopColor="#FFC400" />
              <stop offset="0.5" stopColor="#FFF6C2" />
              <stop offset="0.7" stopColor="#FFC400" />
              <stop offset="1" stopColor="#FFC400" />
            </linearGradient>
          </defs>
          <path ref={lineRef} d="M0.075,0 L0.075,1" fill="none" stroke="url(#caba-seam-glow)" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>

        {/* Formulario */}
        <main className="relative z-10 flex flex-1 items-center justify-center px-6 py-8 sm:px-12 lg:w-[42%] lg:flex-none lg:py-6">
          <div className="w-full max-w-sm">
            <img src={cabaLogo} alt="CABA, Centro de Análisis Biológico y Agroalimentario" className="mx-auto mb-4 h-28 w-auto" />
            <h1 className="mb-6 text-center text-4xl font-extrabold tracking-tight" style={{ color: "#12441f", fontFamily: "'Montserrat', sans-serif" }}>
              Bienvenido
            </h1>

            {error && (
              <div role="alert" className="mb-5 p-4 bg-red-50/80 border border-red-100 rounded-xl flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-red-700">
                  <p className="font-medium mb-1">No se pudo iniciar sesión</p>
                  <p className="text-red-600 text-xs">{error}</p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="relative">
                <label htmlFor="email" className="sr-only">Correo electrónico</label>
                <Mail className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2" style={{ color: GREEN_DARK }} />
                <input
                  id="email"
                  type="email"
                  name="email"
                  autoComplete="username"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="Correo electrónico"
                  required
                  disabled={loading}
                  className={`${inputClass} pr-4`}
                  style={fieldStyle}
                  onFocus={focusOn}
                  onBlur={focusOff}
                />
              </div>

              <div className="relative">
                <label htmlFor="password" className="sr-only">Contraseña</label>
                <Lock className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2" style={{ color: GREEN_DARK }} />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Contraseña"
                  required
                  disabled={loading}
                  className={`${inputClass} pr-12`}
                  style={fieldStyle}
                  onFocus={focusOn}
                  onBlur={focusOff}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-4 top-1/2 -translate-y-1/2"
                  style={{ color: GREEN_DARK }}
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={loading || celebrating}
                className="group relative mt-2 flex h-14 w-full items-center justify-center rounded-2xl text-white shadow-[0_10px_24px_rgba(11,93,42,0.35)] transition-all duration-200 hover:shadow-[0_14px_30px_rgba(11,93,42,0.45)] focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                style={{ background: `linear-gradient(90deg, ${GREEN_DARK} 0%, #2e8b30 100%)`, fontFamily: "'Montserrat', sans-serif", fontWeight: 700 }}
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Verificando credenciales...
                  </span>
                ) : (
                  <>
                    Ingresar
                    <span className="absolute right-2.5 flex h-9 w-9 items-center justify-center rounded-full transition-transform group-hover:translate-x-0.5" style={{ backgroundColor: YELLOW }}>
                      <ArrowRight className="h-5 w-5" style={{ color: "#12441f" }} />
                    </span>
                  </>
                )}
              </button>
            </form>

            <img src={utmLogo} alt="Universidad Técnica de Manabí" className="mx-auto mt-6 h-14 w-auto" />
            <p className="mt-3 text-center text-xs" style={{ color: "#4b6b53", fontFamily: "'Montserrat', sans-serif" }}>
              ¿Necesitas una cuenta o se te olvidó la contraseña? Contacta al administrador del laboratorio.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
