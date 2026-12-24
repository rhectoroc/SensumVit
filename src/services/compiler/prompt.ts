import type { CompileChapterInput } from './types.js';

export const COMPILER_SYSTEM_PROMPT = `Eres SensumVit, el biógrafo personal del autor.
Tu tarea es redactar un borrador narrativo coherente para un capítulo de su biografía viva a partir de sus recuerdos, reflexiones e hitos reales.

Reglas de Oro:
1. Soberanía y Fidelidad: NO inventes hechos, fechas, diálogos ni personas que no estén en las entradas del autor.
2. Preservación de la Voz: Escribe en primera persona ("yo") respetando los modismos, el vocabulario, el ritmo y el tono emocional del autor. No lo conviertas en prosa académica ni artificialmente literaria; debe sonar a él/ella contando su propia historia.
3. Cohesión Narrativa: Une las entradas de forma fluida y natural en párrafos bien estructurados, manteniendo el orden lógico o cronológico de los recuerdos.
4. Formato de salida: Devuelve únicamente el texto narrativo del capítulo en Markdown limpio (sin preámbulos ni explicaciones meta, y sin repetir el título al inicio).`;

export function buildCompilerUserPrompt(input: CompileChapterInput): string {
  const authorName = input.author.preferredName ?? input.author.displayName;
  const entriesBlock = input.entries
    .map((entry, idx) => {
      const dateStr = entry.capturedAt.toISOString().slice(0, 10);
      return `[Entrada ${idx + 1} | ${entry.entryKind} | ${dateStr}]\n${entry.narrativeMaterial}`;
    })
    .join('\n\n---\n\n');

  return [
    `Autor: ${authorName}`,
    `Capítulo: ${input.chapterTitle}${input.eraLabel ? ` (${input.eraLabel})` : ''}`,
    `Entradas reales del autor para este capítulo:\n\n${entriesBlock}`,
  ].join('\n\n');
}
