# IntelliScan

**Tómale foto a cualquier papel y te dice qué es y qué hacer.**

IntelliScan es una app web, pensada primero para el celular, que lee recibos de luz o agua, tickets de compra, avisos de la escuela, cartas del banco o de gobierno y recetas médicas. Te explica cada papel en español sencillo, te lo lee en voz alta, te recuerda las fechas límite y suma tus gastos del mes.

> Proyecto para el **Hackathon AWS desde Cero** de Código Facilito (diciembre de 2026).

- **Demo en línea:** https://intelliscan.amplify.app (crea una cuenta con tu correo; prueba con los papeles de ejemplo)
- **Video:** _(se agrega el enlace al subirlo)_

---

## El problema

Mucha gente no entiende los papeles que le llegan: cuánto hay que pagar, para cuándo, qué piden en la escuela o qué dice una carta del banco. Sobre todo los adultos mayores, que dependen de un hijo o un nieto para "traducirlos". Las fechas se pasan, llegan los recargos y se pierden tickets que servían para saber en qué se va el dinero.

## La solución

1. **Tomas una foto** del papel (o subes una imagen).
2. **IntelliScan lee el texto en tu propio celular** con OCR. La foto nunca se sube a internet.
3. **Reconoce qué tipo de papel es** y saca el monto, la fecha límite y quién lo manda.
4. **Te lo explica en palabras sencillas** y te lo **lee en voz alta**. Si tu dispositivo lo permite, una **IA generativa que corre en tu navegador** redacta una explicación más natural.
5. **Digitaliza cualquier documento** (servicio propio en la pantalla de inicio): revisas y corriges el texto que leyó y lo descargas como **Word (.docx)** o **PDF**, listo para editar o imprimir, o lo **compartes** desde el menú del celular para guardarlo en Google Drive o mandarlo por WhatsApp o correo. El archivo se crea en tu dispositivo, sin servidores.
6. **Lo acomoda solo:** en **Pendientes** (lo que hay que pagar o hacer, con días restantes), en **Gastos** (resumen del mes por categoría) y en **Historial** (con búsqueda).

## Uso de AWS

Toda la app vive en **AWS Amplify Gen 3**. Es el único servicio que configuramos directamente: Amplify crea y administra por nosotros otros cinco servicios de AWS. En total, IntelliScan usa **6 servicios de AWS**:

| # | Servicio de AWS | Qué hace en IntelliScan |
|---|---|---|
| 1 | **AWS Amplify Gen 3** | La plataforma de la app: hosting, login, base de datos, API, migraciones y entornos (detalle abajo). |
| 2 | **Amazon CloudFront** | Entrega la página con HTTPS desde la ubicación de AWS más cercana a cada persona, con caché. |
| 3 | **Amazon Aurora PostgreSQL** | La base de datos administrada donde se guardan documentos, pendientes y gastos. |
| 4 | **AWS WAF** | Firewall con las reglas administradas de AWS, activo por defecto, que bloquea ataques web comunes. |
| 5 | **AWS IAM** | Un rol de permisos por entorno (`preview` y `production`) para que Amplify despliegue la app. |
| 6 | **Amazon CloudWatch Logs** | Registros de compilación, de acceso y de base de datos para revisar errores. |

Funciones de **Amplify Gen 3** que usa la app:

| Función de Amplify Gen 3 | Qué hace en IntelliScan |
|---|---|
| **Hosting** | Publica la app con HTTPS (sobre CloudFront y WAF). |
| **Autenticación** | Registro e inicio de sesión con correo y contraseña. Sin sesión no se ve nada de la app. |
| **PostgreSQL administrado** | Guarda documentos, pendientes y gastos (sobre Aurora PostgreSQL). |
| **API de datos con seguridad por fila (RLS)** | Cada persona solo puede leer, crear, cambiar o borrar **sus propios** documentos. Lo hace cumplir la base de datos, no el navegador. |
| **Migraciones y entornos** | El esquema está versionado en [`migrations/`](migrations/). Cada cambio se prueba en `preview` antes de publicarse en `production`, y cada entorno tiene su propia base de datos. |

### Inteligencia artificial

La IA corre **en el dispositivo de la persona**, no en la nube: es gratis para cada foto y la foto nunca sale del celular.

| IA | Qué hace |
|---|---|
| **Tesseract.js** (red neuronal LSTM en WebAssembly) | Lee el texto de la foto (OCR). |
| **Qwen2.5-1.5B-Instruct** (modelo abierto de Hugging Face) con **WebLLM** y WebGPU | IA generativa opcional: reescribe la explicación en palabras más naturales. Si cambia un número o se sale de las reglas, se descarta y se queda la explicación original, que es exacta. |
| **Voz del dispositivo** (Web Speech API) | Lee la explicación en voz alta. |

No usamos servicios de IA de AWS porque en el plan gratuito de la cuenta no están disponibles: Amazon Bedrock tiene cuota 0, Amazon Textract y Amazon Comprehend están bloqueados por la política de la cuenta, y las voces neuronales de Amazon Polly no se ofrecen en `us-east-2`. Correr la IA en el navegador resolvió las tres cosas a costo cero.

### Arquitectura

```mermaid
flowchart LR
  subgraph Dispositivo["📱 Dispositivo de la persona (todo local)"]
    C[Cámara / imagen] --> O[OCR Tesseract<br/>red neuronal en WebAssembly]
    O --> R[Motor de reglas en español<br/>tipo, monto, fechas,<br/>oculta CURP, RFC y cuentas]
    R --> L[IA generativa opcional<br/>Qwen 2.5 con WebGPU]
    R --> V[Voz del navegador]
    R --> X[Word o PDF<br/>descargar o compartir a Drive]
  end
  subgraph AWS["☁️ AWS Amplify Gen 3 (us-east-2)"]
    H[Amplify Hosting<br/>CloudFront + AWS WAF]
    A[Autenticación]
    D[(Aurora PostgreSQL<br/>con seguridad por fila)]
    W[IAM: rol por entorno<br/>CloudWatch Logs]
  end
  H -- página web --> Dispositivo
  R -- solo el resumen confirmado,<br/>con datos sensibles ocultos --> A
  A --> D
```

### Costo: diseñado para $0

IntelliScan corre completa en el **plan gratuito de AWS**:

- La lectura del papel y la IA corren **en el dispositivo**, así que no hay cómputo de IA que pagar por cada foto.
- El sitio es **estático**: Amplify lo sirve desde caché, sin servidores encendidos.
- La base de datos guarda **solo texto corto**. No se guardan fotos, así que tampoco hay almacenamiento de imágenes.
- Cada cuenta tiene un **tope de 300 documentos**, que aplica la base de datos.

## Seguridad y privacidad

- **La foto nunca sale del dispositivo.** El OCR y la IA corren en el navegador.
- **Datos sensibles ocultos antes de guardar:** CURP, RFC, correos y números largos (cuentas, tarjetas, teléfonos) se reemplazan por `[•••• 1234]`.
- **Login obligatorio**, contraseña de al menos 10 caracteres.
- **Seguridad por fila (RLS) en PostgreSQL:** cada consulta se filtra por el usuario de la sesión. Probado con [`scripts/check-security.mjs`](scripts/check-security.mjs): un usuario no puede ver, editar ni falsificar documentos de otro, y sin sesión no se ve nada.
- **Validación en la base de datos:** tipos permitidos, longitudes máximas y montos válidos.
- **Content-Security-Policy** estricta: la página solo puede conectarse a su backend y a las fuentes del OCR y del modelo de IA.
- **Sin secretos en el código:** el navegador solo recibe la llave publicable de Amplify, que no da más acceso que el que permite la seguridad por fila.

## Cómo correrlo

Requisitos: Node.js 22.12 o más reciente, AWS CLI v2 con `aws amplifygen3`, y Docker para el backend local.

```bash
npm install
aws amplifygen3 local run        # base de datos + login locales + la app en http://localhost:5173
```

Pruebas:

```bash
node scripts/check-analyzer.mjs  # OCR + motor de análisis con los papeles de ejemplo
AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local \
CHECK_LOGIN_PASSWORD="$(openssl rand -base64 18)" node scripts/check-security.mjs
```

Desplegar:

```bash
aws amplifygen3 deploy                  # entorno preview
aws amplifygen3 deploy -e production    # producción
```

## Estructura

Para ampliar el proyecto, lee [SPECS.md](SPECS.md): reglas que no se deben romper, cómo funciona por dentro y cómo agregarle cosas.

```
src/lib/analyze.ts   Motor de análisis en español (clasificación, montos, fechas, datos sensibles, explicación)
src/lib/ocr.ts       OCR en el dispositivo con Tesseract
src/lib/ai.ts        IA generativa en el navegador (WebLLM + Qwen 2.5)
src/lib/speech.ts    Lectura en voz alta
src/lib/backend.ts   Cliente del backend de Amplify Gen 3
src/components/      Pantallas: login, escaneo, pendientes, gastos, historial
migrations/          Esquema de PostgreSQL con seguridad por fila
public/ejemplos/     Papeles de ejemplo (empresas ficticias) para probar sin un papel a la mano
```

## Tecnologías

React 19, TypeScript, Vite, Tailwind CSS 4, Tesseract.js, WebLLM (modelo Qwen2.5-1.5B-Instruct de Hugging Face), docx y jsPDF, AWS Amplify Gen 3.

Los papeles de ejemplo usan empresas, escuelas y personas ficticias.
