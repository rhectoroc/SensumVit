# AGENTS.md — SensumVit

## Visión del Proyecto
SensumVit es un "arquitecto de memoria" y biógrafo personal conversacional. Permite capturar pensamientos, anécdotas, reflexiones y recuerdos mediante notas de voz o texto (principalmente vía Telegram o WhatsApp) sin fricción, estructurarlos en una base de datos como fuente de verdad e ir dando forma progresiva a una biografía viva.

## Principios y Reglas de Oro
1. **Soberanía y Fidelidad:** El texto crudo/transcrito original y el archivo de audio **nunca** se modifican ni se sobrescriben por la IA. La narrativa biográfica siempre es una capa derivada y editable.
2. **Preservación de la Voz:** Al redactar borradores de capítulos, el modelo debe respetar los modismos, el tono y la forma natural de hablar del autor.
3. **Arquitectura Desacoplada:** Separar claramente:
   - Canal de ingesta (`src/channels/` — Telegram / WhatsApp webhooks).
   - Procesamiento de audio y LLM (`src/services/transcription` y `src/services/biographer` — transcripción fiel + extracción de metadatos en JSON).
   - Persistencia (`src/db/` — PostgreSQL como fuente de verdad).
   - API / Capa de lectura o exportación futura de la biografía.
4. **Cero Fricción:** Las respuestas del bot deben ser breves, cálidas y naturales. Si una memoria tiene potencial de profundizar, hace **una sola pregunta** de seguimiento opcional.

## Estructura del Sistema
- `src/config/`: Validación de variables de entorno con Zod.
- `src/channels/`: Adaptadores desacoplados para Telegram (y futuro WhatsApp) que normalizan mensajes entrantes.
- `src/services/transcription/`: Conversión de notas de voz a texto fiel mediante proveedores intercambiables (Gemini / OpenAI Whisper), preservando la referencia al archivo de audio original.
- `src/services/biographer/`: Lógica de clasificación (`memoria`, `reflexion`, `hito`, `idea`), extracción de entidades (`personas`, `lugares`, `epoca_aproximada`), sugerencia de capítulo y respuesta cálida de cero fricción.
- `src/services/ingestion/`: Orquestador del flujo completo (descarga/almacenamiento de audio → transcripción → guardado inmutable en `raw_entries` → análisis del biógrafo → registro de metadatos derivados y respuesta).
- `src/db/`: Esquema relacional en PostgreSQL (Drizzle ORM) con separación estricta entre `raw_entries` (fuente de verdad inmutable) y `chapters` / `narrative_drafts` / `entry_analyses` (capa derivada y editable).

## Convenciones para Agentes
- Nunca crear endpoints o mutaciones que sobrescriban `raw_entries.raw_text`, `raw_entries.transcript_text` o `raw_entries.audio_uri`.
- Toda salida de LLM debe validarse con esquemas Zod antes de persistirse o responder al usuario.
- Mantener los adaptadores de canal libres de lógica de negocio o prompts; solo normalizan entrada/salida.
- Probar cambios con `npm run typecheck` y `npm test`.
