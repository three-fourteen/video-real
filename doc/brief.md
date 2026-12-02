# Brief — Producto de captura inmobiliaria (Fase 1: Estudio de vídeo + Eval)

## Contexto

Producto para inmobiliarias: **se captura un inmueble una vez y salen tres entregables**.

1. **Plano automático** desde escaneo LiDAR (iPhone, RoomPlan): plano 2D acotado con m² por estancia.
2. **Estudio de vídeo**: renders/fotos (antes → después de una reforma) → vídeo corto con IA.
3. **Tour 360 con agente IA**: tour Insta360 embebible, con minimapa (plano) y chat que responde con datos medidos y captura leads.

Las tres comparten un núcleo de datos: el **inmueble** (estancias, medidas, 360s, renders, ficha).

**Este brief cubre solo la Fase 1: Estudio de vídeo + arnés de evaluación de modelos.**
Fases 2 (plano/LiDAR, app iOS nativa) y 3 (tour + agente) quedan fuera, pero el modelo de datos debe dejarles sitio.

### Por qué empezar por el vídeo
- Demanda probada: la inmobiliaria piloto ya hace esto a mano con ChatGPT (clips de ~5 s a partir de 2 imágenes: render/Photoshop del antes y del después).
- Es 100% web, sin hardware.
- Necesitamos datos para elegir modelo antes de construir el producto final.

## Objetivo de la Fase 1

1. **Arnés de evaluación**: lanzar el mismo input (imagen inicial + imagen final + prompt) contra varios modelos image-to-video y comparar resultados a ciegas.
2. **Estudio de vídeo v0**: una herramienta interna en la que el agente sube 2 imágenes, revisa unas opciones **pre-rellenadas automáticamente** (modo, cámara, formato, marca), escribe opcionalmente una intención corta ("hazme un vídeo del salón") y obtiene un vídeo con logo y la marca "Recreación virtual".

**Principio de diseño: el usuario nunca escribe el prompt final.** El prompt lo compila el sistema a partir de opciones estructuradas y del análisis de las imágenes. El resultado tiene que depender de plantillas que se pueden probar y versionar, no de lo bien que escriba el usuario.

## Stack

- Next.js (App Router) + TypeScript + Tailwind
- Supabase: Postgres + Storage + Auth
- Proveedor de vídeo: **fal.ai** (una sola API para todos los modelos, pago por uso). Encapsular detrás de una interfaz `VideoProvider` para poder añadir OpenRouter o APIs directas más adelante.
- Deploy en Vercel. La generación es asíncrona: usar el webhook/queue de fal, nunca bloquear una request esperando el vídeo.
- ffmpeg (en un worker o Vercel Function con binario) para el overlay de "Recreación virtual", el logo, la música, las transiciones sin IA y para unir clips.
- **Claude (API de Anthropic directa)** como LLM con visión para analizar las imágenes y compilar el prompt. Salida siempre en **JSON validado con Zod** (structured outputs / tool use). Key solo en el servidor (`ANTHROPIC_API_KEY`).
- Proveedores: **fal.ai = vídeo**, **Claude = razonamiento y visión**. OpenRouter queda como posible segundo adaptador de `VideoProvider` en el futuro.

## Modelos candidatos

Verificar los IDs y parámetros actuales en la documentación de fal antes de implementar. Los modelos cambian rápido.

| Modelo | Por qué |
|---|---|
| Veo 3.1 (y Fast/Lite) | Referente para recorridos interiores; primer y último frame; 4/6/8 s |
| Kling 3.0 (Std/Pro) | Primer y último frame; 3–15 s; bueno en exteriores |
| Seedance 2.x | Top en leaderboards de image-to-video |
| Wan 2.7 | Primer y último frame; duración flexible; negative prompt |

Requisito: **soporte de primer y último frame**. Si un modelo no lo soporta, se evalúa solo con el primer frame y se marca así.

## Modelo de datos (mínimo, extensible)

```
agency(id, name, logo_path NULL, branding JSONB)   -- posición del logo, texto y posición de "Recreación virtual", opacidad
property(id, agency_id, title, address, created_at)
room(id, property_id, name, area_m2 NULL, geometry JSONB NULL)   -- se rellena en la Fase 2
asset(id, property_id, room_id NULL, kind ENUM('photo','render','pano360','floorplan','scan'), storage_path, meta JSONB)

image_analysis(id, asset_pair_hash, start_asset_id, end_asset_id NULL, result JSONB, model, created_at)

prompt_template(id, video_model, mode, version, template TEXT, negative_prompt TEXT, active BOOL, created_at)

video_job(id, property_id, start_asset_id, end_asset_id NULL,
          spec JSONB,                 -- opciones elegidas (VideoSpec), ver "Generación guiada"
          user_intent TEXT NULL,      -- texto libre del usuario
          image_analysis_id,
          prompt_template_id,
          compiled_prompt TEXT, negative_prompt TEXT,
          model, duration_target_s, aspect_ratio DEFAULT '16:9', params JSONB,
          status ENUM('queued','running','postprocessing','done','failed'),
          raw_output_path, output_path, cost_usd, duration_s, latency_ms, error, created_at)

eval_run(id, name, prompt_template, camera_preset, models TEXT[], created_at)
eval_case(id, eval_run_id, start_asset_id, end_asset_id NULL)
eval_rating(id, video_job_id, rater, scores JSONB, notes, created_at)

music_track(id, title, mood, bpm, duration_s, storage_path, source_url, license, downloaded_at)
```

## Generación guiada (auto-prompt)

Flujo: **subir imágenes → análisis automático → opciones pre-rellenadas → (intención opcional) → compilar prompt → generar → postproducción**.

### 1. Validación de imágenes (antes de gastar dinero)
- Resolución mínima y formato válido.
- Recorte automático al `aspect_ratio` elegido (centrado, con preview para ajustar).
- Si hay primer y último frame, que tengan la misma proporción tras el recorte.

### 2. Análisis de imágenes (LLM con visión)
Devuelve un JSON validado con Zod, por ejemplo:
```ts
type ImageAnalysis = {
  roomType: 'salon' | 'cocina' | 'dormitorio' | 'baño' | 'terraza' | 'exterior' | 'otro'
  isRender: { start: boolean; end?: boolean }
  samePointOfView: boolean | null      // null si solo hay una imagen
  povSimilarity: number                // 0–1
  keyElements: string[]                // elementos a conservar: "ventanal", "isla de cocina"…
  lighting: 'día' | 'atardecer' | 'noche' | 'interior'
  warnings: string[]                   // "puntos de vista muy distintos", "imagen con texto incrustado"…
}
```
Se cachea por par de imágenes (`asset_pair_hash`).

### 3. Opciones (`VideoSpec`) con valores por defecto inteligentes
```ts
type VideoSpec = {
  mode: 'recorrido' | 'antes_despues' | 'todo_virtual'
  camera: 'dolly_in' | 'pan_lr' | 'pan_rl' | 'orbit' | 'static'
  speed: 'lenta' | 'media'
  aspectRatio: '16:9' | '9:16'
  durationS: 5 | 8 | 10
  transition: 'ia' | 'crossfade' | 'wipe'   // en antes→después
  branding: { logo: boolean; virtualLabel: boolean }
  musicTrackId: string | null
}
```
Reglas para pre-rellenar (deterministas, en código, no en el LLM):
- Una sola imagen → `recorrido`.
- Dos imágenes con el mismo punto de vista → `antes_despues` con cámara `static` o `dolly_in` lento.
- Dos imágenes con distinto punto de vista → avisar al usuario y proponer `transition: crossfade/wipe` (hecha con ffmpeg, sin IA) o generar dos clips de `recorrido` y unirlos.
- Alguna imagen es render → `virtualLabel: true` sin opción de desactivarlo.
- `branding.logo` activado por defecto si la agencia tiene logo.

### 4. Intención opcional
El texto libre ("hazme un vídeo del salón, que termine en la ventana") **solo matiza**: el LLM puede ajustar `camera`/`speed` o añadir un detalle al prompt, pero nunca cambia el `mode`, el branding ni el `aspectRatio`. Si el texto contradice las opciones, mandan las opciones y se avisa en la UI.

### 5. Compilador de prompt
- Entrada: `VideoSpec` + `ImageAnalysis` + intención.
- **Plantilla por modelo y modo** (`prompt_template`, versionada): Veo, Kling, Wan y Seedance responden mejor a estilos distintos de prompt.
- Negative prompt fijo por modo: sin personas, sin deformar paredes ni suelo, sin añadir puertas ni ventanas, sin texto, sin cambiar el mobiliario salvo en `antes_despues`.
- Reglas fijas del modo `antes_despues`: cámara estática o casi estática; **nunca se combina transformación con movimiento amplio de cámara** (es donde más deforman los modelos).
- Guardar en `video_job` el `compiled_prompt`, el `negative_prompt`, el `spec` y la versión de plantilla, para poder reproducirlo y evaluarlo.
- Mostrar el prompt compilado en un panel "Avanzado", solo lectura (y editable para el rol admin).

### 6. Postproducción (siempre con ffmpeg, nunca con el modelo)
- Logo de la agencia y la marca "Recreación virtual" según el `branding` de la agencia.
- Música con fade in/out.
- Transiciones `crossfade`/`wipe` cuando aplique.
- Se guarda el vídeo crudo (`raw_output_path`) y el final (`output_path`), para poder rehacer la postproducción sin regenerar el vídeo.

### Chat
**Fuera de la v0.** Más adelante, como herramienta de retoque sobre un vídeo ya generado ("más lento", "que termine en la ventana"): el chat traduce la petición a cambios en el `VideoSpec` y vuelve a compilar. Nunca a prompt libre.

## Arnés de evaluación

El eval compara **modelo + versión de plantilla**: usa el mismo compilador de prompt que el Estudio, para que lo que se evalúa sea exactamente lo que luego se usa en producción.

**Flujo**
1. Crear un `eval_run`: elegir los casos (pares de imágenes), el `VideoSpec` base, los modelos y las versiones de plantilla.
2. Disparar N casos × M modelos como `video_job`s.
3. Vista de puntuación **a ciegas**: los vídeos de un mismo caso se muestran lado a lado con etiquetas A/B/C/D aleatorias; el modelo solo se revela al terminar.
4. Resultados: tabla por modelo y versión de plantilla, con media de cada criterio, coste/s, latencia y tasa de fallo. Export a CSV.

**Rúbrica (1–5 por criterio)**
- **Geometría**: paredes rectas, suelo plano, sin deformaciones.
- **Fidelidad**: respeta el render, no inventa muebles, ventanas ni puertas.
- **Transición**: el paso del primer al último frame es coherente y no hay "morphing" raro.
- **Movimiento de cámara**: suave y realista, el que se pidió.
- **¿Lo publicarías?** (sí/no): la métrica que más importa.

La puntúan los agentes de la inmobiliaria: una URL simple sin login complejo (magic link de Supabase o token por evaluador).

**Dataset inicial**: 10–15 casos reales de la inmobiliaria piloto (subida manual).

## Estudio de vídeo v0

- Subir la imagen inicial y la final (opcional), con validación y recorte.
- Opciones pre-rellenadas por el análisis (ver "Generación guiada"), con un campo de intención opcional.
- Por defecto, el modelo y la plantilla ganadores del eval (configurable).
- Antes de generar se muestra un resumen ("Antes → Después · cámara estática · 8 s · 16:9 · logo + Recreación virtual") y el coste estimado.
- Postproducción automática: logo, "Recreación virtual" y música.
- Botón "Rehacer postproducción" (cambiar música o logo sin volver a generar el vídeo).
- Opcional: unir varios clips en un vídeo de 30–60 s en 16:9.
- Historial de vídeos por inmueble.

## Fuera de alcance (Fase 1)

- App iOS / LiDAR / RoomPlan.
- Planos.
- Tour 360 y agente.
- Facturación y multi-tenant completo (dejar `agency_id` preparado, nada más).
- Chat para generar o retocar vídeos (ver "Generación guiada → Chat").
- **Router de modelos** (futuro): elegir el modelo automáticamente según el modo y el tipo de estancia, con reglas sacadas de los resultados del eval. Dejar `model` como campo resoluble, no fijo en la UI.
- **Auto-eval** (futuro): Claude con visión revisa cada vídeo generado (deformaciones, objetos inventados) y lo regenera si falla. Se calibra contra las puntuaciones humanas del eval.
- Usar el plano como input del vídeo: los modelos no infieren bien el espacio desde un plano. Esto se resolverá en la Fase 2 con keyframes generados desde el escaneo.

## Hitos

1. **Scaffold**: Next.js + Supabase (migraciones del esquema) + Storage + subida de imágenes.
2. **`VideoProvider` + fal**: crear job, webhook de resultado, guardar coste y latencia. Probar con 1 modelo.
3. **Multi-modelo**: los 4 candidatos detrás de la misma interfaz, con mapeo de parámetros por modelo (duración, aspect ratio, primer/último frame).
4. **Generación guiada**: validación y recorte de imágenes, `ImageAnalysis` con visión + Zod, reglas de pre-rellenado del `VideoSpec`, compilador de prompt con `prompt_template` versionadas por modelo y modo. Tests unitarios del compilador (dado un spec y un análisis → prompt esperado).
5. **Postproducción con ffmpeg**: logo, "Recreación virtual", música y transiciones crossfade/wipe. Guardar el vídeo crudo y el final.
6. **Eval runs**: crear run (modelos × versiones de plantilla), disparar el lote, ver el estado.
7. **Vista de puntuación a ciegas** + resultados + export a CSV.
8. **Estudio v0**: UI de subida → opciones pre-rellenadas → resumen y coste → generar → historial y "rehacer postproducción".

## Criterios de aceptación

- Un eval de 10 casos × 4 modelos se lanza con un clic y termina sin intervención manual. Los fallos quedan registrados con el error.
- Cada vídeo guarda: modelo, parámetros, coste en USD, duración y latencia.
- Un evaluador puede puntuar los 10 casos desde el móvil en menos de 15 minutos.
- La tabla de resultados permite elegir el modelo por defecto del Estudio.
- Todo vídeo del Estudio que incluya un render sale con el overlay "Recreación virtual", y con el logo si la agencia lo tiene.
- Con solo subir 2 imágenes y pulsar "Generar" (sin tocar opciones ni escribir nada), sale un vídeo publicable en la mayoría de los casos del dataset.
- Si los dos frames tienen puntos de vista distintos, el sistema avisa y propone una alternativa antes de gastar en generación.
- Cualquier vídeo se puede reproducir con su `spec` + `compiled_prompt` + modelo guardados.

## Notas para Claude Code

- Antes de escribir la integración, consulta la documentación actual de fal (IDs de modelo, parámetros, webhooks, precios).
- Las API keys solo en el servidor (`FAL_KEY`), nunca en el cliente.
- Empieza por los hitos 1–2 y pide confirmación antes de lanzar lotes con coste real (el eval completo cuesta dinero: estima el coste antes de dispararlo y muéstralo en la UI).
- Mobile-first en la vista de puntuación.

## Decisiones tomadas

- **Duración**: máximo 10 s por clip.
  - El eval base se hace a **8 s**, porque es el máximo común (Veo 3.1 solo admite 4/6/8 s) y así los 4 modelos compiten en igualdad.
  - Variante opcional a 10 s para los modelos que lo soporten (Kling, Wan, Seedance), para ver si el clip aguanta sin deformarse.
  - En el producto, los clips son de 5–8 s por estancia y el vídeo final del portal (clips unidos) dura entre 30 y 60 s.
- **Formato**: 16:9 (portales). El 9:16 queda para el futuro, pero `aspect_ratio` debe ser un parámetro en `video_job` desde el principio.
- **Audio**: sin audio del modelo (generar siempre sin audio si el modelo lo permite, que además suele ser más barato). Se añade una pista propia con ffmpeg.
  - Biblioteca: una selección curada de 10–20 pistas de **Pixabay Music** (uso comercial y sin atribución obligatoria), guardadas en Supabase Storage con metadatos (`mood`, `bpm`, `duración`, `source_url`, `licencia`, `fecha_descarga`).
  - Guardar la URL de origen y la fecha de descarga de cada pista como prueba de la licencia.
  - Las pistas solo se usan dentro de los vídeos, nunca como descarga suelta (la licencia de Pixabay no permite redistribuir el audio por separado).
  - Fade in/out automático y la pista recortada a la duración del vídeo.
- **Arquitectura**: **app independiente**, separada del CMS inmobiliario. La integración posterior se hará por API (por ejemplo, `GET /api/properties/:id/videos`) o con un embed, así que conviene diseñar ya los endpoints pensando en eso.
