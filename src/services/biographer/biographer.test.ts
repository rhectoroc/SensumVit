import { describe, expect, it } from 'vitest';
import { extractSearchKeywords } from '../../db/repository.js';
import { parseBiographerJson } from './gemini-provider.js';
import { buildBiographerUserPrompt } from './prompt.js';

describe('Biographer JSON parsing & prompt', () => {
  it('parses valid biographer JSON wrapped in markdown fences', () => {
    const raw = `\`\`\`json
    {
      "entry_kind": "memoria",
      "entities": {
        "personas": ["Abuelo Mateo"],
        "lugares": ["Valencia"],
        "epoca_aproximada": "Veranos de infancia"
      },
      "suggested_chapter_title": "Veranos en casa del abuelo",
      "follow_up_question": "¿Recuerdas a qué olía el taller cuando entrabas?",
      "bot_reply": "Qué bonito recuerdo del abuelo Mateo en Valencia. Lo guardo tal cual lo contaste."
    }
    \`\`\``;

    const parsed = parseBiographerJson(raw);
    expect(parsed.intent).toBe('relato');
    expect(parsed.entry_kind).toBe('memoria');
    expect(parsed.entities.personas).toEqual(['Abuelo Mateo']);
    expect(parsed.entities.lugares).toEqual(['Valencia']);
    expect(parsed.entities.epoca_aproximada).toBe('Veranos de infancia');
    expect(parsed.suggested_chapter_title).toBe('Veranos en casa del abuelo');
    expect(parsed.follow_up_question).toBe('¿Recuerdas a qué olía el taller cuando entrabas?');
  });

  it('parses corrections and intent when author fixes a prior detail', () => {
    const raw = JSON.stringify({
      intent: 'correccion',
      entry_kind: 'memoria',
      entities: { personas: ['Héctor Rafael Ollarves'], lugares: [], epoca_aproximada: null },
      suggested_chapter_title: 'Primeras notas',
      relation_type: 'complemento',
      related_entry_id: 'raw-1',
      consolidated_note: 'Mi padre se llama Héctor Rafael Ollarves.',
      follow_up_question: null,
      bot_reply: "Perfecto, anotado con 's': Héctor Rafael Ollarves.",
      author_profile_updates: {
        preferred_name: null,
        new_context_notes: [],
        corrections: [{ old_value: 'Héctor Rafael Ollarve', new_value: 'Héctor Rafael Ollarves' }],
      },
    });

    const parsed = parseBiographerJson(raw);
    expect(parsed.intent).toBe('correccion');
    expect(parsed.author_profile_updates.corrections).toEqual([
      { old_value: 'Héctor Rafael Ollarve', new_value: 'Héctor Rafael Ollarves' },
    ]);
  });

  it('extracts meaningful Spanish keywords while filtering stopwords', () => {
    const keywords = extractSearchKeywords(
      'Cuando fuimos con mi papá Héctor a Caracas en verano para comer empanadas',
    );
    expect(keywords).toContain('fuimos');
    expect(keywords).toContain('hector');
    expect(keywords).toContain('caracas');
    expect(keywords).toContain('empanadas');
    expect(keywords).not.toContain('cuando');
    expect(keywords).not.toContain('para');
  });

  it('rejects invalid entry_kind values', () => {
    const raw = JSON.stringify({
      entry_kind: 'novela',
      entities: { personas: [], lugares: [], epoca_aproximada: null },
      suggested_chapter_title: 'Test',
      follow_up_question: null,
      bot_reply: 'Guardado.',
    });

    expect(() => parseBiographerJson(raw)).toThrow();
  });

  it('includes existing chapters, author context, and recent memories in the user prompt', () => {
    const prompt = buildBiographerUserPrompt({
      entryText: 'Hoy recordé mi primera bicicleta.',
      author: {
        displayName: 'Héctor',
        preferredName: 'Tito',
        bioSummary: null,
        knownContext: {
          personas_conocidas: ['Abuelo Mateo'],
          lugares_frecuentes: ['Valencia'],
          notas_biograficas: ['Nació en 1990'],
        },
      },
      existingChapters: ['Infancia en el barrio'],
      recentMemories: [
        {
          rawEntryId: 'raw-prev-1',
          text: 'El patio tenía un limonero enorme.',
          entryKind: 'memoria',
          chapterTitle: 'Infancia en el barrio',
          consolidatedNote: null,
          followUpQuestion: '¿Quién plantó ese limonero?',
          capturedAt: new Date('2026-12-23T19:00:00Z'),
        },
      ],
      inputType: 'text',
    });

    expect(prompt).toContain('Autor: Tito');
    expect(prompt).toContain('Abuelo Mateo');
    expect(prompt).toContain('Valencia');
    expect(prompt).toContain('[id=raw-prev-1]');
    expect(prompt).toContain('- Infancia en el barrio');
    expect(prompt).toContain('¿Quién plantó ese limonero?');
    expect(prompt).toContain('Hoy recordé mi primera bicicleta.');
  });
});
