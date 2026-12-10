// server.js — el servidor de PerritoYa.
// Hace 2 cosas: le manda al navegador los archivos de /public (index.html y app.js)
// y responde 3 rutas de la API. Todo se guarda en datos.json, sin base de datos.

const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');

const app = express();
const PUERTO = process.env.PORT || 3000;
// en Vercel solo se puede escribir en la carpeta temporal (/tmp)
const ARCHIVO = process.env.VERCEL
  ? path.join(os.tmpdir(), 'datos.json')
  : path.join(__dirname, 'datos.json');

app.use(express.json({ limit: '5mb' }));                 // entiende JSON (las fotos vienen en base64)
app.use(express.static(path.join(__dirname, 'public'))); // sirve index.html y app.js

// ============ GUARDAR Y LEER EL ARCHIVO JSON ============
function leerDatos() {
  if (!fs.existsSync(ARCHIVO)) guardarDatos(datosDeEjemplo()); // la primera vez lo crea
  return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'));
}

function guardarDatos(datos) {
  fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 2));
}

// Una fecha de "hace X días" a cierta hora, para que la semana de ejemplo siempre tenga datos
function haceDias(dias, horas, minutos) {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() - dias);
  fecha.setHours(horas, minutos, 0, 0);
  return fecha.toISOString();
}

// ============ USUARIOS DE EJEMPLO (para poder mostrarlo) ============
function datosDeEjemplo() {
  return {
    usuarios: [
      { nombre: 'Juan', codigo: '1234', lado: 'paseador' },
      { nombre: 'Ana', codigo: '5678', lado: 'dueno' },
      { nombre: 'Pedro', codigo: '1111', lado: 'dueno' },
      { nombre: 'Sofi', codigo: '2222', lado: 'dueno' },
    ],
    perros: [
      { nombre: 'Toby', raza: 'Labrador', dueno: 'Ana', paseador: 'Juan' },
      { nombre: 'Luna', raza: 'Caniche', dueno: 'Pedro', paseador: 'Juan' },
      { nombre: 'Rocky', raza: 'Mestizo', dueno: 'Sofi', paseador: 'Juan' },
    ],
    // Fotos de días anteriores (sin imagen: en la app dicen "Foto de ejemplo")
    fotos: [
      { id: 1, perro: 'Toby', paseador: 'Juan', hora: haceDias(6, 14, 20), lat: -34.5795, lng: -58.4235, imagen: null },
      { id: 2, perro: 'Toby', paseador: 'Juan', hora: haceDias(4, 9, 40), lat: -34.5820, lng: -58.4180, imagen: null },
      { id: 3, perro: 'Toby', paseador: 'Juan', hora: haceDias(4, 10, 5), lat: -34.5770, lng: -58.4150, imagen: null },
      { id: 4, perro: 'Toby', paseador: 'Juan', hora: haceDias(3, 16, 15), lat: -34.5850, lng: -58.4250, imagen: null },
    ],
  };
}

// ============ RUTA 1: ENTRAR ============
// Recibe { nombre, codigo, lado }. Si coincide con un usuario, devuelve sus perros.
app.post('/api/login', (req, res) => {
  const { nombre = '', codigo = '', lado } = req.body;
  const datos = leerDatos();
  const usuario = datos.usuarios.find((u) =>
    u.nombre.toLowerCase() === nombre.trim().toLowerCase() && u.codigo === codigo && u.lado === lado);

  if (!usuario) return res.status(401).json({ error: 'Nombre o código incorrecto.' });

  // El paseador recibe los perros que pasea; el dueño, los suyos
  const perros = datos.perros.filter((p) => p[lado] === usuario.nombre);
  res.json({ nombre: usuario.nombre, lado: usuario.lado, perros });
});

// ============ RUTA 2: GUARDAR UNA FOTO ============
// Recibe { perro, paseador, lat, lng, imagen }. LA HORA LA PONE ESTE SERVIDOR.
app.post('/api/fotos', (req, res) => {
  const { perro, paseador, lat, lng, imagen } = req.body;
  if (!perro || !paseador || typeof imagen !== 'string' || !imagen.startsWith('data:image/jpeg;base64,')) {
    return res.status(400).json({ error: 'Falta la foto o el perro.' });
  }
  const datos = leerDatos();
  const foto = {
    id: Date.now(),
    perro,
    paseador,
    hora: new Date().toISOString(), // ← la hora del servidor: el celular no la puede cambiar
    lat: typeof lat === 'number' ? lat : null,
    lng: typeof lng === 'number' ? lng : null,
    imagen,
  };
  datos.fotos.push(foto);
  guardarDatos(datos);
  res.status(201).json(foto);
});

// ============ RUTA 3: PEDIR FOTOS ============
// /api/fotos?perro=Toby  o  /api/fotos?paseador=Juan
app.get('/api/fotos', (req, res) => {
  const { perro, paseador } = req.query;
  const fotos = leerDatos().fotos.filter((f) =>
    (!perro || f.perro === perro) && (!paseador || f.paseador === paseador));
  res.json(fotos);
});

app.listen(PUERTO, () => console.log(`PerritoYa andando en http://localhost:${PUERTO}`));
