# PerritoYa

Registro privado de paseos: el paseador saca la foto del perro **en el momento** (solo cámara, nada de galería), el servidor le pone la **hora** y el **lugar**, y el dueño la ve en el **calendario de su perro**, puesta en el mapa donde se sacó.

**Probalo:** https://perritoya.vercel.app

Hecho con HTML + Tailwind, JavaScript + Leaflet (mapas), y Node + Express guardando en un archivo JSON.

## Cómo entra cada uno (no hay registro público)

1. **El desarrollador** da de alta al paseador cuando paga: le manda el link de la app y su **código personal** (en el ejemplo, Juan · `1234`).
2. **El paseador** entra con su nombre y ese código. En *Invitar dueños* ve otro código, el **código para dueños** (`5678`), y se lo manda a sus clientes por WhatsApp.
3. **El dueño** entra con su nombre y el código para dueños. La primera vez se crea solo. Ve *Mis perros* (cuántos tiene), puede **agregar un perro**, y en cada perro tiene **el calendario de la semana**: toca un día y ve cada foto en el lugar del mapa donde se sacó.

Son dos códigos distintos a propósito: si fueran el mismo, cualquier dueño podría entrar como paseador.

## Usuarios de prueba

| Quién | Nombre | Código |
|---|---|---|
| Paseador | Juan | 1234 |
| Dueña de Toby | Ana | 5678 |
| Dueño de Luna | Pedro | 5678 |
| Dueña de Rocky | Sofi | 5678 |
| Dueño nuevo | cualquier nombre | 5678 |

## Cómo correrlo en la compu

```
npm install
npm start
```

Abrir http://localhost:3000

## Cómo está armado

```
public/index.html   el "front": las 12 pantallas (una <section> por pantalla) y los estilos
public/app.js       el "front": qué pasa al tocar cada cosa; le habla al back con fetch()
server.js           el "back": revisa los códigos, guarda perros y fotos, pone la hora
datos.json          los datos (se crea solo la primera vez, con datos de ejemplo)
```

El front y el back están en el mismo servidor, así que el front llama a rutas como `/api/login` sin poner ninguna dirección.

| Ruta | Para qué |
|---|---|
| `POST /api/login` | Entrar con nombre + código. Devuelve quién sos. |
| `GET /api/perros?paseador=Juan` | Los perros que pasea Juan (con sus fotos, sin las imágenes). |
| `GET /api/perros?paseador=Juan&dueno=Ana` | Solo los perros de Ana. |
| `POST /api/perros` | El dueño agrega un perro. |
| `POST /api/fotos` | El paseador manda una foto. **La hora la pone el servidor.** |
| `GET /api/fotos/:id` | La imagen de una foto (la pide el `<img>`). |

## Dónde está publicado

Cada vez que se sube un cambio a la rama `main` de GitHub, **Vercel** publica la app sola en https://perritoya.vercel.app.

Ojo: en Vercel el servidor solo puede escribir en una carpeta temporal, así que **los datos son de prueba** y vuelven a los de ejemplo cuando el servidor se duerme. Para guardarlos para siempre hace falta una base de datos (es el próximo paso).
