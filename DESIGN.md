# Design

Lliw Collection: el muestrario de telas del taller. Cada página es una hoja del muestrario: papel marfil como fondo, telas reales con borde de tijera picadora, etiquetas blancas impresas y el vino de la marca como sello de la acción. El pie es la tapa del muestrario (carbón).

Fuente de verdad de los tokens: `frontend/src/app/globals.css` (`:root` y `@theme inline`).

## Color

Estrategia: neutros de papel marfil más un acento (vino) y campos de tela que cargan secciones enteras.

| Token | Valor | Uso |
|---|---|---|
| `--paper` | `#f3efe7` | Papel marfil: fondo de todas las páginas (antes una cartulina gris que se veía opaca) |
| `--paper-deep` | `#e4ddd0` | Fondo de estudio de las fotos de prenda |
| `--card` | `#fffdf8` | Etiqueta blanca: paneles, campos, avisos |
| `--blush` | `#ede7dd` | Hover y estados seleccionados suaves |
| `--line` / `--line-strong` | `#d9d1c4` / `#7d786f` | Filetes; bordes de campos y costuras punteadas |
| `--ink` / `--mute` | `#1c1a18` / `#55504a` | Texto principal y secundario |
| `--wine` / `--wine-deep` | `#7a0e25` / `#57091a` | Sello: acción principal, enlaces, estado activo |
| `--cover` | `#23211f` | Tapa: pie y menú del celular |
| `--fab-*` | azul `#1e2a4a`, plomo `#6d7076`, perla `#e6e1d8`, camel `#b48a5a`, negro `#16130f` | Telas del catálogo como campos |

Las telas de las paletas y del catálogo usan su color real (dato, no token). Contraste medido sobre el marfil: texto principal 15,1:1, secundario 7:1, vino 9,6:1, blanco sobre vino 10,2:1; todo cumple AA.

## Tipografía

- Títulos: **Marcellus** (400), letras de rótulo grabado. Un solo peso; tamaños con `clamp()`, máximo 5,4rem en la portada.
- Texto e interfaz: **Hanken Grotesk** (400, 500, 600). Cifras tabulares (`.tabular`) para medidas y referencias.
- Sin etiquetas en mayúsculas espaciadas ni «eyebrows» sobre los títulos.

## Materiales y componentes

- `.weave`: trama de sarga sobre cualquier tela.
- `.pinked`: canto inferior de tijera picadora (telas, muestras, paleta del resultado).
- `.ref-label`: etiqueta impresa pegada sobre una tela.
- Radios casi rectos (3 a 6 px): tela cortada. Círculos solo para puntos de lista.
- Botones (`btn` en `components/ui.tsx`): 48 px de alto, 3 px de radio; `wine` (acción principal), `line` (borde tinta), `ghost`, `light`, `onWine`. Todos con `.press` (escala 0,97 al tocar).
- `Panel`: hoja blanca con borde y sombra mínima. `PageIntro`: título grande con filete inferior.
- Navegación: enlaces a la izquierda, logo al centro y «Escríbenos» a la derecha. En el celular, botón «Menú» que abre la tapa carbón a pantalla completa.
- Pie: columnas (Explora, Visítanos, Contacto) y «Lliw Collection» en grande.

## Movimiento

- GSAP (`lib/motion.ts`) para los momentos que se cuentan con el scroll o una sola vez:
  - la animación del logo, solo la primera vez que se abre la portada en la visita;
  - la entrada de la portada y la aparición de cada sección al llegar (`ScrollReveal`);
  - la aguja que cose los pasos de la Asesoría (`Stitched`);
  - la frase que se enfoca con el scroll (`InkStatement`);
  - el abanico de la paleta, que se abre al aparecer;
  - en «Amigas Lliw», las fotos a distinto ritmo y el sello que gira (más rápido mientras se hace scroll).
- Todo lo demás es CSS: hover de 150 a 200 ms con `cubic-bezier(0.23, 1, 0.32, 1)`, la tela que se levanta 2 a 6 px, la foto que crece 1,03, el boleto de Amigas que se parte en dos y el aviso del 10 % que entra y sale.
- Con «reducir movimiento» nada se desplaza y todo queda visible; sin JavaScript, la portada se ve completa.
