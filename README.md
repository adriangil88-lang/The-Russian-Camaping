# La Campaña de Rusia (The Russian Campaign Deluxe 5ª ed.)

Versión digital jugable en el navegador: humano contra humano, o contra una IA con autoaprendizaje (fácil, media, difícil). Funciona en iPhone, iPad y ordenador, **y sin conexión**.

**Jugar:** https://adriangil88-lang.github.io/The-Russian-Camaping/

## Jugar sin conexión (todo descargado en tu dispositivo)

1. Abre el enlace anterior **una vez con internet**.
2. En la pantalla de inicio verás «⬇ Descargando para jugar sin conexión… %». Espera a que ponga **«✓ Todo descargado en este dispositivo»** (mapa, fichas, reglas en PDF, hojas de ayuda e IA).
3. Instálala como app:
   - **iPhone / iPad (Safari):** Compartir → *Añadir a pantalla de inicio*.
   - **Ordenador (Chrome / Edge):** icono de instalar en la barra de direcciones.
4. A partir de ahí se abre y se juega sin internet (modo avión incluido). Los modos de partida en línea entre dos personas sí necesitan conexión.

## Contenido
- Motor de reglas (`engine.js`), IA (`ai.js`, `worker.js`, `weights.json`), interfaz (`app.js`, `index.html`).
- Reglamento en PDF, hojas de ayuda del módulo VASSAL e instrucciones del módulo, con buscador (`docs/`).
- Imágenes originales del módulo VASSAL (`vassal/`).
- `sw.js`: service worker que guarda todo en caché para el modo sin conexión.

Proyecto de fans sin ánimo de lucro; The Russian Campaign es de Consim Press / GMT Games (edición en español de Devir).
