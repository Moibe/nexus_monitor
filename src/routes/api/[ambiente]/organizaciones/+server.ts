import { json, error } from '@sveltejs/kit';
import { ErrorNexusBack, organizacionesActivas } from '$lib/server/nexusBack';
import { ambienteDeParams } from '$lib/server/ambientes';
import { describirErrorSuperadmins } from '$lib/server/errores';
import type { RequestHandler } from './$types';

// Las organizaciones ACTIVAS de ese ambiente, para elegir a cuál darle un administrador desde «Superadmins».
export const GET: RequestHandler = async ({ params }) => {
	const ambiente = ambienteDeParams(params.ambiente);
	try {
		return json(await organizacionesActivas(ambiente));
	} catch (e) {
		console.error('[organizaciones]', ambiente, e instanceof Error ? e.message : e);
		if (e instanceof ErrorNexusBack && e.status === 404 && e.message === 'Not Found') {
			throw error(502, 'El nexus_back de este ambiente todavía no sabe crear admins de organización: le falta la versión nueva.');
		}
		const { status, message } = describirErrorSuperadmins(e);
		throw error(status, message);
	}
};
