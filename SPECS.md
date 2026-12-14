# IntelliScan: especificaciones del proyecto

Documento para quien quiera mantener o ampliar IntelliScan. El [README](README.md) explica el proyecto a quien lo ve por primera vez; este archivo explica **cómo funciona por dentro, qué reglas no se deben romper y cómo agregarle cosas**.

Última actualización: 14 de diciembre de 2026.

---

## 1. Qué es y para quién

IntelliScan es una app web, pensada primero para el celular, que lee papeles cotidianos (recibos de servicios, tickets de compra, avisos escolares, cartas del banco o de gobierno, recetas médicas) y:

1. dice qué tipo de papel es,
2. saca el monto, la fecha límite y quién lo manda,
3. lo explica en español sencillo y lo lee en voz alta,
4. lo acomoda en **Pendientes**, **Gastos** e **Historial**,
5. **digitaliza** cualquier documento: convierte el texto leído en un **Word o PDF** que se puede corregir, descargar o compartir.

**Usuario principal:** personas que batallan para entender papeles, sobre todo adultos mayores en México. Esto define el tono: textos cortos, de tú, sin tecnicismos, letra grande y botones claros.

---

## 2. Reglas que no se deben romper

Estas decisiones son la base del proyecto. Si un cambio choca con alguna, hay que hablarlo antes de hacerlo.

| Regla | Por qué |
|---|---|
| **Costo de AWS lo más cerca posible de cero.** Todo debe funcionar en el plan gratuito de AWS. No se usa ni se propone el plan de pago. | Es un proyecto personal sin presupuesto. |
| **La foto nunca sale del dispositivo.** El OCR, la IA y la creación de archivos corren en el navegador. | Privacidad, y además evita pagar cómputo y almacenamiento. |
| **En la nube solo se guarda texto corto**, con CURP, RFC, correos y números largos ya ocultos. | Si la base de datos se filtra, no expone datos sensibles. |
| **La seguridad la aplica la base de datos** (seguridad por fila), no el navegador. | El navegador se puede manipular; la base de datos no. |
| **Sin secretos en el código.** El navegador solo recibe la llave publicable de Amplify. | El repositorio es público. |
| **La explicación debe ser exacta.** Si la IA cambia un dato, se descarta y se queda la explicación del motor de reglas. | Un monto o una fecha equivocados pueden costarle dinero a alguien. |
| **Primero celular.** Toda pantalla debe caber en 390 px de ancho sin moverse de lado. | La mayoría lo usará en el teléfono. |
| **Todo cambio pasa por `preview` antes de `production`.** | `production` es la demo pública. |

### Por qué no se usan los servicios de IA de AWS

En el plan gratuito de la cuenta del proyecto (región `us-east-2`) se comprobó lo siguiente el 14 de diciembre de 2026:

- **Amazon Bedrock:** la cuota de invocación es 0 para todos los modelos.
- **Amazon Textract y Amazon Comprehend:** los bloquea la política administrada de la cuenta.
- **Amazon Polly (voces neuronales):** no está disponible en `us-east-2`.

Por eso el OCR, la IA generativa y la voz corren en el dispositivo. Si en el futuro la cuenta tiene acceso a esos servicios, se pueden evaluar, pero sin romper la regla de costo ni la de la foto.

---

## 3. Funcionalidades

### 3.1 Cuenta

- Registro e inicio de sesión con **correo y contraseña** (mínimo 10 caracteres), con Amplify Gen 3 Auth. El registro pide un nombre opcional.
- Sin sesión solo se ve la pantalla de acceso.
- Los errores de acceso se traducen a español en `friendlyError()` ([src/lib/backend.ts](src/lib/backend.ts)).

### 3.2 Escanear

La pantalla de inicio (pestaña Escanear) ofrece **dos servicios**, que se eligen con dos tarjetas antes de tomar la foto:

- **Entender un papel** (por defecto): explicación, datos y guardado (sección 3.3).
- **Digitalizar a Word o PDF**: el texto leído, listo para corregir y convertir (sección 3.4).

Los dos comparten la lectura:

1. La persona toma una foto (`capture="environment"`), sube una imagen o usa uno de los 3 papeles de ejemplo ([public/ejemplos/](public/ejemplos/)).
2. Se valida que sea imagen y pese 15 MB o menos.
3. La imagen se lleva a 2000 px por el lado largo (se amplía si es chica) y se **binariza localmente** con el método de Sauvola (ventana de 1/25 del ancho, k = 0.2), que separa letra y fondo zona por zona y compensa sombras y papel grisáceo ([src/lib/ocr.ts](src/lib/ocr.ts)). Con una foto real de una página de libro, esto subió el acierto de cerca de 20% a cerca de 95% de las palabras; los papeles de ejemplo también mejoraron (los precios quedan en su renglón).
   - **Segunda lectura:** si la confianza de Tesseract sale menor a 85, se vuelve a leer con la foto suavizada 1.5 px antes de binarizar (une los puntos de los tickets térmicos de matriz) y se queda la lectura con más confianza. En un ticket real subió de ~68% a ~74% de palabras y el total salió bien; con texto limpio no se activa. También se relee cuando el texto dice "Total" pero no hay un monto legible en ese renglón ni en el siguiente; gana la lectura que sí tiene el total. El analizador no toma como total los números del renglón bajo "IVA% Valor Neto" y, si solo quedan montos dudosos, deja el monto vacío.
4. Tesseract.js (modelo `spa`, solo LSTM) lee el texto. El motor se descarga de jsDelivr la primera vez.
5. Si se leen menos de 15 caracteres, se pide otra foto.
6. El texto pasa por el motor de análisis (sección 6) y se abre la pantalla del servicio elegido.

### 3.3 Entender un papel (pantalla de resultado)

- **Explicación** en español sencillo, con la lista de "qué hacer" y el botón **Escuchar**: la voz del propio dispositivo, en `es-MX` si existe ([src/lib/speech.ts](src/lib/speech.ts)).
- **Explicar con IA en mi dispositivo** (opcional): solo aparece si el navegador tiene WebGPU (sección 8).
- **Revisa y corrige:** tipo, título, monto y fecha. Al cambiarlos, la explicación se vuelve a armar con `rebuildSummary()`, salvo que ya la haya escrito la IA.
- **Ver el texto que leí:** el texto con datos sensibles ocultos.
- **Convertir el texto a documento** (sección 7), cerrado hasta que la persona lo abre.
- **Guardar:** inserta el documento en la base de datos y lleva a Historial. **Escanear otro** descarta el resultado.

### 3.4 Digitalizar a Word o PDF

- Muestra la foto (en computadora), el título detectado y, ya abierto, el cuadro para **revisar y corregir el texto**, con formato Word o PDF y los botones **Descargar** y **Compartir** (sección 7).
- **¿Qué es este documento? Ver descripción** (opcional), con **Escuchar** y el botón de **IA en el dispositivo**:
  - Si es un papel que el motor reconoce (recibo, ticket, aviso, carta del banco, receta), muestra su explicación de siempre, y la IA la reescribe.
  - Si no (la página de un libro, una carta, una lista, apuntes), `describeDocument()` describe el texto: qué parece, cuántas palabras tiene, el número de página si lo trae, cómo empieza, y montos o fechas si aparecen. La IA hace un resumen de 2 o 3 oraciones de qué trata (`describeWithAI()`), con el texto ya oculto.
- No guarda nada en la base de datos. **Digitalizar otro** regresa al inicio con este servicio elegido.

### 3.5 Pendientes

- Muestra los documentos con `status = 'pendiente'`, ordenados por fecha límite (los que no tienen fecha van al final), y el total por pagar.
- Cada documento tiene una etiqueta con los días que faltan, y los botones **Ya lo hice**, **Escuchar** y **Borrar**.
- Abajo aparecen los últimos 10 documentos con estado `hecho`.

### 3.6 Gastos

- Resumen mensual, con botones para ir a meses anteriores.
- Cuenta un documento como gasto si tiene monto **y** además es ticket, es recibo de servicio o ya está marcado como `hecho`.
- El mes se toma de `doc_date`; si no tiene, de `created_at`.
- Muestra el total del mes y barras por categoría.

### 3.7 Historial

- Todos los documentos, con búsqueda sin acentos sobre título, emisor y explicación, y un filtro por tipo.

### 3.8 App instalable

- [public/manifest.webmanifest](public/manifest.webmanifest) permite agregarla a la pantalla de inicio del celular (modo `standalone`). No tiene service worker: no funciona sin internet.

---

## 4. Arquitectura

```text
Dispositivo (navegador)                         AWS Amplify Gen 3 (us-east-2)
──────────────────────────────                  ─────────────────────────────
Cámara o imagen                                 Amplify Hosting (HTTPS + firewall administrado)
  → OCR Tesseract (WebAssembly)                   sirve el sitio estático (dist/)
  → Motor de reglas en español                  Auth (correo y contraseña)
      (tipo, monto, fechas, oculta datos)       PostgreSQL administrado
  → IA opcional (WebLLM + Qwen 2.5, WebGPU)       tabla documents con seguridad por fila
  → Voz del navegador
  → Word o PDF (docx, jsPDF)
  ── solo el resumen confirmado ──────────────→ API de datos (PostgREST) con la sesión
```

Servicios de AWS: solo se configura **AWS Amplify Gen 3**, que crea y administra por debajo **Amazon CloudFront** (entrega del sitio), **Amazon Aurora PostgreSQL** (base de datos), **AWS WAF** (firewall administrado), **AWS IAM** (un rol por entorno) y **Amazon CloudWatch Logs** (registros de compilación, acceso y base de datos).

Orígenes externos que usa el navegador (todos permitidos en la Content-Security-Policy):

| Origen | Para qué |
|---|---|
| El backend de Amplify (la URL la pone Amplify al compilar) | Auth y datos |
| `cdn.jsdelivr.net` | Código y modelo de idioma de Tesseract |
| `huggingface.co`, `*.huggingface.co`, `*.hf.co` | Pesos del modelo Qwen 2.5 |
| `raw.githubusercontent.com` | Librería de ejecución de WebLLM |

Los archivos grandes (modelo de IA, cerca de 1 GB) se descargan desde Hugging Face y no desde Amplify Hosting, para no pagar transferencia.

### Tecnologías

React 19, TypeScript, Vite, Tailwind CSS 4, lucide-react, Tesseract.js 7, @mlc-ai/web-llm, docx, jsPDF y los clientes `@aws-amplifygen3/*`. Node.js 22.12 o más reciente.

---

## 5. Estructura del código

```text
src/
  App.tsx                 Sesión, carga de documentos (máx. 300), pestañas y navegación
  main.tsx                Punto de entrada
  index.css               Tailwind y utilidades propias (btn, btn-primary, btn-ghost, field, card…)
  components/
    AuthScreen.tsx        Registro e inicio de sesión
    ScanView.tsx          Inicio con los dos servicios, lectura, Entender (ResultEditor) y Digitalizar (DigitizeView)
    ExportPanel.tsx       Revisar el texto y convertirlo a Word o PDF (descargar o compartir)
    Explanation.tsx       Explicación con voz y la IA en el dispositivo (useAIExplain), compartida por los dos servicios
    DocViews.tsx          Pendientes, Gastos, Historial y la tarjeta de cada documento
    Backdrop.tsx          Encabezado animado y fondos
    ui.tsx                Logo, íconos y colores por tipo, barra de progreso, estados vacíos
  lib/
    analyze.ts            Motor de análisis en español
    ocr.ts                OCR en el dispositivo
    ai.ts                 IA generativa en el navegador y su validación
    speech.ts             Lectura en voz alta
    exportDoc.ts          Creación de Word y PDF, descarga y compartir
    backend.ts            Cliente de Amplify, tipo DocumentRow y mensajes de error
migrations/               Esquema de PostgreSQL (una migración por cambio)
scripts/
  check-analyzer.mjs      Prueba del OCR y del motor con los papeles de ejemplo
  check-security.mjs      Prueba de seguridad por fila con dos usuarios
public/                   Íconos, manifiesto y papeles de ejemplo (empresas ficticias)
amplify.jsonc             Configuración de Amplify: entornos, build y auth
vite.config.ts            Build y Content-Security-Policy
```

---

## 6. Motor de análisis ([src/lib/analyze.ts](src/lib/analyze.ts))

Corre completo en el dispositivo. El punto de entrada es `analyzeText(raw)`:

1. **Oculta datos sensibles** (`maskSensitive`): CURP → `[CURP oculta]`, RFC → `[RFC oculto]`, correos → `[correo oculto]`, y 10 o más dígitos seguidos → `[•••• 1234]`. Todo lo demás trabaja sobre el texto ya oculto.
2. **Clasifica** (`classify`): cada tipo tiene palabras clave con peso en `KEYWORDS`. Gana el tipo con más puntos; con menos de 3 puntos el papel queda como `otro`. El texto se compara en minúsculas y sin acentos.
3. **Monto** (`extractAmount`): busca cantidades con formato de dinero y les da puntos según el contexto del renglón. "total a pagar" o "pago para no generar intereses" suman mucho; "cambio", "efectivo", "IVA" o "descuento" restan. Si el mejor candidato es débil y el papel no es ticket ni recibo, no se toma monto.
4. **Fechas** (`extractDates`): reconoce `dd/mm/aaaa` y "18 de diciembre de 2026", incluso partida en dos renglones. Las fechas junto a palabras como "límite", "vence" o "a más tardar" son fechas clave; también separa la fecha de un evento (junta, festival) de la fecha límite. Los tickets nunca tienen fecha límite.
5. **Emisor** (`extractIssuer`): primero una lista de empresas e instituciones conocidas (`ISSUERS`); si no hay coincidencia, un renglón en mayúsculas de los primeros 4.
6. **Categoría de gasto** (`spendingCategory`): Servicios, Escuela o Salud según el tipo; para tickets, Súper y despensa, Transporte, Comida fuera, Ropa, Salud u Otros.
7. **Explicación** (`explain`): plantillas por tipo que arman el título, el párrafo y la lista de "qué hacer".
8. **Estado:** un ticket es `info`; cualquier otro papel con fecha límite o monto es `pendiente`; lo demás es `info`.

`Analysis.excerpt` es el texto oculto, limitado a 3000 caracteres: es lo único del texto que se guarda en la nube.

---

## 7. Convertir a documento ([src/lib/exportDoc.ts](src/lib/exportDoc.ts))

- Es el componente `ExportPanel` ([src/components/ExportPanel.tsx](src/components/ExportPanel.tsx)). En **Digitalizar** aparece abierto; en **Entender un papel**, el botón **Revisar el texto y descargar** abre un cuadro editable con el texto leído (limpio de espacios sobrantes). **El archivo lleva exactamente lo que diga ese cuadro**, y "Volver al texto original" deshace las correcciones.
- **Acomodo del texto** (`guessLayout`, `reflowParagraphs`): si el texto es corrido (renglones de 35 caracteres o más y casi sin montos, como un libro, una carta o un aviso), se acomoda en **párrafos**: une los renglones impresos, quita los guiones de corte de palabra, ignora las líneas en blanco que mete el OCR en páginas curvas, y respeta diálogos con raya, listas, títulos en mayúsculas, renglones que terminan en ":" y renglones cortos que cierran párrafo. Tickets y recibos se quedan **renglón por renglón**. La persona puede cambiarlo con el selector **Párrafos / Renglones de la foto**; si ya corrigió el texto, se le pide confirmar.
- **Pantalla completa:** el cuadro de texto se puede abrir en toda la pantalla (se dibuja con un portal en `document.body`, porque la animación de la tarjeta encierra a los elementos `fixed`). En Digitalizar el cuadro mide al menos 60% del alto de la pantalla.
- **Formato:** Word (`.docx`, Calibri 12) o PDF (tamaño carta, Helvetica 12, varias páginas si hace falta). El PDF conserva la raya de diálogo, las comillas y los demás signos de la codificación WinAnsi. El archivo lleva solo el texto, sin la explicación ni la IA.
- **Descargar** guarda el archivo. **Compartir** abre el menú del sistema (Web Share API) para mandarlo a Google Drive, WhatsApp o correo. El botón solo aparece si el navegador tiene ese menú.
- **Casos especiales de Compartir:**
  - Si el navegador no acepta ese tipo de archivo (Chrome en Android no comparte `.docx`), se descarga y se muestra un aviso.
  - El navegador solo abre el menú justo después de un toque. Si crear el archivo tardó, aparece **Archivo listo: toca para compartir**; si falla otra vez, se descarga.
  - Si la persona cancela el menú, no se muestra nada.
- **Decisión de privacidad:** el archivo lleva el texto **completo, sin ocultar datos**. Se crea en el dispositivo y no se sube a ningún lado; es una copia del papel de la persona. Lo que se guarda en la nube sigue oculto.
- Las librerías `docx` y `jspdf` se cargan solo al abrir la revisión, para que la app no cargue más lento.
- Por ahora solo funciona justo después de escanear. Desde Historial no se puede, porque la app no guarda la foto ni el texto completo.

---

## 8. IA en el dispositivo ([src/lib/ai.ts](src/lib/ai.ts))

- **Modelo:** `Qwen2.5-1.5B-Instruct-q4f16_1-MLC` con WebLLM. Necesita WebGPU. La primera vez descarga cerca de 1 GB, que el navegador guarda; en modo incógnito no hay espacio y se muestra un aviso.
- **Se probó el modelo de 0.5B para celular y se descartó porque inventaba datos.** El de 1.5B es el mínimo confiable, en todos los dispositivos.
- En **Entender un papel**, la IA **solo reescribe** la explicación del motor de reglas; recibe los datos y la explicación base (`explainWithAI`).
- En **Digitalizar**, con documentos que no son papeles conocidos, la IA **resume el texto** (los primeros 1800 caracteres, con datos sensibles ocultos) en 2 o 3 oraciones (`describeWithAI`). Pasa por la misma validación.
- **Validación** (`clean`): quita formato Markdown, corta en la última oración completa, exige al menos 30 caracteres y 95 palabras como máximo, rechaza respuestas que mencionen sus propias instrucciones y **rechaza cualquier número que no esté en los datos reales**.
- Primero intenta con temperatura 0 y, si no pasa la validación, una vez más con 0.5. Si tampoco pasa, se queda la explicación original y la app lo dice.
- Un documento explicado con IA se guarda con `ai_explained = true` y se muestra con ✨.

---

## 9. Datos ([migrations/](migrations/))

Una sola tabla, `public.documents`:

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | bigint identity | llave primaria |
| `owner_id` | text | por defecto `auth.uid()` |
| `kind` | text | `servicio`, `ticket`, `escuela`, `oficial`, `salud` u `otro` |
| `title` | text | 1 a 120 caracteres |
| `issuer` | text | hasta 120 |
| `summary` | text | 1 a 2000 |
| `actions` | text[] | hasta 10 elementos |
| `amount` | numeric(12,2) | 0 o más, menor a 10,000,000 |
| `due_date`, `doc_date` | date | opcionales |
| `category` | text | hasta 40 |
| `status` | text | `pendiente`, `hecho` o `info` |
| `excerpt` | text | hasta 3000, ya oculto |
| `ai_explained` | boolean | |
| `created_at` | timestamptz | `now()` |

- **Seguridad por fila:** las políticas `own_select`, `own_insert`, `own_update` y `own_delete` solo permiten operar sobre filas donde `owner_id = auth.uid()`, y solo a usuarios autenticados.
- **Tope:** el trigger `documents_limit_per_owner` impide pasar de 300 documentos por cuenta. La app también pide como máximo 300.
- **Índices:** `owner_id` y `(owner_id, due_date)`.
- Cada entorno (`preview` y `production`) tiene **su propia base de datos**.

### Cómo cambiar el esquema

1. **Nunca edites una migración que ya se aplicó.** Crea un archivo nuevo en `migrations/` con el formato `AAAAMMDDHHMMSS_descripcion.sql`.
2. Toda tabla nueva lleva `enable row level security` y sus políticas por `auth.uid()`, igual que `documents`.
3. Pruébala en local (`aws amplifygen3 local run`), luego despliega a `preview`, y solo después a `production`. Las migraciones se aplican solas al desplegar.
4. Actualiza el tipo `DocumentRow` ([src/lib/backend.ts](src/lib/backend.ts)) y el `select` de `loadDocs` en [src/App.tsx](src/App.tsx).

---

## 10. Seguridad

- **Content-Security-Policy** en [vite.config.ts](vite.config.ts): se inserta como `<meta>` al compilar, porque un sitio estático no tiene servidor que mande encabezados. **Si agregas un servicio externo, tienes que agregar su origen ahí**, o el navegador lo bloquea.
- **Firewall:** Amplify lo trae activo por defecto ("Secured by default").
- **Prueba de seguridad por fila:** [scripts/check-security.mjs](scripts/check-security.mjs) crea dos usuarios de prueba y comprueba que uno no pueda ver, cambiar ni falsificar documentos del otro, que sin sesión no se vea nada y que un tipo inválido se rechace. **Úsalo solo en local o preview, nunca en production**, porque crea usuarios.
- **Secretos:** `.env*`, `amplify.local.json` y `.amplify/` están en `.gitignore`. La llave publicable de Amplify sí puede ir al navegador: no da más acceso que la seguridad por fila.

---

## 11. Entornos y despliegue

| Entorno | URL | Para qué |
|---|---|---|
| `preview` | https://preview-kg63--intelliscan.amplify.app | Pruebas antes de publicar |
| `production` | https://intelliscan.amplify.app | Demo pública |

- **Región:** `us-east-2`. Todos los recursos regionales del proyecto van ahí.
- **Despliegue manual con la CLI.** No hay despliegue automático al hacer push.

```bash
npm install
aws amplifygen3 local run              # backend local (Docker) + app en http://localhost:5173
aws amplifygen3 deploy                 # despliega a preview
aws amplifygen3 deploy -e production   # despliega a producción
aws amplifygen3 env list               # entornos y sus URLs
```

Amplify instala con `npm ci`, compila con `npm run build` y publica `dist/` (ver [amplify.jsonc](amplify.jsonc)).

---

## 12. Pruebas antes de publicar

Automáticas:

```bash
npm run build                    # tipos de TypeScript + build
npm run lint                     # oxlint
node scripts/check-analyzer.mjs  # OCR y análisis con los 3 papeles de ejemplo
```

Manuales, en `preview`:

- [ ] Crear cuenta, iniciar y cerrar sesión.
- [ ] Escanear los 3 papeles de ejemplo: tipo, monto y fecha correctos.
- [ ] Escuchar, explicar con IA (en un navegador con WebGPU) y guardar.
- [ ] Digitalizar: elegir el servicio en inicio, corregir el texto, ver la descripción y descargar o compartir en Word y PDF.
- [ ] Entender un papel: revisar el texto y descargarlo también desde ahí.
- [ ] Pendientes (Ya lo hice), Gastos (mes correcto) e Historial (búsqueda y filtro).
- [ ] En el celular, o con la ventana a 390 px: nada se sale de la pantalla.
- [ ] Consola del navegador sin errores de Content-Security-Policy.

---

## 13. Limitaciones conocidas

- El OCR se equivoca con poca luz, papeles muy arrugados, letra manuscrita o fotos borrosas. Por eso existen la corrección de campos y la revisión del texto.
- La clasificación se basa en palabras clave: un papel poco común puede quedar como `otro`.
- La IA necesita WebGPU y cerca de 1 GB libre; en celulares sencillos no aparece.
- No funciona sin internet: no hay service worker.
- Solo se carga 1 papel por escaneo: no hay documentos de varias páginas.
- Desde Historial no se puede volver a exportar a Word o PDF.
- Las fechas límite no mandan recordatorios: la persona tiene que abrir Pendientes.

---

## 14. Cómo ampliar el proyecto

### Agregar un tipo de papel nuevo

1. `Kind` y `KIND_LABEL` en [src/lib/analyze.ts](src/lib/analyze.ts).
2. Sus palabras clave en `KEYWORDS` y su caso en `explain()`. Revisa `spendingCategory()` si genera gastos.
3. Su ícono y colores en `KIND_STYLE` ([src/components/ui.tsx](src/components/ui.tsx)).
4. **Una migración nueva** que cambie el `check` de la columna `kind`, o la base de datos rechazará el tipo.
5. Si puedes, un papel de ejemplo con datos ficticios en `public/ejemplos/` y su caso en `check-analyzer.mjs`.

### Agregar un dato que se guarde

Migración nueva (sección 9), luego `DocumentRow`, el `insert` de `save()` en [ScanView.tsx](src/components/ScanView.tsx) y el `select` de [App.tsx](src/App.tsx).

### Agregar una pantalla

Agrega la pestaña a `TABS` en [App.tsx](src/App.tsx). La barra inferior del celular es de 4 columnas (`grid-cols-4`): con una quinta pestaña hay que ajustarla y revisar que quepa en 390 px.

### Usar un servicio externo

Agrega su origen a la Content-Security-Policy, confirma que es gratuito o casi gratuito, y que no recibe la foto ni datos sin ocultar.

### Ideas pendientes

- Exportar a Word o PDF desde Historial (habría que decidir si se guarda el texto completo; hoy no se guarda, por privacidad).
- Guardar directo en Google Drive con su API: requiere un cliente OAuth de Google y que Google revise la app. Hoy se resuelve con el botón Compartir.
- Recordatorios de fechas límite: notificaciones push, o un archivo de calendario (`.ics`), que no necesita servidor.
- Escaneo de varias páginas en un solo documento.
- Funcionar sin internet con un service worker (cuidando el tamaño del modelo de IA).
- Pruebas unitarias del motor de análisis con más papeles reales anonimizados.
