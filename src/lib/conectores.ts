// «Conectores» (NEX-661, 2026-12-16): las APIs de terceros que cada organización dio de alta en un ambiente y cómo les va. nexus_back no manda la
// credencial, ni los parámetros de ninguna llamada, ni la dirección completa (solo el servidor). Este módulo es universal: tipos y textos.

export type Cuenta = { llamadas: number; fallidas: number };

/** Por qué fallaron: la API contestó otra cosa (su código en `estatus`), no contestó, no se consiguió el token de OAuth2 o la credencial guardada ya no se puede leer. */
export type Falla = { motivo: 'error' | 'sin_respuesta' | 'sin_token' | 'sin_credencial'; estatus: number | null; veces: number };

export type ConectorMonitor = {
	id: string;
	nombre: string;
	/** Ya no existe, pero tuvo llamadas en los últimos 30 días: entonces no se sabe su servidor, su autenticación ni sus operaciones. */
	borrado: boolean;
	servidor: string | null;
	autenticacion: string | null;
	operaciones: number | null;
	creadoEn: string | null;
	en7: Cuenta;
	en30: Cuenta;
	/** Lo que sigue es de los últimos 30 días. */
	porOrigen: { prueba: number; proceso: number; busqueda: number };
	fallas: Falla[];
	msPromedio: number | null;
	ultimaEn: string | null;
};

export type PanoramaConectores = {
	/** Desde cuándo se cuentan las llamadas en ese ambiente: antes no se guardaban. */
	cuentaDesde: string | null;
	organizaciones: { guid: string; nombre: string | null; conectores: ConectorMonitor[]; en7: Cuenta; en30: Cuenta }[];
	totales: { organizaciones: number; conectores: number; en7: Cuenta; en30: Cuenta };
};

const AUTENTICACION: Record<string, string> = {
	none: 'sin autenticación',
	header: 'con cabecera',
	query: 'con parámetro',
	basic: 'con usuario y contraseña',
	oauth2: 'con OAuth2'
};

/** «api.ejemplo.com», «con OAuth2», «3 operaciones». */
export function descripcionDe(c: ConectorMonitor): string[] {
	if (c.borrado) return ['Ya no existe: sale por las llamadas que hizo.'];
	const operaciones = c.operaciones === 1 ? '1 operación' : `${c.operaciones ?? 0} operaciones`;
	return [c.servidor, AUTENTICACION[c.autenticacion ?? ''] ?? c.autenticacion, operaciones].filter((x) => x !== null);
}

/** De dónde vinieron las llamadas: «18 de procesos», «2 de pruebas». */
export function origenDe(c: ConectorMonitor): string[] {
	const partes: [number, string][] = [
		[c.porOrigen.proceso, 'de procesos'],
		[c.porOrigen.busqueda, 'de la Búsqueda'],
		[c.porOrigen.prueba, 'de pruebas']
	];
	return partes.filter(([n]) => n > 0).map(([n, texto]) => `${n.toLocaleString('es-MX')} ${texto}`);
}

export function textoDeFalla(f: Falla): string {
	if (f.motivo === 'sin_respuesta') return 'Sin respuesta';
	if (f.motivo === 'sin_token') return 'Sin token';
	if (f.motivo === 'sin_credencial') return 'Credencial ilegible';
	return `Contestó ${f.estatus}`;
}

/** Qué quiere decir cada falla, para quien da soporte. */
export function pistaDeFalla(f: Falla): string {
	if (f.motivo === 'sin_respuesta') return 'No se pudo hablar con la API: no conecta, tarda demasiado, su certificado no vale o su dirección no está permitida.';
	if (f.motivo === 'sin_token') return 'OAuth2: no se consiguió el token, así que a la API no se le llamó. «Probar» en el conector dice por qué.';
	if (f.motivo === 'sin_credencial') return 'El servidor no pudo descifrar la credencial guardada (¿cambió su llave de cifrado?). Hay que volver a escribirla en el conector.';
	const codigo = f.estatus ?? 0;
	if (codigo === 401 || codigo === 403) return 'La API no aceptó la credencial o sus permisos.';
	if (codigo === 404) return 'La API no encontró lo que se le pidió. En algunas es una respuesta normal: ese dato no existe.';
	if (codigo === 429) return 'La API pidió esperar: recibió demasiadas llamadas.';
	if (codigo >= 500) return 'La API falló de su lado.';
	if (codigo >= 300 && codigo < 400) return 'La API mandó a otra dirección: la URL base del conector no es la final.';
	return 'La API no aceptó lo que se le pidió.';
}

const TREINTA_DIAS = 30 * 24 * 60 * 60 * 1000;

/** El día desde el que se cuenta, mientras no se completen 30: hasta entonces la cifra de «30 días» es de menos. */
export function cuentaIncompletaDesde(p: PanoramaConectores, ahora = Date.now()): string | null {
	const desde = p.cuentaDesde ? Date.parse(p.cuentaDesde) : NaN;
	if (Number.isNaN(desde) || ahora - desde >= TREINTA_DIAS) return null;
	return new Intl.DateTimeFormat('es-MX', { dateStyle: 'long' }).format(new Date(desde));
}
