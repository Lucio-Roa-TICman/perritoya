// server.js — el servidor (el "back") de PerritoYa.
// Hace 2 cosas: le manda al navegador los archivos de /public (index.html y app.js)
// y responde las rutas de la API (/api/...). Todo se guarda en datos.json, sin base de datos.

// El servidor trabaja con la hora de Argentina, esté donde esté (Vercel corre en otro país)
process.env.TZ = 'America/Argentina/Buenos_Aires';

const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');

const app = express();
const PUERTO = process.env.PORT || 3000;

// Dónde se guardan los datos:
// - en la compu, en datos.json, al lado de este archivo;
// - en Vercel solo se puede escribir en la carpeta temporal (/tmp), así que van ahí.
//   Por eso en Vercel los datos son de prueba: se borran cuando el servidor se duerme.
const ARCHIVO = process.env.VERCEL
  ? path.join(os.tmpdir(), 'datos.json')
  : path.join(__dirname, 'datos.json');

app.use(express.json({ limit: '4mb' })); // el front manda JSON (la foto va adentro, como texto)
app.use(express.static(path.join(__dirname, 'public'))); // las pantallas: index.html y app.js

// ============ 1. LOS DATOS ============
function leerDatos() {
  if (!fs.existsSync(ARCHIVO)) guardarDatos(datosDeEjemplo()); // la primera vez, crea los de ejemplo
  return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'));
}

function guardarDatos(datos) {
  fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 2));
}

// Una hora de ejemplo: "hace 3 días a las 16:15"
function haceDias(dias, horas, minutos) {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() - dias);
  fecha.setHours(horas, minutos, 0, 0);
  return fecha.toISOString();
}

// Una hora de ejemplo de hoy: "hace 90 minutos"
function haceMinutos(minutos) {
  return new Date(Date.now() - minutos * 60 * 1000).toISOString();
}

function datosDeEjemplo() {
  return {
    // Los paseadores los da de alta el desarrollador cuando pagan. No hay registro público.
    // "codigo" es el personal, para entrar. "codigoDuenos" es el que reparte a sus clientes.
    paseadores: [
      { nombre: 'Juan', codigo: '1234', codigoDuenos: '5678' },
    ],
    // Los dueños se crean solos la primera vez que entran con el código de su paseador.
    duenos: [
      { nombre: 'Ana', paseador: 'Juan' },
      { nombre: 'Pedro', paseador: 'Juan' },
      { nombre: 'Sofi', paseador: 'Juan' },
    ],
    // Cada perro es de un dueño y lo pasea un paseador.
    // El "id" es un número único: así dos perros con el mismo nombre no se mezclan.
    perros: [
      { id: 1, nombre: 'Toby', raza: 'Labrador', dueno: 'Ana', paseador: 'Juan' },
      { id: 2, nombre: 'Luna', raza: 'Caniche', dueno: 'Pedro', paseador: 'Juan' },
      { id: 3, nombre: 'Rocky', raza: 'Mestizo', dueno: 'Sofi', paseador: 'Juan' },
    ],
    // Cada foto guarda de qué perro es (perroId), quién la sacó, la hora (del servidor) y dónde.
    // Las de ejemplo no tienen imagen (imagen: null): en la app se ve una huellita.
    fotos: [
      { id: 1, perroId: 1, paseador: 'Juan', hora: haceDias(6, 14, 20), lat: -34.5795, lng: -58.4235, imagen: null },
      { id: 2, perroId: 1, paseador: 'Juan', hora: haceDias(4, 9, 40), lat: -34.5820, lng: -58.4180, imagen: null },
      { id: 3, perroId: 1, paseador: 'Juan', hora: haceDias(4, 10, 5), lat: -34.5770, lng: -58.4150, imagen: null },
      { id: 4, perroId: 1, paseador: 'Juan', hora: haceDias(3, 16, 15), lat: -34.5850, lng: -58.4250, imagen: null },
      { id: 5, perroId: 1, paseador: 'Juan', hora: haceMinutos(95), lat: -34.5814, lng: -58.4232, imagen: null },
      { id: 6, perroId: 1, paseador: 'Juan', hora: haceMinutos(80), lat: -34.5799, lng: -58.4207, imagen: null },
      { id: 7, perroId: 1, paseador: 'Juan', hora: haceMinutos(62), lat: -34.5784, lng: -58.4221, imagen: null },
    ],
  };
}

// "ana" y "Ana " son el mismo nombre
const mismoNombre = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// La foto sin la imagen, que pesa mucho. Las listas solo dicen cuándo y dónde;
// la imagen se pide aparte, con GET /api/fotos/:id
const sinImagen = (foto) => ({
  id: foto.id,
  hora: foto.hora,
  lat: foto.lat,
  lng: foto.lng,
  paseador: foto.paseador,
  conImagen: foto.imagen !== null,
});

// ============ 2. ENTRAR ============
// POST /api/login  { nombre, codigo, lado }
// El paseador entra con SU código. El dueño entra con el código para dueños de su paseador.
app.post('/api/login', (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  const codigo = String(req.body.codigo || '');
  const lado = req.body.lado;
  if (!nombre || !/^\d{4}$/.test(codigo)) {
    return res.status(400).json({ error: 'Poné tu nombre y los 4 números del código.' });
  }
  const datos = leerDatos();

  if (lado === 'paseador') {
    const paseador = datos.paseadores.find((p) => mismoNombre(p.nombre, nombre) && p.codigo === codigo);
    if (!paseador) return res.status(401).json({ error: 'Nombre o código incorrecto.' });
    return res.json({ lado, nombre: paseador.nombre, codigoDuenos: paseador.codigoDuenos });
  }

  if (lado === 'dueno') {
    // El código para dueños dice de qué paseador sos cliente
    const paseador = datos.paseadores.find((p) => p.codigoDuenos === codigo);
    if (!paseador) {
      return res.status(401).json({ error: 'Código incorrecto. Pedíselo de nuevo a tu paseador.' });
    }
    // ¿Ya entró antes? Si es la primera vez, el dueño se crea solo.
    let dueno = datos.duenos.find((d) => mismoNombre(d.nombre, nombre) && d.paseador === paseador.nombre);
    if (!dueno) {
      dueno = { nombre: nombre.slice(0, 30), paseador: paseador.nombre };
      datos.duenos.push(dueno);
      guardarDatos(datos);
    }
    return res.json({ lado, nombre: dueno.nombre, paseador: paseador.nombre });
  }

  res.status(400).json({ error: 'Elegí si sos paseador o dueño.' });
});

// ============ 3. PERROS ============
// GET /api/perros?paseador=Juan            → todos los perros que pasea Juan
// GET /api/perros?paseador=Juan&dueno=Ana  → solo los perros de Ana
// Cada perro viene con sus fotos (sin las imágenes).
app.get('/api/perros', (req, res) => {
  const { paseador, dueno } = req.query;
  const datos = leerDatos();
  const perros = datos.perros
    .filter((p) => p.paseador === paseador && (!dueno || p.dueno === dueno))
    .map((p) => ({ ...p, fotos: datos.fotos.filter((f) => f.perroId === p.id).map(sinImagen) }));
  res.json(perros);
});

// POST /api/perros  { nombre, raza, dueno, paseador } → el dueño agrega un perro
app.post('/api/perros', (req, res) => {
  const nombre = String(req.body.nombre || '').trim().slice(0, 30);
  const raza = String(req.body.raza || '').trim().slice(0, 30); // la raza es opcional
  const { dueno, paseador } = req.body;
  if (!nombre) return res.status(400).json({ error: 'Poné el nombre del perro.' });

  const datos = leerDatos();
  // Solo un dueño que ya entró con el código puede agregar perros
  if (!datos.duenos.some((d) => d.nombre === dueno && d.paseador === paseador)) {
    return res.status(403).json({ error: 'Volvé a entrar con el código de tu paseador.' });
  }
  const repetido = datos.perros.find((p) => p.dueno === dueno && p.paseador === paseador && mismoNombre(p.nombre, nombre));
  if (repetido) return res.status(400).json({ error: `Ya tenés un perro que se llama ${repetido.nombre}.` });

  const perro = { id: Date.now(), nombre, raza, dueno, paseador };
  datos.perros.push(perro);
  guardarDatos(datos);
  res.status(201).json({ ...perro, fotos: [] }); // 201 = "creado"
});

// ============ 4. FOTOS ============
// POST /api/fotos  { perroId, paseador, lat, lng, imagen } → guarda la foto del paseo
app.post('/api/fotos', (req, res) => {
  const { perroId, paseador, lat, lng, imagen } = req.body;
  if (typeof imagen !== 'string' || !imagen.startsWith('data:image/jpeg;base64,')) {
    return res.status(400).json({ error: 'Falta la foto.' });
  }
  const datos = leerDatos();
  const perro = datos.perros.find((p) => p.id === perroId && p.paseador === paseador);
  if (!perro) return res.status(400).json({ error: 'Ese perro no está en tu lista.' });

  const foto = {
    id: Date.now(),
    perroId,
    paseador,
    hora: new Date().toISOString(), // ← LA HORA LA PONE EL SERVIDOR, no el celular
    lat: typeof lat === 'number' ? lat : null, // sin permiso de ubicación, queda sin lugar
    lng: typeof lng === 'number' ? lng : null,
    imagen,
  };
  datos.fotos.push(foto);
  guardarDatos(datos);
  res.status(201).json(sinImagen(foto));
});

// GET /api/fotos/123 → la imagen de la foto 123 (el <img> del front la pide sola)
app.get('/api/fotos/:id', (req, res) => {
  const foto = leerDatos().fotos.find((f) => f.id === Number(req.params.id));
  if (!foto || !foto.imagen) return res.sendStatus(404);
  const base64 = foto.imagen.split(',')[1]; // le saca el "data:image/jpeg;base64,"
  res.set('Cache-Control', 'private, max-age=86400'); // una foto nunca cambia
  res.type('jpeg').send(Buffer.from(base64, 'base64'));
});

// ============ 5. SI ALGO FALLA ============
// Cualquier error de arriba termina acá: contestamos JSON con un mensaje, no una página de error.
app.use((error, req, res, next) => {
  console.error(error);
  const estado = error.status || 500;
  let mensaje = 'Algo falló en el servidor. Probá de nuevo.';
  if (estado === 413) mensaje = 'La foto pesa demasiado.';      // 413 = "demasiado grande"
  if (estado === 400) mensaje = 'Los datos llegaron mal. Probá de nuevo.';
  res.status(estado).json({ error: mensaje });
});

app.listen(PUERTO, () => console.log(`PerritoYa andando en http://localhost:${PUERTO}`));
