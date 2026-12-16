import type { PanoramaConectores } from '$lib/conectores';
import type { PageLoad } from './$types';

// Pega contra nuestra propia ruta, que le pregunta a nexus_back. Si falla (back caído, o uno que todavía no tiene `/monitor-conectores`), la página no
// se cae: enseña el motivo.
export const load: PageLoad = async ({ fetch, params }) => {
	const r = await fetch(`/api/${params.ambiente}/conectores`);
	if (!r.ok) {
		const cuerpo = await r.json().catch(() => null);
		return { error: (cuerpo?.message as string | undefined) ?? `Error ${r.status} al leer los conectores.`, panorama: null as PanoramaConectores | null };
	}
	return { error: null as string | null, panorama: (await r.json()) as PanoramaConectores };
};
