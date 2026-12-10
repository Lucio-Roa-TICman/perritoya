// app.js — lo que pasa cuando tocás cosas en PerritoYa.
// index.html dibuja las pantallas; este archivo las hace funcionar
// y habla con server.js usando fetch().

// ============ 1. ESTADO: lo que la app recuerda mientras está abierta ============
const estado = {
  lado: null,         // 'paseador' o 'dueno'
  usuario: null,      // lo que devolvió el servidor al entrar: { lado, nombre, ... }
  perros: [],         // los perros que se están viendo (cada uno trae sus fotos)
  perroActual: null,  // el perro que se pasea (paseador) o que se mira (dueño)
  lugar: null,        // la promesa de la ubicación GPS (se pide al abrir la cámara)
  envio: null,        // la foto lista para mandar (sirve para "Reintentar")
  semanaHasta: null,  // el último día que muestra el calendario del dueño
  diaElegido: null,   // el día del calendario que tocó el dueño
  fotosDelDia: [],    // las fotos de ese día
  fotoVista: 0,       // cuál de esas fotos está elegida
  pines: [],          // los pines del mapa de ese día (uno por foto)
};

// Atajos para buscar elementos del HTML
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

// ============ 2. HABLAR CON EL SERVIDOR ============
// pedir('/api/perros?paseador=Juan')    → GET: trae datos
// pedir('/api/perros', { nombre: … })   → POST: manda datos
// Si el servidor contesta con error, lanza el mensaje que mandó el servidor.
async function pedir(ruta, datos) {
  const opciones = datos === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
  };
  const respuesta = await fetch(ruta, opciones);
  const json = await respuesta.json().catch(() => ({})); // si no vino JSON, queda vacío
  if (!respuesta.ok) throw new Error(json.error || 'El servidor no pudo contestar. Probá de nuevo.');
  return json;
}

// El texto para mostrar cuando algo sale mal
function mensajeDeError(error) {
  // TypeError = el pedido ni llegó al servidor (sin internet o servidor apagado)
  return error instanceof TypeError ? 'No hay conexión con el servidor. Probá de nuevo.' : error.message;
}

// Un renglón gris para las listas vacías o con error
function aviso(texto) {
  const renglon = document.createElement('li');
  renglon.className = 't-secundario text-suave';
  renglon.textContent = texto;
  return renglon;
}

// ============ 3. FECHAS Y HORAS ============
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const fechaLarga = (d) => `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; // "Lunes 7 de diciembre"
const diaCorto = (d) => `${DIAS[d.getDay()]} ${d.getDate()}`;                             // "Lunes 7"
const hora = (iso) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const mismoDia = (a, b) => a.toDateString() === b.toDateString();
const esHoy = (iso) => mismoDia(new Date(iso), new Date());
const plural = (n, una, varias) => `${n} ${n === 1 ? una : varias}`; // plural(3, 'foto', 'fotos') → "3 fotos"

// Un día (a las 00:00), corrido "dias" para adelante o para atrás
function sumarDias(fecha, dias) {
  const dia = new Date(fecha);
  dia.setDate(dia.getDate() + dias);
  dia.setHours(0, 0, 0, 0);
  return dia;
}

// ============ 4. NAVEGAR ENTRE PANTALLAS ============
// Lo que hay que preparar al entrar a cada pantalla
const alEntrar = {
  inicio: salir,
  perros: cargarPerros,
  invitar: mostrarCodigo,
  camara: prenderCamara,
  mapa: cargarMapaPaseador,
  misperros: cargarMisPerros,
  agregar: limpiarAgregar,
  semana: dibujarSemana,
};

// Muestra una pantalla y esconde las demás. Después prepara lo que esa pantalla necesita.
function mostrar(nombre) {
  for (const pantalla of $$('.pantalla')) {
    pantalla.hidden = pantalla.dataset.pantalla !== nombre;
  }
  window.scrollTo(0, 0);
  if (nombre !== 'camara') apagarCamara(); // la cámara solo vive en su pantalla
  if (alEntrar[nombre]) alEntrar[nombre]();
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

// Volver al inicio = salir: la app se olvida de quién eras
function salir() {
  delete document.body.dataset.lado; // vuelve el color neutro
  estado.usuario = null;
  estado.perros = [];
}

// ============ 5. LOGIN: nombre + código de 4 números ============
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
  if (btnEntrar.disabled) return;
  btnEntrar.setAttribute('aria-busy', 'true'); // estado Cargando: aparecen los 3 puntitos
  try {
    // El servidor revisa el código. Si está bien, devuelve quién sos.
    estado.usuario = await pedir('/api/login', { nombre: $('#nombre').value, codigo: codigo(), lado: estado.lado });
    mostrar(estado.lado === 'paseador' ? 'perros' : 'misperros');
  } catch (error) {
    mensajeLogin.textContent = mensajeDeError(error);
  } finally {
    btnEntrar.removeAttribute('aria-busy');
  }
});

// ============ 6. PASEADOR: perros de hoy ============
async function cargarPerros() {
  $('#fecha-hoy').textContent = fechaLarga(new Date());
  const lista = $('#lista-perros');
  try {
    estado.perros = await pedir('/api/perros?' + new URLSearchParams({ paseador: estado.usuario.nombre }));
  } catch (error) {
    lista.replaceChildren(aviso(mensajeDeError(error)));
    return;
  }

  lista.replaceChildren(); // borra la lista vieja
  if (!estado.perros.length) {
    lista.append(aviso('Todavía no tenés perros. Invitá a tus clientes: cuando carguen sus perros, aparecen acá.'));
  }
  for (const perro of estado.perros) {
    const tarjeta = $('#tpl-perro').content.cloneNode(true); // copia el molde
    const boton = tarjeta.querySelector('button');
    tarjeta.querySelector('[data-inicial]').textContent = perro.nombre[0].toUpperCase();
    tarjeta.querySelector('[data-nombre]').textContent = perro.nombre;
    tarjeta.querySelector('[data-info]').textContent = (perro.raza ? `${perro.raza} · ` : '') + `de ${perro.dueno}`;

    const fotosDeHoy = perro.fotos.filter((f) => esHoy(f.hora));
    const estadoPerro = tarjeta.querySelector('[data-estado]');
    if (fotosDeHoy.length) {
      // Lo hecho queda en gris, con la hora de la última foto
      estadoPerro.textContent = `✓ Enviada ${hora(fotosDeHoy[fotosDeHoy.length - 1].hora)}`;
      estadoPerro.classList.add('text-suave');
    } else {
      // Lo que falta va en el color del lado: es lo que tiene que hacer
      estadoPerro.textContent = 'Sacar foto ›';
      estadoPerro.classList.add('text-lado');
      boton.style.borderColor = 'var(--lado)';
    }
    // Tocar el perro abre la cámara para sacarle la foto
    boton.addEventListener('click', () => {
      estado.perroActual = perro;
      mostrar('camara');
    });
    lista.append(tarjeta);
  }
}

// ============ 7. PASEADOR: invitar dueños ============
function mostrarCodigo() {
  const codigoDuenos = estado.usuario.codigoDuenos;
  // Un cuadradito por número
  const casillasCodigo = [...codigoDuenos].map((numero) => {
    const casilla = document.createElement('span');
    casilla.className = 'w-14 h-16 rounded-2xl grid place-items-center t-titulo';
    casilla.style.boxShadow = 'inset 0 0 0 1.5px var(--lado)';
    casilla.textContent = numero;
    return casilla;
  });
  $('#codigo-duenos').replaceChildren(...casillasCodigo);

  // El mensaje para WhatsApp: el link de la app + el código. wa.me abre WhatsApp con el texto listo.
  const mensaje = `¡Hola! Soy ${estado.usuario.nombre}, tu paseador. Para ver los paseos de tu perro, `
    + `entrá a ${location.origin}, tocá "Soy dueño" y poné tu nombre y este código: ${codigoDuenos}`;
  $('#btn-whatsapp').href = 'https://wa.me/?text=' + encodeURIComponent(mensaje);
}

$('#btn-copiar').addEventListener('click', async () => {
  const boton = $('#btn-copiar');
  try {
    await navigator.clipboard.writeText(estado.usuario.codigoDuenos);
    boton.textContent = '¡Copiado!';
  } catch {
    boton.textContent = `El código es ${estado.usuario.codigoDuenos}`; // si el navegador no deja copiar
  }
  setTimeout(() => { boton.textContent = 'Copiar código'; }, 2000);
});

// ============ 8. CÁMARA (solo en vivo, nunca galería) ============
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
  // Esperamos la ubicación, pero no más de 5 segundos (por si nunca contestan el permiso).
  // Promise.race = gana lo que llegue primero: la ubicación o los 5 segundos.
  const sinLugar = new Promise((resolver) => setTimeout(() => resolver(null), 5000));
  const lugar = await Promise.race([estado.lugar, sinLugar]);
  // OJO: no mandamos la hora. La pone el servidor cuando la foto llega.
  estado.envio = {
    perroId: estado.perroActual.id,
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
    await pedir('/api/fotos', estado.envio);
    estado.envio = null;
    mostrar('perros'); // vuelve a la lista y el perro aparece con "✓ Enviada"
  } catch (error) {
    $('#envio-titulo').textContent = 'No se pudo enviar';
    $('#envio-texto').textContent = `${mensajeDeError(error)} La foto no se perdió.`;
    $('#btn-reintentar').hidden = false;
  }
}
$('#btn-reintentar').addEventListener('click', enviarFoto);

// ============ 9. MAPAS (Leaflet) ============
const mapas = {};                     // guardamos cada mapa para no crearlo dos veces
const PALERMO = [-34.5809, -58.4210]; // si no hay puntos, el mapa arranca acá
const colorLado = () => getComputedStyle(document.body).getPropertyValue('--lado').trim();
const conLugar = (fotos) => fotos.filter((f) => f.lat !== null && f.lng !== null);

// Prepara el mapa de ese id (lo crea la primera vez) y le borra los puntos viejos
function prepararMapa(id) {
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
  return mapa;
}

// Acerca el mapa para que entren todas las fotos (si no hay, lo deja en Palermo)
function encuadrar(mapa, fotos) {
  if (fotos.length) {
    mapa.fitBounds(fotos.map((f) => [f.lat, f.lng]), { padding: [50, 50], maxZoom: 16 });
  } else {
    mapa.setView(PALERMO, 14);
  }
}

// Un punto redondo por foto (mapa del paseador y mapa chico de la foto grande)
function dibujarPuntos(id, fotos) {
  const mapa = prepararMapa(id);
  for (const foto of conLugar(fotos)) {
    L.circleMarker([foto.lat, foto.lng], {
      radius: 8, color: '#0B0A09', weight: 2, fillColor: colorLado(), fillOpacity: 1,
    }).bindTooltip(hora(foto.hora)).addTo(mapa.puntos);
  }
  encuadrar(mapa, conLugar(fotos));
}

// ============ 10. PASEADOR: mapa de hoy ============
function cargarMapaPaseador() {
  // Juntamos las fotos de hoy de todos los perros, ordenadas por hora
  const fotosDeHoy = estado.perros
    .flatMap((perro) => perro.fotos)
    .filter((f) => esHoy(f.hora))
    .sort((a, b) => new Date(a.hora) - new Date(b.hora));
  dibujarPuntos('mapa-paseador', fotosDeHoy);

  const horas = $('#horas-paseador');
  horas.replaceChildren();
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

// ============ 11. DUEÑO: mis perros ============
async function cargarMisPerros() {
  const { nombre, paseador } = estado.usuario;
  $('#hola-dueno').textContent = nombre;
  const lista = $('#lista-mis-perros');
  try {
    // Solo los perros de este dueño: el servidor filtra por paseador y dueño
    estado.perros = await pedir('/api/perros?' + new URLSearchParams({ paseador, dueno: nombre }));
  } catch (error) {
    lista.replaceChildren(aviso(mensajeDeError(error)));
    return;
  }

  // La tarjeta grande: cuántos perros tiene y cuántos paseos hubo en los últimos 7 días
  const cantidad = estado.perros.length;
  const haceUnaSemana = sumarDias(new Date(), -6);
  let paseos = 0;
  for (const perro of estado.perros) paseos += diasConPaseo(perro, haceUnaSemana);
  $('#cantidad-perros').textContent = cantidad;
  $('#cantidad-texto').textContent = cantidad === 1 ? 'perro a tu nombre' : 'perros a tu nombre';
  $('#cantidad-detalle').textContent = `Los pasea ${paseador} · `
    + (paseos ? `${plural(paseos, 'paseo', 'paseos')} esta semana` : 'sin paseos esta semana');

  lista.replaceChildren();
  if (!cantidad) {
    lista.append(aviso(`Todavía no cargaste ningún perro. Agregá el primero y ${paseador} lo va a ver en su lista.`));
  }
  for (const perro of estado.perros) {
    const tarjeta = $('#tpl-mi-perro').content.cloneNode(true);
    const fotosDeHoy = perro.fotos.filter((f) => esHoy(f.hora)).length;
    tarjeta.querySelector('[data-inicial]').textContent = perro.nombre[0].toUpperCase();
    tarjeta.querySelector('[data-nombre]').textContent = perro.nombre;
    tarjeta.querySelector('[data-info]').textContent = (perro.raza ? `${perro.raza} · ` : '')
      + (fotosDeHoy ? `${plural(fotosDeHoy, 'foto', 'fotos')} hoy` : 'sin paseo hoy');
    // Tocar el perro abre su semana
    tarjeta.querySelector('button').addEventListener('click', () => abrirPerro(perro));
    lista.append(tarjeta);
  }
}

// En cuántos días distintos salió el perro desde esa fecha (3 fotos el mismo día = 1 paseo)
function diasConPaseo(perro, desde) {
  const dias = perro.fotos
    .filter((f) => new Date(f.hora) >= desde)
    .map((f) => new Date(f.hora).toDateString());
  return new Set(dias).size; // un Set no guarda repetidos
}

// ============ 12. DUEÑO: agregar perro ============
const formPerro = $('#form-perro');
const btnGuardarPerro = $('#btn-guardar-perro');

function limpiarAgregar() {
  formPerro.reset();
  $('#perro-mensaje').textContent = '';
  for (const lugar of $$('.nombre-paseador')) lugar.textContent = estado.usuario.paseador;
  revisarPerro();
}

// "Guardar perro" se habilita con el nombre. La nota de abajo usa el nombre que escribís.
function revisarPerro() {
  const nombre = $('#perro-nombre').value.trim();
  btnGuardarPerro.disabled = !nombre;
  const otro = estado.perros[0];
  $('#perro-nota').textContent = `Las fotos de ${nombre || 'tu perro'} van a tener su propio calendario`
    + (otro ? `, separado del de ${otro.nombre}.` : '.');
}
$('#perro-nombre').addEventListener('input', revisarPerro);

formPerro.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  if (btnGuardarPerro.disabled) return;
  btnGuardarPerro.setAttribute('aria-busy', 'true');
  try {
    await pedir('/api/perros', {
      nombre: $('#perro-nombre').value,
      raza: $('#perro-raza').value,
      dueno: estado.usuario.nombre,
      paseador: estado.usuario.paseador,
    });
    mostrar('misperros'); // vuelve a la lista, que ya trae el perro nuevo
  } catch (error) {
    $('#perro-mensaje').textContent = mensajeDeError(error);
  } finally {
    btnGuardarPerro.removeAttribute('aria-busy');
  }
});

// ============ 13. DUEÑO: la semana del perro (calendario + mapa) ============
function abrirPerro(perro) {
  estado.perroActual = perro;
  estado.semanaHasta = sumarDias(new Date(), 0); // la semana termina hoy
  elegirUltimoDiaConPaseo();
  mostrar('semana');
}

// Las fotos del perro en ese día, ordenadas por hora
function fotosDe(dia) {
  return estado.perroActual.fotos
    .filter((f) => mismoDia(new Date(f.hora), dia))
    .sort((a, b) => new Date(a.hora) - new Date(b.hora));
}

// Arranca en el último día de la semana con paseo (si no hubo ninguno, en el último día)
function elegirUltimoDiaConPaseo() {
  estado.diaElegido = estado.semanaHasta;
  for (let atras = 0; atras < 7; atras++) {
    const dia = sumarDias(estado.semanaHasta, -atras);
    if (fotosDe(dia).length) {
      estado.diaElegido = dia;
      break;
    }
  }
  estado.fotoVista = 0;
}

function moverSemana(dias) {
  estado.semanaHasta = sumarDias(estado.semanaHasta, dias);
  elegirUltimoDiaConPaseo();
  dibujarSemana();
}
$('#semana-antes').addEventListener('click', () => moverSemana(-7));
$('#semana-despues').addEventListener('click', () => moverSemana(7));

function dibujarSemana() {
  for (const lugar of $$('.nombre-perro')) lugar.textContent = estado.perroActual.nombre;

  // El título del calendario: "1 al 7 de diciembre" (o "28 de noviembre al 4 de diciembre")
  const desde = sumarDias(estado.semanaHasta, -6);
  const hasta = estado.semanaHasta;
  $('#semana-rango').textContent = desde.getMonth() === hasta.getMonth()
    ? `${desde.getDate()} al ${hasta.getDate()} de ${MESES[hasta.getMonth()]}`
    : `${desde.getDate()} de ${MESES[desde.getMonth()]} al ${hasta.getDate()} de ${MESES[hasta.getMonth()]}`;
  $('#semana-despues').disabled = mismoDia(hasta, new Date()); // no se puede ir al futuro

  // Los 7 días: punto si hubo paseo; pintado el que estás viendo
  const dias = [];
  for (let i = 0; i < 7; i++) {
    const dia = sumarDias(desde, i);
    const fotos = fotosDe(dia).length;
    const boton = $('#tpl-dia').content.cloneNode(true).querySelector('button');
    boton.querySelector('[data-corto]').textContent = DIAS[dia.getDay()].slice(0, 3); // "Lun"
    boton.querySelector('[data-numero]').textContent = dia.getDate();
    boton.querySelector('[data-punto]').style.visibility = fotos ? 'visible' : 'hidden';
    boton.setAttribute('aria-pressed', mismoDia(dia, estado.diaElegido));
    boton.setAttribute('aria-label', `${fechaLarga(dia)}: ${fotos ? plural(fotos, 'foto', 'fotos') : 'sin paseo'}`);
    boton.addEventListener('click', () => {
      estado.diaElegido = dia;
      estado.fotoVista = 0;
      dibujarSemana();
    });
    dias.push(boton);
  }
  $('#dias-semana').replaceChildren(...dias);
  dibujarDia();
}

// El mapa del día elegido: cada foto es un "pin" en el lugar donde se sacó
function dibujarDia() {
  estado.fotosDelDia = fotosDe(estado.diaElegido);
  const hubo = estado.fotosDelDia.length > 0;
  $('#semana-sin-paseo').hidden = hubo; // un día sin paseo también es información
  $('#semana-foto').hidden = !hubo;

  const mapa = prepararMapa('mapa-semana');
  estado.pines = estado.fotosDelDia.map((foto, i) => {
    if (foto.lat === null) return null; // sin ubicación no hay pin
    return L.marker([foto.lat, foto.lng], { icon: iconoPin(foto, false), title: `Foto de las ${hora(foto.hora)}` })
      // Tocar un pin lo elige; tocar el que ya está elegido abre la foto grande
      .on('click', () => (i === estado.fotoVista ? verFotoGrande() : elegirFoto(i)))
      .addTo(mapa.puntos);
  });
  encuadrar(mapa, conLugar(estado.fotosDelDia));
  if (hubo) elegirFoto(Math.min(estado.fotoVista, estado.fotosDelDia.length - 1));
}

// El dibujo del pin: la foto chiquita (o una huellita si no tiene imagen) y la hora abajo
function iconoPin(foto, elegido) {
  const lado = elegido ? 60 : 44; // el elegido es más grande
  const adentro = foto.conImagen ? `<img src="/api/fotos/${foto.id}" alt="">` : '<svg><use href="#i-huella"/></svg>';
  return L.divIcon({
    className: '', // sin el cuadrado blanco que Leaflet pone por defecto
    html: `<div class="pin ${elegido ? 'elegido' : ''}"><div class="pin-foto">${adentro}</div>`
      + `<span class="pin-hora">${hora(foto.hora)}</span></div>`,
    iconSize: [lado + 4, lado + 26],
    iconAnchor: [(lado + 4) / 2, lado / 2], // el centro de la foto queda justo en el lugar
  });
}

// Elegir una foto del día: se agranda su pin y abajo aparecen sus datos
function elegirFoto(i) {
  estado.fotoVista = i;
  estado.pines.forEach((pin, k) => {
    if (!pin) return;
    pin.setIcon(iconoPin(estado.fotosDelDia[k], k === i));
    pin.setZIndexOffset(k === i ? 1000 : 0); // el elegido queda arriba de los otros
  });
  const foto = estado.fotosDelDia[i];
  $('#semana-foto-titulo').textContent = `${diaCorto(estado.diaElegido)} · ${hora(foto.hora)}`;
  $('#semana-foto-texto').textContent = `Foto ${i + 1} de ${estado.fotosDelDia.length} · Paseado por ${foto.paseador}`
    + (foto.lat === null ? ' · sin ubicación' : '');
}
$('#semana-foto').addEventListener('click', () => verFotoGrande());

// ============ 14. DUEÑO: la foto grande ============
function verFotoGrande() {
  mostrar('detalle');
  const foto = estado.fotosDelDia[estado.fotoVista];
  $('#detalle-dia').textContent = `${estado.perroActual.nombre} · ${diaCorto(estado.diaElegido)}`; // "Toby · Lunes 7"
  const imagen = $('#detalle-foto');
  imagen.onerror = () => imagen.removeAttribute('src'); // si la imagen no llega, se ve el fondo
  if (foto.conImagen) imagen.src = `/api/fotos/${foto.id}`; // el servidor manda la imagen sola
  else imagen.removeAttribute('src'); // las fotos de ejemplo no tienen imagen
  $('#detalle-hora').textContent = hora(foto.hora);
  $('#detalle-paseador').textContent = `Paseado por ${foto.paseador}`;
  dibujarPuntos('mapa-dueno', [foto]);

  // Un puntito por foto: el pintado es el que estás viendo. Tocalo para cambiar de foto.
  const puntos = estado.fotosDelDia.map((_, i) => {
    const punto = document.createElement('button');
    punto.type = 'button';
    punto.className = 'w-6 h-6 grid place-items-center';
    punto.setAttribute('aria-label', `Ver foto ${i + 1}`);
    punto.innerHTML = `<span class="block rounded-full ${i === estado.fotoVista ? 'w-2.5 h-2.5 bg-lado' : 'w-2 h-2 bg-borde'}"></span>`;
    punto.addEventListener('click', () => { estado.fotoVista = i; verFotoGrande(); });
    return punto;
  });
  const texto = document.createElement('span');
  texto.className = 't-nota text-suave';
  texto.textContent = `${estado.fotoVista + 1} de ${plural(estado.fotosDelDia.length, 'foto', 'fotos')}`;
  $('#detalle-puntos').replaceChildren(...puntos, texto);
}
