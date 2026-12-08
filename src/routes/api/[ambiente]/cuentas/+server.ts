import { json, error } from '@sveltejs/kit';
import { crearCuentaOrganizacion, ErrorNexusBack } from '$lib/server/nexusBack';
import { ambienteDeParams } from '$lib/server/ambientes';
import { describirErrorSuperadmins } from '$lib/server/errores';
import type { RequestHandler } from './$types';

// Crea el administrador de una organización, en una que ya existe o en una nueva que se crea con él (Moibe, 2026-12-08: «desde aquí
// quiero también poder crear admins normales»). Queda a nombre del superadmin elegido. La respuesta trae la contraseña temporal —se
// muestra una vez—: no se escribe en ningún log.
export const POST: RequestHandler = async ({ params, request }) => {
	const ambiente = ambienteDeParams(params.ambiente);
	const cuerpo = await request.json().catch(() => null);
	const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
	const email = texto(cuerpo?.email);
	const nombre = texto(cuerpo?.nombre);
	const apellidos = texto(cuerpo?.apellidos);
	const organizacion = texto(cuerpo?.organizacion);
	const organizacionNueva = texto(cuerpo?.organizacionNueva);
	const aNombreDe = texto(cuerpo?.aNombreDe);
	if (!email || !nombre || !apellidos) throw error(400, 'El correo, el nombre y los apellidos son obligatorios.');
	if (!organizacion === !organizacionNueva) throw error(400, 'Elige una organización o escribe el nombre de una nueva.');
	if (!aNombreDe) throw error(400, 'Elige a nombre de qué superadmin queda el alta.');

	try {
		const creada = await crearCuentaOrganizacion(ambiente, {
			email,
			nombre,
			apellidos,
			organizacion: organizacion || null,
			organizacionNueva: organizacionNueva || null,
			aNombreDe,
			enviarCorreo: cuerpo?.enviarCorreo !== false
		});
		return json(creada, { status: 201 });
	} catch (e) {
		console.error('[cuentas]', ambiente, e instanceof Error ? e.message : e);
		if (e instanceof ErrorNexusBack && e.status === 404 && e.message === 'Not Found') {
			throw error(502, 'El nexus_back de este ambiente todavía no sabe crear admins de organización: le falta la versión nueva.');
		}
		const { status, message } = describirErrorSuperadmins(e);
		throw error(status, message);
	}
};
