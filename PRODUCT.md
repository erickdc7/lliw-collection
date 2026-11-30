# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Mujeres de 25 a 45 años del distrito de Trujillo (Perú), nivel socioeconómico B y C, con estudios técnicos o universitarios y económicamente activas: profesionales de oficina, ejecutivas y emprendedoras con negocio propio. Usan el celular para casi todo, compran en línea 3 o 4 veces al año, se guían por recomendaciones de amigas y por testimonios reales, y prefieren WhatsApp para consultar y agendar.

Su trabajo con la web: descubrir qué colores y cortes les favorecen, ver cómo les quedaría una prenda sastre antes de ir al taller y pedir una cotización. Buscan verse profesionales y sentirse cómodas; tienen poco tiempo.

Buyer persona de referencia (del estudio de mercado): «Valeria», 34 años, profesional, ingreso cercano a S/ 4 500, vida activa y digital; «Erika», 30 años, administradora, segura y organizada, detallista al vestir.

## Product Purpose

Lliw Collection es una sastrería femenina de Trujillo que confecciona prendas a medida. La web es la puerta de entrada al servicio «Asesoría Lliw»: (1) Descubre tu color, un test gratuito de colorimetría con IA; (2) Diseña tu prenda, cortes según la silueta y prueba virtual referencial; (3) Confección y prueba en el taller. El éxito es que la clienta termine el test o arme un look y escriba por WhatsApp para cotizar o agendar una cita.

## Positioning

«Para mujeres trujillanas de 25 a 45 años que buscan verse profesionales y sentirse cómodas, Lliw Collection es la sastrería femenina que combina un test de colorimetría con inteligencia artificial y la asesoría de una especialista para confeccionar prendas a medida que realmente les favorecen, porque la tecnología propone y una experta valida cada detalle.» Eslogan: «Tu color, tu medida, tu estilo».

Diferencia frente a la competencia local (Buhemio, Mialva Perú, Camila Collections) y a Shein/Temu: ningún competidor ofrece colorimetría ni prueba virtual; las clientas están poco satisfechas con la asesoría (12 %) y la recomendación de colores (7,3 %) de sus proveedores actuales.

## Operating Context

- Canales: Instagram y Facebook generan el descubrimiento; WhatsApp Business atiende consultas, citas y cotizaciones (canal central, 78,5 % lo prefiere); el taller completa la experiencia.
- Taller: stand 26 B, segundo piso, Centro Comercial El Virrey, Trujillo. Medidas, elección de tela, prueba física y ajustes siempre son presenciales; la primera asesoría puede ser por videollamada.
- Pago: adelanto y saldo; billeteras digitales (Yape, Plin), tarjeta y transferencia.
- Uso real: la clienta abre el enlace del test desde WhatsApp o redes, casi siempre en el celular.

## Capabilities and Constraints

- Páginas: Inicio, Test de colorimetría (`/test`), Estilo y cortes (`/estilo`), Probador virtual (`/probador`). `/taller` es interna (carga de prendas del personal).
- Test: la foto se analiza en el dispositivo (MediaPipe); tres preguntas (piel, cabello, ojos) y cuatro comparaciones de telas; resultado: estación, paleta y metal.
- Estilo y cortes: cinco siluetas con maniquí 3D; consejos de blazer, pantalón y largos.
- Probador: prendas del taller (blazers, pantalones, conjuntos) sobre la foto de la clienta con IA (FastAPI → Hugging Face) o en un maniquí 3D; diseños a medida solo en 3D; cotización por WhatsApp.
- Código de bienvenida: 10 % en la primera prenda.
- Todo debe ser gratuito de operar. Stack: Next.js 16, React 19, Tailwind 4, react-three-fiber.
- No prometer simulaciones exactas: la prueba virtual es referencial; la IA apoya, no sustituye a la asesora.
- Precios referenciales del estudio (no publicados aún en la web): línea esencial S/ 200–300, premium S/ 301–450. No mostrarlos como precios oficiales sin confirmación.

## Brand Commitments

- Nombre: Lliw Collection. Logo existente en `frontend/public/brand/logo.png` (vino).
- Eslogan propuesto por el estudio: «Tu color, tu medida, tu estilo». Lema anterior del negocio: «Elegancia y estilo en cada detalle».
- Voz: cercana, local, profesional; español peruano, trato de «tú».
- Más de 15 años de experiencia en sastrería (dato del negocio).

## Evidence on Hand

- Fotos de producto de las prendas del taller (`frontend/public/garments/`), con fondo limpio.
- Maniquíes 3D de las cinco siluetas (`frontend/public/models/siluetas/`, `frontend/public/siluetas/`).
- Estudio de mercado de la Universidad Nacional de Trujillo (2026): cifras de aceptación (82,4 % aceptación, 83,2 % usaría el test gratuito, 74,3 % encargaría una prenda a medida con IA).
- No hay fotos reales de clientas, del taller ni testimonios todavía: la web no debe inventarlos. Testimonios solo reales y con autorización.
- No hay horario de atención, redes sociales ni número de WhatsApp confirmados en el código (el número vive en `NEXT_PUBLIC_WHATSAPP_NUMBER`).

## Product Principles

1. La IA propone y una experta valida: toda herramienta digital termina en la asesora y el taller.
2. El test gratuito es la puerta de entrada; cada página lleva a WhatsApp o al taller.
3. Privacidad visible: consentimiento antes de cualquier foto, uso solo para el test o la prueba, borrado a los 30 días como máximo (Ley N.° 29733).
4. Celular primero y poco tiempo: cada paso se entiende sin leer mucho.
5. Ni una promesa que el taller no pueda cumplir: sin precios, testimonios ni plazos inventados.

## Accessibility & Inclusion

Contraste AA como mínimo en todo el texto; objetivos táctiles de 44 px; respeto de `prefers-reduced-motion`. El test de color debe tratar con el mismo cuidado todos los tonos de piel (el estudio señala la discriminación por color de piel como riesgo del entorno).
