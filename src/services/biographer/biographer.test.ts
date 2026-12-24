import { describe, expect, it } from 'vitest';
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
    expect(parsed.entry_kind).toBe('memoria');
    expect(parsed.entities.personas).toEqual(['Abuelo Mateo']);
    expect(parsed.entities.lugares).toEqual(['Valencia']);
    expect(parsed.entities.epoca_aproximada).toBe('Veranos de infancia');
    expect(parsed.suggested_chapter_title).toBe('Veranos en casa del abuelo');
    expect(parsed.follow_up_question).toBe('¿Recuerdas a qué olía el taller cuando entrabas?');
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

  it('includes existing chapters in the user prompt for continuity', () => {
    const prompt = buildBiographerUserPrompt({
      entryText: 'Hoy recordé mi primera bicicleta.',
      authorName: 'Héctor',
      existingChapters: ['Infancia en el barrio'],
      inputType: 'text',
    });

    expect(prompt).toContain('Autor: Héctor');
    expect(prompt).toContain('- Infancia en el barrio');
    expect(prompt).toContain('Hoy recordé mi primera bicicleta.');
  });
});
