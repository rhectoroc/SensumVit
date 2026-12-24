import { Hono } from 'hono';

/**
 * Placeholder desacoplado para el futuro adaptador de WhatsApp Cloud API.
 * Normalizará los webhooks de WhatsApp hacia `ingestMemory(...)`.
 */
export function createWhatsAppPlaceholderRoutes(): Hono {
  const router = new Hono();

  router.all('/webhook', (c) => {
    return c.json(
      {
        ok: false,
        message: 'WhatsApp channel adapter not implemented yet',
      },
      501,
    );
  });

  return router;
}
