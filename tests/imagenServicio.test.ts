import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

const galeria = [
  { id: '1', name: 'Branding y diseño', url: 'data:image/png;base64,aG9sYQ==' },
  { id: '2', name: 'Gestión de Redes Sociales ', url: 'https://ejemplo.com/redes.jpg' },
  { id: '3', name: 'Diseño y desarrollo web', url: 'data:image/svg+xml;base64,aG9sYQ==' },
];

vi.mock('@/lib/postgres', () => ({
  connectToPostgres: async () => ({
    presetImage: {
      findMany: async () => galeria,
      findUnique: async ({ where }: { where: { id: string } }) => galeria.find((i) => i.id === where.id),
    },
  }),
}));

import { GET } from '@/app/api/imagen-servicio/route';
import { proxy } from '@/proxy';

const pedir = (servicio: string) =>
  GET(new NextRequest(`http://localhost/api/imagen-servicio?servicio=${servicio}`));

describe('GET /api/imagen-servicio', () => {
  it('convierte la imagen en base64 en un archivo', async () => {
    const res = await pedir('branding');
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(await res.text()).toBe('hola');
  });

  it('redirige si la imagen ya es un enlace, aunque cambien tildes y mayusculas', async () => {
    const res = await pedir('redes');
    expect(res.headers.get('location')).toBe('https://ejemplo.com/redes.jpg');
  });

  it('no entrega SVG, servicios fuera de la lista ni imagenes ausentes', async () => {
    for (const servicio of ['web', 'marketing', 'otro', '__proto__', '']) {
      expect((await pedir(servicio)).status).toBe(404);
    }
  });
});

describe('proxy', () => {
  const pasar = (ruta: string, method = 'GET') =>
    proxy(new NextRequest(`http://localhost${ruta}`, { method }));

  it('deja leer las imagenes sin sesion, y nada mas', async () => {
    expect((await pasar('/api/imagen-servicio?servicio=web')).status).toBe(200);
    expect((await pasar('/api/imagen-servicio', 'POST')).status).toBe(401);
    expect((await pasar('/api/preset-images')).status).toBe(401);
  });
});
