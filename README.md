# Altas y bajas de plazas por proyecto · Grupo Rolsa · CANAM

Sitio estático del tablero **Altas y bajas de plazas por proyecto**, publicado con GitHub Pages a partir del archivo `ALTAS Y BAJAS.xlsx`.

- **Sitio publicado:** https://jennygonzalezrolsa.github.io/ALTAS-Y-BAJAS/
- **Repositorio:** https://github.com/jennygonzalezRolsa/ALTAS-Y-BAJAS (público)
- **Elaborado por:** Jenny González — Grupo Rolsa · CANAM Centroamérica.

> El repositorio y el sitio son públicos: cualquier persona con el enlace puede ver los proyectos, las cifras y los comentarios del reporte.

## Qué incluye el tablero

- **Resumen de plazas** con cinco indicadores: plazas iniciales (371), total altas (+39), total bajas (16), diferencia neta (+23) y plazas a la fecha (394).
- **Filtros** por tipo de diferencia (todos, incremento, disminución) y por comentario (todos, con comentario, sin comentario). Los chips muestran el conteo y se recalculan entre sí; el resumen, las gráficas, las tarjetas y la tabla respetan el filtro activo.
- **Diferencia neta por proyecto**: barras horizontales divergentes (verde para incremento, terracota para disminución), con orden por mayor crecimiento, mayor disminución o alfabético, y detalle del proyecto al pasar el cursor o enfocar una barra.
- **Del total inicial al actual**: gráfica de puente que muestra cómo pasan las plazas de 371 a 394 sumando +39 altas y restando −16 bajas; incluye la proporción de proyectos con incremento y con disminución, conteos por situación y el top 5 de proyectos por plazas a la fecha.
- **Tarjetas por proyecto**: plazas a la fecha, variación frente a las iniciales, iniciales, altas, bajas, diferencia neta y comentario (si existe), ordenadas por diferencia neta.
- **Tabla de proyectos** con las ocho columnas del Excel, ordenable al pulsar los encabezados, buscador por proyecto, tipo o comentario (sin distinguir mayúsculas ni tildes), fila de totales y descarga en CSV de las filas visibles.
- **Notas y calidad de los datos**: verificación automática de los cuadres (altas − bajas = diferencia neta; iniciales + neta = plazas a la fecha; coherencia del tipo), criterios del tablero, fuente, rango, huella SHA-256 y fecha de generación.
- **Descarga del Excel original**, impresión / PDF y estado compartible en la URL (`?tipo=incremento&comentario=con&q=walmart&orden=aLaFecha&dir=asc&grafica=neta-asc`).

Todo el sitio es HTML, CSS y JavaScript sin dependencias externas ni CDN: funciona en GitHub Pages y también abriendo `index.html` localmente.

## Apariencia

La interfaz se inspira en la estética **Cleancore** ([Aesthetics Wiki](https://aesthetics.fandom.com/wiki/Cleancore)): superficies blancas y luminosas, azul pálido, aqua y menta, burbujas, agua, líneas finas y mucho aire. El objetivo es que el tablero se sienta limpio, fresco y ordenado sin perder legibilidad ni la jerarquía de los datos. La paleta y los motivos decorativos están definidos en `assets/css/styles.css`; las burbujas y la ola del encabezado viven en `index.html`.

## Estructura

```
ALTAS-Y-BAJAS/
├─ index.html                         Página única del tablero
├─ assets/
│  ├─ css/styles.css                  Estilos (incluye responsive e impresión)
│  ├─ js/app.js                       Lógica del tablero y gráficas
│  └─ favicon.svg
├─ data/
│  ├─ datos.js                        Datos embebidos para el navegador (generado)
│  └─ datos.json                      Mismos datos en JSON (generado)
├─ descargas/
│  └─ altas-y-bajas.xlsx              Copia del Excel fuente
├─ tools/
│  ├─ extract-data.ps1                Extrae el Excel y regenera data/ y descargas/
│  └─ publicar.ps1                    Regenera, hace commit y empuja a GitHub
├─ logs/                              Registro de publicaciones (ignorado por git)
├─ .nojekyll                          Evita el procesamiento de Jekyll en Pages
└─ README.md
```

## Actualización de datos

El Excel fuente vive en `C:\Users\Usuario\Documents\ALTAS Y BAJAS.xlsx`. Cuando cambie, ejecuta:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\Usuario\Documents\ALTAS-Y-BAJAS\tools\publicar.ps1"
```

`publicar.ps1`:

1. Ejecuta `tools\extract-data.ps1` sobre el Excel (tolera que el archivo esté abierto en Excel).
2. Regenera `data/datos.json`, `data/datos.js` y la copia de `descargas/`.
3. Si hay cambios, crea un commit y hace `git push` por SSH a `origin/main`.
4. GitHub Pages se reconstruye solo tras el push (suele tardar 1–2 minutos).

Opciones útiles:

```powershell
# Usar otro Excel fuente
powershell -NoProfile -ExecutionPolicy Bypass -File tools\publicar.ps1 -XlsxPath "C:\ruta\otro.xlsx"

# Regenerar datos sin empujar a GitHub
powershell -NoProfile -ExecutionPolicy Bypass -File tools\publicar.ps1 -SinPush

# Solo extraer (sin git)
powershell -NoProfile -ExecutionPolicy Bypass -File tools\extract-data.ps1
```

### Qué hace `extract-data.ps1`

- Lee el `.xlsx` como paquete ZIP + XML (no necesita Excel instalado).
- Busca la fila de encabezados (columna `PROYECTO`) y mapea las columnas por nombre: proyecto, plazas iniciales, total altas, total bajas, diferencia neta, plazas a la fecha, tipo de diferencia y comentarios.
- Conserva nombres, tipos y comentarios tal como están en la fuente.
- Recalcula totales y validaciones: cada fila debe cumplir `altas − bajas = neta`, `iniciales + neta = a la fecha` y que el tipo coincida con el signo de la diferencia neta. Si algo no cuadra, queda listado en `incidencias` y se muestra en la sección **Notas** del tablero.
- Toma la fecha de última modificación del archivo desde las propiedades del libro (`docProps/core.xml`) y la huella SHA-256 del archivo.

## Publicación en GitHub Pages

- Repositorio público `jennygonzalezRolsa/ALTAS-Y-BAJAS`.
- GitHub Pages publicado desde la rama `main`, carpeta raíz (`/`).
- El remoto `origin` usa SSH (`git@github.com:jennygonzalezRolsa/ALTAS-Y-BAJAS.git`) con la llave `~/.ssh/id_ed25519` ya registrada en la cuenta.
- La cuenta `jennygonzalezRolsa` está autenticada en GitHub CLI (`gh`); el entorno de este equipo ya tenía la sesión y la llave SSH configuradas.

## Decisiones sobre los datos

- **Diferencia neta** = Total altas − Total bajas.
- **Plazas a la fecha** = Plazas iniciales + Diferencia neta. En el total: 371 + 23 = 394.
- **Porcentaje neto** = Diferencia neta ÷ Plazas iniciales (total: +6,2 %). Se calcula sobre el conjunto visible cuando hay filtros.
- **Fidelidad a la fuente:** los nombres, tipos y comentarios se muestran tal como están en el Excel, sin corregir ni normalizar su escritura.
- **Fuente:** `ALTAS Y BAJAS.xlsx`, hoja `Hoja1`, rango `B4:I26` (22 proyectos, filas 5 a 26), última modificación del archivo: 26 feb 2025.
- **Incidencias detectadas:** ninguna. Las 22 filas cuadran en diferencia neta, plazas a la fecha y tipo de diferencia. Diez proyectos tienen comentario y doce no.

## Desarrollo local

No requiere compilación. Basta con abrir `index.html` en el navegador o servir la carpeta:

```powershell
# Desde la carpeta del repo, con cualquier servidor estático (ejemplo con Python)
python -m http.server 8000
# Luego abrir http://localhost:8000/
```

Los filtros, la búsqueda, el orden de la tabla y el orden de la gráfica se reflejan en la URL, por lo que se puede compartir un enlace con la vista seleccionada.
