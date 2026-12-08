// app.js — lo que pasa cuando tocás cosas en PerritoYa.
// index.html dibuja las pantallas; este archivo las hace funcionar
// y habla con server.js usando fetch().

// ============ 1. ESTADO: lo que la app recuerda mientras está abierta ============
const estado = {
  lado: null,         // 'paseador' o 'dueno'
  usuario: null,      // lo que devuelve el servidor al entrar: { nombre, lado, perros }
  perroActual: null,  // el perro que se pasea (paseador) o que se mira (dueño)
  lugar: null,        // la promesa de la ubicación GPS (se pide al abrir la cámara)
  envio: null,        // la foto lista para mandar (sirve para "Reintentar")
  fotosDelDia: [],    // fotos del día que abrió el dueño
  fotoVista: 0,       // cuál de esas fotos se está mostrando
};

// Atajos para buscar elementos del HTML
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

// ============ 2. FECHAS Y HORAS ============
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const fechaLarga = (d) => `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; // "Lunes 7 de diciembre"
const hora = (iso) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
const mismoDia = (a, b) => a.toDateString() === b.toDateString();
const esHoy = (fecha) => mismoDia(new Date(fecha), new Date());

// ============ 3. NAVEGAR ENTRE PANTALLAS ============
// Muestra una pantalla y esconde las demás. Después prepara lo que esa pantalla necesita.
function mostrar(nombre) {
  for (const pantalla of $$('.pantalla')) {
    pantalla.hidden = pantalla.dataset.pantalla !== nombre;
  }
  window.scrollTo(0, 0);

  if (nombre !== 'camara') apagarCamara();          // la cámara solo vive en su pantalla
  if (nombre === 'inicio') delete document.body.dataset.lado; // vuelve el color neutro
  if (nombre === 'perros') cargarPerros();
  if (nombre === 'camara') prenderCamara();
  if (nombre === 'mapa') cargarMapaPaseador();
  if (nombre === 'semana') cargarSemana();
}

// Un solo "escuchador" para todos los botones con data-elegir o data-ir
document.addEventListener('click', (evento) => {
  const elegir = evento.target.closest('[data-elegir]');
  if (elegir) {
    estado.lado = elegir.dataset.elegir;
    document.body.dataset.lado = estado.lado; // ← esto pinta toda la app de rojo o verde
    limpiarLogin();
    mostrar('login');
    return;
  }
  const ir = evento.target.closest('[data-ir]');
  if (ir) mostrar(ir.dataset.ir);
});

// ============ 4. LOGIN: nombre + código de 4 números ============
const formLogin = $('#form-login');
const casillas = [...$$('.digito')];
const btnEntrar = $('#btn-entrar');
const mensajeLogin = $('#login-mensaje');
const pistaLogin = mensajeLogin.innerHTML; // el texto "Para probar: …", para volver a ponerlo

const codigo = () => casillas.map((c) => c.value).join('');

// El botón "Entrar" se habilita solo con nombre y los 4 números (estado Desactivado de Figma)
function revisarLogin() {
  btnEntrar.disabled = !($('#nombre').value.trim() && codigo().length === 4);
}

function limpiarLogin() {
  formLogin.reset();
  mensajeLogin.innerHTML = pistaLogin;
  revisarLogin();
}

casillas.forEach((casilla, i) => {
  casilla.addEventListener('input', () => {
    const numeros = casilla.value.replace(/\D/g, ''); // solo números
    casilla.value = '';
    // Si llegaron varios (escribir rápido o pegar "1234"), se reparten en las casillas siguientes
    [...numeros].forEach((numero, k) => { if (casillas[i + k]) casillas[i + k].value = numero; });
    if (numeros) casillas[Math.min(i + numeros.length, 3)].focus(); // salta a la que sigue
    revisarLogin();
  });
  casilla.addEventListener('focus', () => casilla.select()); // al tocarla, el número nuevo reemplaza al viejo
  casilla.addEventListener('keydown', (evento) => {
    // Borrar en una casilla vacía vuelve a la anterior
    if (evento.key === 'Backspace' && !casilla.value && casillas[i - 1]) casillas[i - 1].focus();
  });
});
$('#nombre').addEventListener('input', revisarLogin);

formLogin.addEventListener('submit', async (evento) => {
  evento.preventDefault(); // que el formulario no recargue la página
  btnEntrar.setAttribute('aria-busy', 'true'); // estado Cargando: aparecen los 3 puntitos
  try {
    const respuesta = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: $('#nombre').value, codigo: codigo(), lado: estado.lado }),
    });
    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error);
    estado.usuario = datos;
    mostrar(estado.lado === 'paseador' ? 'perros' : 'semana');
  } catch (error) {
    // TypeError = no llegó al servidor (sin internet o servidor apagado)
    mensajeLogin.textContent = error instanceof TypeError
      ? 'No hay conexión con el servidor. Probá de nuevo.'
      : error.message;
  } finally {
    btnEntrar.removeAttribute('aria-busy');
  }
});

// ============ 5. PEDIR FOTOS AL SERVIDOR ============
async function pedirFotos(filtro) {
  const respuesta = await fetch('/api/fotos?' + new URLSearchParams(filtro));
  return respuesta.json();
}

// ============ 6. PASEADOR: perros del día ============
async function cargarPerros() {
  $('#fecha-hoy').textContent = fechaLarga(new Date());
  const fotosDeHoy = (await pedirFotos({ paseador: estado.usuario.nombre })).filter((f) => esHoy(f.hora));
  const tieneFoto = (perro) => fotosDeHoy.some((f) => f.perro === perro.nombre);

  const lista = $('#lista-perros');
  lista.innerHTML = '';
  for (const perro of estado.usuario.perros) {
    const tarjeta = $('#tpl-perro').content.cloneNode(true); // copia el molde
    tarjeta.querySelector('[data-inicial]').textContent = perro.nombre[0];
    tarjeta.querySelector('[data-nombre]').textContent = perro.nombre;
    tarjeta.querySelector('[data-info]').textContent = `${perro.raza} · de ${perro.dueno}`;
    const estadoPerro = tarjeta.querySelector('[data-estado]');
    if (tieneFoto(perro)) {
      estadoPerro.textContent = 'Foto enviada';
      estadoPerro.classList.add('text-lado');
      tarjeta.querySelector('li').style.borderColor = 'var(--lado)';
    } else {
      estadoPerro.textContent = 'Pendiente';
      estadoPerro.classList.add('text-suave');
    }
    lista.append(tarjeta);
  }
  // El paseo en vivo es para el primer perro que todavía no tiene foto hoy
  estado.perroActual = estado.usuario.perros.find((p) => !tieneFoto(p)) || estado.usuario.perros[0];
}

// ============ 7. CÁMARA (solo en vivo, nunca galería) ============
let camara = null; // la "transmisión" de la cámara mientras está prendida

async function prenderCamara() {
  $('#paseando-a').textContent = `Paseando a ${estado.perroActual.nombre}`;
  estado.lugar = pedirUbicacion(); // pedimos el GPS ahora, así el permiso no aparece al enviar
  try {
    // facingMode 'environment' = la cámara de atrás del celular
    camara = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('#video').srcObject = camara;
  } catch {
    $('#paseando-a').textContent = 'No se pudo abrir la cámara. Revisá el permiso del navegador.';
  }
}

function apagarCamara() {
  if (!camara) return;
  camara.getTracks().forEach((pista) => pista.stop()); // apaga la lucecita de la cámara
  camara = null;
}

// Ubicación GPS. Si falla o la niegan, la foto se manda igual, sin punto en el mapa.
function pedirUbicacion() {
  return new Promise((resolver) => {
    if (!navigator.geolocation) return resolver(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolver({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolver(null),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  });
}

// Sacar la foto: copiamos el cuadro actual del video a un <canvas> y lo pasamos a JPG
$('#btn-foto').addEventListener('click', async () => {
  const video = $('#video');
  if (!camara || !video.videoWidth) return; // la cámara todavía no arrancó

  const lienzo = $('#lienzo');
  const escala = Math.min(1, 720 / video.videoWidth); // máximo 720px de ancho: pesa menos
  lienzo.width = Math.round(video.videoWidth * escala);
  lienzo.height = Math.round(video.videoHeight * escala);
  lienzo.getContext('2d').drawImage(video, 0, 0, lienzo.width, lienzo.height);
  const imagen = lienzo.toDataURL('image/jpeg', 0.7); // la foto como texto (base64)

  $('#foto-enviando').src = imagen;
  mostrar('enviando');
  const lugar = await estado.lugar;
  // OJO: no mandamos la hora. La pone el servidor cuando la foto llega.
  estado.envio = {
    perro: estado.perroActual.nombre,
    paseador: estado.usuario.nombre,
    lat: lugar ? lugar.lat : null,
    lng: lugar ? lugar.lng : null,
    imagen,
  };
  enviarFoto();
});

async function enviarFoto() {
  $('#envio-titulo').textContent = 'Enviando foto…';
  $('#envio-texto').textContent = 'La hora la pone el servidor, no el celular.';
  $('#btn-reintentar').hidden = true;
  try {
    const respuesta = await fetch('/api/fotos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(estado.envio),
    });
    if (!respuesta.ok) throw new Error();
    estado.envio = null;
    mostrar('perros'); // vuelve a la lista y el perro aparece con "Foto enviada"
  } catch {
    $('#envio-titulo').textContent = 'No se pudo enviar';
    $('#envio-texto').textContent = 'Revisá la conexión. La foto no se perdió.';
    $('#btn-reintentar').hidden = false;
  }
}
$('#btn-reintentar').addEventListener('click', enviarFoto);

// ============ 8. MAPAS (Leaflet) ============
const mapas = {};               // guardamos cada mapa para no crearlo dos veces
const PALERMO = [-34.5809, -58.4210]; // si no hay puntos, el mapa arranca acá
const colorLado = () => getComputedStyle(document.body).getPropertyValue('--lado').trim();

function dibujarMapa(id, fotos) {
  if (!mapas[id]) {
    mapas[id] = L.map(id, { zoomControl: false });
    // Mapa de OpenStreetMap (gratis, sin clave). El CSS de index.html lo oscurece.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 19,
    }).addTo(mapas[id]);
    mapas[id].puntos = L.layerGroup().addTo(mapas[id]);
  }
  const mapa = mapas[id];
  mapa.invalidateSize(); // el mapa estaba escondido: le pedimos que vuelva a medirse
  mapa.puntos.clearLayers();

  const conLugar = fotos.filter((f) => f.lat !== null && f.lng !== null);
  for (const foto of conLugar) {
    L.circleMarker([foto.lat, foto.lng], {
      radius: 8, color: '#0B0A09', weight: 2, fillColor: colorLado(), fillOpacity: 1,
    }).bindTooltip(hora(foto.hora)).addTo(mapa.puntos);
  }
  if (conLugar.length) {
    mapa.fitBounds(conLugar.map((f) => [f.lat, f.lng]), { padding: [40, 40], maxZoom: 16 });
  } else {
    mapa.setView(PALERMO, 14);
  }
}

// Mapa del paseador: las fotos de hoy + una "pastilla" con la hora de cada una
async function cargarMapaPaseador() {
  const fotosDeHoy = (await pedirFotos({ paseador: estado.usuario.nombre })).filter((f) => esHoy(f.hora));
  dibujarMapa('mapa-paseador', fotosDeHoy);

  const horas = $('#horas-paseador');
  horas.innerHTML = '';
  if (!fotosDeHoy.length) {
    horas.innerHTML = '<p class="t-secundario text-suave">Todavía no sacaste fotos hoy.</p>';
  }
  for (const foto of fotosDeHoy) {
    const pastilla = document.createElement('span');
    pastilla.className = 't-nota px-3 py-1 rounded-full bg-superficie';
    pastilla.style.boxShadow = 'inset 0 0 0 1px var(--lado)';
    pastilla.textContent = hora(foto.hora);
    horas.append(pastilla);
  }
}

// ============ 9. DUEÑO: la semana ============
async function cargarSemana() {
  const perro = estado.usuario.perros[0];
  estado.perroActual = perro;
  $('#nombre-perro').textContent = perro.nombre;
  const fotos = await pedirFotos({ perro: perro.nombre });

  const lista = $('#lista-dias');
  lista.innerHTML = '';
  // Los últimos 7 días, de hace 6 días hasta hoy
  for (let diasAtras = 6; diasAtras >= 0; diasAtras--) {
    const dia = new Date();
    dia.setDate(dia.getDate() - diasAtras);
    const fotosDelDia = fotos.filter((f) => mismoDia(new Date(f.hora), dia));
    const hay = fotosDelDia.length > 0;

    const fila = $('#tpl-dia').content.cloneNode(true);
    const boton = fila.querySelector('button');
    const caja = fila.querySelector('[data-caja]');
    fila.querySelector('[data-corto]').textContent = DIAS[dia.getDay()].slice(0, 3);
    fila.querySelector('[data-numero]').textContent = dia.getDate();
    fila.querySelector('[data-nombre]').textContent = diasAtras === 0 ? 'Hoy' : DIAS[dia.getDay()];
    fila.querySelector('[data-fotos]').textContent = hay
      ? `${fotosDelDia.length} ${fotosDelDia.length === 1 ? 'foto' : 'fotos'}`
      : 'Sin paseo';

    if (hay) {
      caja.classList.add('bg-lado', 'text-fondo');
      fila.querySelector('[data-fotos]').classList.add('text-lado');
      boton.addEventListener('click', () => abrirDia(dia, fotosDelDia));
    } else {
      caja.classList.add('bg-fondo', 'text-suave');
      fila.querySelector('[data-nombre]').classList.add('text-suave');
      fila.querySelector('[data-fotos]').classList.add('text-suave');
      boton.disabled = true; // un día sin paseo no se puede abrir
    }
    if (diasAtras === 0) boton.style.border = '2px solid var(--lado)'; // "Hoy" resaltado
    lista.append(fila);
  }
}

// ============ 10. DUEÑO: el detalle de un día ============
function abrirDia(dia, fotos) {
  estado.fotosDelDia = fotos;
  estado.fotoVista = 0;
  $('#detalle-dia').textContent = `${DIAS[dia.getDay()]} ${dia.getDate()}`; // "Lunes 7"
  mostrar('detalle');
  verFoto();
}

function verFoto() {
  const foto = estado.fotosDelDia[estado.fotoVista];
  const imagen = $('#detalle-foto');
  if (foto.imagen) imagen.src = foto.imagen;
  else imagen.removeAttribute('src'); // las fotos de ejemplo no tienen imagen
  $('#detalle-hora').textContent = hora(foto.hora);
  $('#detalle-paseador').textContent = `Paseado por ${foto.paseador}`;
  dibujarMapa('mapa-dueno', [foto]);

  // Un puntito por foto: el pintado es el que estás viendo. Tocalo para cambiar de foto.
  const puntos = $('#detalle-puntos');
  puntos.innerHTML = '';
  estado.fotosDelDia.forEach((_, i) => {
    const punto = document.createElement('button');
    punto.type = 'button';
    punto.className = 'w-6 h-6 grid place-items-center';
    punto.setAttribute('aria-label', `Ver foto ${i + 1}`);
    punto.innerHTML = `<span class="block rounded-full ${i === estado.fotoVista ? 'w-2.5 h-2.5 bg-lado' : 'w-2 h-2 bg-borde'}"></span>`;
    punto.addEventListener('click', () => { estado.fotoVista = i; verFoto(); });
    puntos.append(punto);
  });
  const texto = document.createElement('span');
  texto.className = 't-nota text-suave';
  texto.textContent = `${estado.fotoVista + 1} de ${estado.fotosDelDia.length} ${estado.fotosDelDia.length === 1 ? 'foto' : 'fotos'}`;
  puntos.append(texto);
}
