// layouts/LayoutPrincipal.jsx
import { useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../../components/layouts/SideBar';
import Navbar from '../../components/layouts/Navbar';
import useNarrowScreen from '../../hooks/useNarrowScreen';

export default function LayoutPrincipal() {
  // Inicializar estado directamente desde localStorage (lazy initialization)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    const savedState = localStorage.getItem('sidebarCollapsed');
    return savedState !== null ? JSON.parse(savedState) : false;
  });

  // Escuchar cambios en el sidebar
  useEffect(() => {
    const handleSidebarChange = (e) => {
      setSidebarCollapsed(e.detail.collapsed);
    };
    
    window.addEventListener('sidebarCollapsed', handleSidebarChange);
    
    return () => window.removeEventListener('sidebarCollapsed', handleSidebarChange);
  }, []);

  // Calcular el margen izquierdo según el estado del sidebar
  // En celular el menú es un cajón (sin margen); en tableta la barra va siempre colapsada
  const narrow = useNarrowScreen();
  const collapsed = sidebarCollapsed || narrow;
  const sidebarWidth = collapsed ? 'md:ml-[130px]' : 'md:ml-[306px]';
  const footerLeft = collapsed ? 'md:left-[130px]' : 'md:left-[306px]';

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#F5F5F5' }}>
      {/* Franja fija: el contenido se oculta bajo la barra superior flotante y aparece con un desvanecido, sin borde duro */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-10 hidden h-[114px] md:block"
        style={{ background: 'linear-gradient(to bottom, #F5F5F5 0, #F5F5F5 89px, rgba(245,245,245,0) 114px)' }}
      />
      {/* Igual abajo: el contenido se desvanece antes de llegar al pie fijo */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-10 hidden h-[95px] md:block"
        style={{ background: 'linear-gradient(to bottom, rgba(245,245,245,0) 0, #F5F5F5 30px, #F5F5F5 100%)' }}
      />
      <Sidebar />
      <Navbar />
      
      <main className={`
        ${sidebarWidth} 
        pt-4 md:pt-[50px] 
        p-4 sm:p-6 md:pb-[100px] 
        transition-all duration-300 ease-in-out
        min-h-[calc(100vh-4rem)]
      `}>
        <div className="max-w-7xl mx-auto">
          {/* Contenido principal con animación suave */}
          <div className="pagina-entra">
            <Outlet />
          </div>
          
          {/* Pie en celular: en pantallas anchas es la franja fija de abajo */}
          <footer className="md:hidden mt-8 pt-6 text-center text-xs border-t" style={{ borderColor: '#E5E5E5' }}>
            <p style={{ color: '#666666', fontFamily: "'Montserrat', sans-serif" }}>
              CABA UTM - Centro de Análisis Biológico y Agroalimentario
            </p>
            <p className="mt-1" style={{ color: '#999999' }}>
              Sistema de Trazabilidad de Análisis de Laboratorio
            </p>
            <p className="mt-2" style={{ color: '#CCCCCC' }}>
              © {new Date().getFullYear()} - Universidad Técnica de Manabí
            </p>
          </footer>
        </div>
      </main>

      {/* Pie fijo con identidad CABA UTM, visible en todas las pantallas del panel */}
      <footer
        className={`fixed bottom-[25px] right-[25px] z-20 hidden h-10 items-center justify-center gap-x-3 overflow-hidden rounded-2xl border border-gray-100 bg-white px-4 text-xs shadow-sm transition-all duration-300 md:flex ${footerLeft}`}
        style={{ fontFamily: "'Montserrat', sans-serif" }}
      >
        <span className="truncate font-medium" style={{ color: '#009933' }}>CABA UTM</span>
        <span className="truncate" style={{ color: '#666666' }}>Centro de Análisis Biológico y Agroalimentario</span>
        <span className="hidden truncate xl:inline" style={{ color: '#999999' }}>· Sistema de Trazabilidad de Análisis de Laboratorio</span>
        <span className="hidden truncate 2xl:inline" style={{ color: '#999999' }}>· © {new Date().getFullYear()} Universidad Técnica de Manabí</span>
      </footer>
    </div>
  );
}