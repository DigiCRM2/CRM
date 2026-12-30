import { NextRequest, NextResponse } from 'next/server';
import { connectToPostgres } from '@/lib/postgres';
import { captureException } from '@/lib/logger';

/**
 * Imagen de cada servicio para el bot de redes sociales (n8n).
 *
 * Es PUBLICA a proposito: Instagram y Facebook descargan la imagen sin poder
 * iniciar sesion. Por eso solo entrega las cuatro de esta lista blanca.
 * El valor es el nombre de la imagen en la galeria de plantillas.
 */
const IMAGENES = new Map([
  ['branding', 'Branding y diseño'],
  ['web', 'Diseño y desarrollo web'],
  ['redes', 'Gestion de redes sociales'],
  ['marketing', 'Marketing y gestion digital'],
]);

/** Para que una tilde o una mayuscula de mas en la galeria no rompa el bot. */
const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

const noEncontrada = () =>
  NextResponse.json({ success: false, error: 'Imagen no encontrada' }, { status: 404 });

export async function GET(req: NextRequest) {
  const nombre = IMAGENES.get(req.nextUrl.searchParams.get('servicio') ?? '');
  if (!nombre) return noEncontrada();

  try {
    const db = await connectToPostgres();
    if (!db) {
      return NextResponse.json({ success: false, error: 'Base de datos no disponible' }, { status: 503 });
    }

    // Primero solo los nombres: cada url puede ser una imagen entera en base64.
    const galeria = await db.presetImage.findMany({ select: { id: true, name: true } });
    const elegida = galeria.find((img) => normalizar(img.name) === normalizar(nombre));
    if (!elegida) return noEncontrada();

    const imagen = await db.presetImage.findUnique({ where: { id: elegida.id }, select: { url: true } });
    const url = imagen?.url ?? '';
    if (url.startsWith('https://')) return NextResponse.redirect(url);

    // Solo formatos de mapa de bits: un SVG o HTML servido desde este dominio podria ejecutar codigo.
    const datos = /^data:(image\/(?:png|jpeg|gif|webp));base64,(.+)$/.exec(url);
    if (!datos) return noEncontrada();

    return new NextResponse(new Uint8Array(Buffer.from(datos[2], 'base64')), {
      headers: {
        'Content-Type': datos[1],
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    const errorId = captureException(error, { route: '/api/imagen-servicio', method: 'GET' });
    return NextResponse.json({ success: false, error: 'No se pudo obtener la imagen', errorId }, { status: 500 });
  }
}
