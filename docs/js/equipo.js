// En qué equipo está abierto Nexus: celular o computador. Cada equipo recuerda por su cuenta qué versión prefiere.
const wide = matchMedia('(min-width: 1000px) and (pointer: fine)');
const mobile = !!window.NexusApp || /android|iphone|ipad/i.test(navigator.userAgent);
export const place = mobile ? 'teléfono' : 'computador';

export const viewChoice = () => localStorage.getItem('vista') ?? '';
export const setView = (value) => { if (value) localStorage.setItem('vista', value); else localStorage.removeItem('vista'); };
// La versión de computador. Con la ventana angosta se usa la del celular, que es la que cabe.
export const isDesk = () => !mobile && wide.matches && viewChoice() !== 'celular';
export const onDeskChange = (fn) => wide.addEventListener('change', fn);

export const linked = () => !!localStorage.getItem('enlace');
// Un celular que se queda en casa, como el antiguo: ve todo, pero no anota por dónde anda ni cumple órdenes para el que va en el auto.
export const staysHome = () => { try { return !!JSON.parse(localStorage.getItem('enlace'))?.home; } catch { return false; } };
// Dónde queda lo que se guarda, dicho como es.
export const kept = () => (linked() ? 'Se guarda en tus equipos vinculados.' : `Queda solo en este ${place}.`);
