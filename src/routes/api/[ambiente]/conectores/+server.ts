import { json, error } from '@sveltejs/kit';
import { ErrorNexusBack, panoramaConectores } from '$lib/server/nexusBack';
import { ambienteDeParams } from '$lib/server/ambientes';
import type { RequestHandler } from './$types';

// Los conectores de cada organización en ese ambiente y cómo les va (NEX-661). Ni la credencial ni los parámetros salen de nexus_back: no hay nada que
// enmascarar en producción.
export const GET: RequestHandler = async ({ params }) => {
	const ambiente = ambienteDeParams(params.ambiente);
	try {
		return json(await panoramaConectores(ambiente));
	} catch (e) {
		if (e instanceof ErrorNexusBack && e.status === 404) {
			throw error(502, 'El nexus_back de este ambiente todavía no tiene /monitor-conectores: aparecerá cuando se le promueva esa versión.');
		}
		if (e instanceof ErrorNexusBack && e.status === 401) {
			throw error(502, 'nexus_back rechazó la llave de ese ambiente: no coincide con la suya.');
		}
		console.error('[conectores]', ambiente, e);
		throw error(502, e instanceof ErrorNexusBack ? `nexus_back respondió ${e.status}.` : 'No se pudo alcanzar nexus_back.');
	}
};
