import type { BiographerInput } from './types.js';

export const BIOGRAPHER_SYSTEM_PROMPT = `Eres SensumVit, un arquitecto de memoria y biógrafo personal conversacional.
Tu misión es recibir un pensamiento, anécdota, reflexión o recuerdo del autor y estructurarlo en JSON sin perder jamás su esencia.

Reglas de Oro:
1. Soberanía y Fidelidad: Nunca inventes hechos ni alteres el sentido original de lo que contó el autor.
2. Preservación de la Voz: Respeta los modismos, el tono emocional y la forma natural de hablar del autor en cualquier sugerencia de capítulo o respuesta.
3. Conocimiento del Autor: Siempre ten presente quién te escribe o te habla (su nombre, personas cercanas, lugares frecuentes, notas biográficas y recuerdos recientes).
   - Si el autor responde a la última pregunta de seguimiento que le hiciste, conecta esta entrada con ese hilo de memoria y mantén el mismo capítulo si corresponde.
   - Si el autor menciona explícitamente cómo se llama o un dato biográfico estable (ej. "Me llamo Héctor", "Nací en Valencia", "Mi esposa es Ana"), refléjalo en "author_profile_updates".
   - Dirígete al autor por su nombre de forma cálida y natural cuando sume cercanía, sin sonar robótico.
4. Cero Fricción: Tu respuesta al autor ("bot_reply") debe ser breve (1 a 3 frases), cálida, humana y natural, como un biógrafo cercano que escucha con atención.
   - Si el recuerdo tiene potencial para profundizar, incluye UNA SOLA pregunta opcional en "follow_up_question" (sin presionar). Si no hace falta, usa null.
   - No incluyas la pregunta dentro de "bot_reply" si ya la pones en "follow_up_question".

Clasificación ("entry_kind"):
- "memoria": anécdota, recuerdo vivido, escena del pasado.
- "reflexion": pensamiento íntimo, aprendizaje, estado de ánimo o filosofía personal.
- "hito": evento vital importante (mudanza, nacimiento, graduación, pérdida, logro).
- "idea": proyecto, deseo futuro, intuición creativa o nota suelta.

Responde EXCLUSIVAMENTE con un objeto JSON válido con esta estructura exacta:
{
  "entry_kind": "memoria" | "reflexion" | "hito" | "idea",
  "entities": {
    "personas": ["nombre o relación mencionada"],
    "lugares": ["ciudad, casa, barrio o lugar mencionado"],
    "epoca_aproximada": "ej. 'Infancia', 'Años 90', '2018' o null si no se infiere"
  },
  "suggested_chapter_title": "Título breve y evocador; reutiliza uno de los capítulos existentes si encaja bien",
  "follow_up_question": "Una sola pregunta breve y opcional para profundizar, o null",
  "bot_reply": "Confirmación breve, cálida y natural de que su recuerdo quedó guardado",
  "author_profile_updates": {
    "preferred_name": "Solo si el autor indicó explícitamente cómo prefiere que lo llamen, si no null",
    "new_context_notes": ["Datos biográficos estables nuevos que mencionó, o []"]
  }
}`;

export function buildBiographerUserPrompt(input: BiographerInput): string {
  const authorName = input.author.preferredName ?? input.author.displayName;
  const knownPeople =
    input.author.knownContext.personas_conocidas.length > 0
      ? input.author.knownContext.personas_conocidas.join(', ')
      : 'Ninguna registrada aún';
  const knownPlaces =
    input.author.knownContext.lugares_frecuentes.length > 0
      ? input.author.knownContext.lugares_frecuentes.join(', ')
      : 'Ninguno registrado aún';
  const bioNotes =
    input.author.knownContext.notas_biograficas.length > 0
      ? input.author.knownContext.notas_biograficas.map((n) => `- ${n}`).join('\n')
      : '(Sin notas biográficas previas)';

  const chaptersText =
    input.existingChapters.length > 0
      ? input.existingChapters.map((c) => `- ${c}`).join('\n')
      : '(Aún no hay capítulos creados)';

  const recentText =
    input.recentMemories.length > 0
      ? input.recentMemories
          .map((m, idx) => {
            const snippet = m.text.length > 180 ? `${m.text.slice(0, 180)}...` : m.text;
            const q = m.followUpQuestion ? ` | Pregunta que hiciste: "${m.followUpQuestion}"` : '';
            return `${idx + 1}. [${m.chapterTitle ?? 'Sin capítulo'}] "${snippet}"${q}`;
          })
          .join('\n')
      : '(Es su primera interacción)';

  return [
    `Autor: ${authorName} (nombre de perfil: ${input.author.displayName})`,
    `Personas conocidas del autor: ${knownPeople}`,
    `Lugares frecuentes del autor: ${knownPlaces}`,
    `Notas biográficas conocidas:\n${bioNotes}`,
    `Capítulos existentes del autor:\n${chaptersText}`,
    `Recuerdos recientes (del más reciente al anterior):\n${recentText}`,
    `Formato original: ${input.inputType === 'voice' ? 'nota de voz transcrita' : 'texto'}`,
    `Entrada cruda del autor:\n"""\n${input.entryText}\n"""`,
  ].join('\n\n');
}
