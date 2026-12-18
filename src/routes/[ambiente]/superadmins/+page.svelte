<script lang="ts">
	// Los administradores de plataforma de NexusDoc: crearlos, verlos, regenerarles la contraseña a quien no alcanzó a entrar y retirarlos.
	// Es lo que antes se hacía con tres scripts en una terminal del servidor del back; vive aquí porque es trabajo de quien OPERA el sistema,
	// no algo que se haga desde la plataforma misma.
	//
	// ⚠️ Sin protección extra (decisión del usuario, 2026-10-20): Monitor no tiene login y estas acciones solo piden la llave de servicio
	// que Monitor ya trae. Por eso arriba se dice a qué nexus_back se está hablando: crear una cuenta en el ambiente equivocado no se nota.
	import { onMount, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { invalidateAll } from '$app/navigation';
	import type { PageData } from './$types';
	import type {
		AccesoAMostrar,
		AdminPlataforma,
		CuentaCreada,
		CuentaCreadaDesdeMonitor,
		CuentaOrganizacion,
		OrganizacionActiva
	} from '$lib/server/nexusBack';
	import { formatFecha } from '$lib/procesadores';
	import ModalAcceso from '$lib/ModalAcceso.svelte';
	import ModalRestablecer from '$lib/ModalRestablecer.svelte';
	import ModalRetirarAdmin from '$lib/ModalRetirarAdmin.svelte';
	import ModalRetirarCuenta from '$lib/ModalRetirarCuenta.svelte';

	let { data }: { data: PageData } = $props();

	let nombre = $state('');
	let apellidos = $state('');
	let email = $state('');
	let enviarCorreo = $state(true);
	let creando = $state(false);
	let errorCrear = $state<string | null>(null);

	/** Lo que se le enseña a quien opera una sola vez: los accesos de la cuenta que se acaba de crear o regenerar. */
	let acceso = $state<{ titulo: string; datos: AccesoAMostrar } | null>(null);

	let errorFila = $state<string | null>(null);
	let regenerando = $state<string | null>(null);

	let aRetirar = $state<AdminPlataforma | null>(null);
	let retirando = $state(false);
	let errorRetirar = $state<string | null>(null);

	async function mensajeDe(r: Response, defecto: string): Promise<string> {
		const cuerpo = await r.json().catch(() => null);
		return (cuerpo?.message as string | undefined) ?? defecto;
	}

	// ── Qué se da de alta: un superadmin, o el administrador de una organización (Moibe, 2026-12-08) ──
	//
	// El de una organización va en una que ya existe o en una nueva, que nexus_back crea con él. Queda A NOMBRE de un superadmin (lo
	// eligió Moibe: así sale bajo su fila); la bitácora de nexus_back dice que vino de Monitor.
	type TipoAlta = 'superadmin' | 'organizacion';
	let tipoAlta = $state<TipoAlta>('superadmin');
	/** El valor del selector de organización que pide escribir el nombre de una nueva. */
	const NUEVA = '__nueva__';
	let organizacionElegida = $state('');
	let nombreOrgNueva = $state('');
	let aNombreDe = $state('');
	let organizaciones = $state<OrganizacionActiva[] | null>(null);
	let cargandoOrgs = $state(false);
	let errorOrgs = $state<string | null>(null);

	/** A nombre de quién puede quedar el alta: los superadmins que no están desactivados. */
	let autores = $derived(data.administradores.filter((a) => a.estado !== 'inactivo'));
	$effect(() => {
		if (!autores.some((a) => a.guid === aNombreDe)) aNombreDe = autores[0]?.guid ?? '';
	});

	async function cargarOrganizaciones() {
		// Lo que llegue tarde de otro ambiente (se cambió de pestaña mientras se leía) se tira: cada ambiente tiene sus organizaciones.
		const amb = data.ambiente;
		cargandoOrgs = true;
		errorOrgs = null;
		try {
			const r = await fetch(`/api/${amb}/organizaciones`);
			if (data.ambiente !== amb) return;
			if (!r.ok) {
				errorOrgs = await mensajeDe(r, `Error ${r.status} al leer las organizaciones.`);
				return;
			}
			const leidas = ((await r.json()) as { organizaciones: OrganizacionActiva[] }).organizaciones;
			if (data.ambiente === amb) organizaciones = leidas;
		} catch {
			if (data.ambiente === amb) errorOrgs = 'No se pudo contactar a Monitor.';
		} finally {
			if (data.ambiente === amb) cargandoOrgs = false;
		}
	}

	// Pasar de Dev a Staging (o a Producción) reusa esta página tal cual: la lista de organizaciones del ambiente anterior no sirve
	// en el nuevo y se vuelve a leer. Antes se quedaba la de Dev y en Staging no aparecían las suyas (Moibe, 2026-12-10: «Pruebas»).
	let ambienteVisto = untrack(() => data.ambiente);
	$effect(() => {
		const amb = data.ambiente;
		untrack(() => {
			if (amb === ambienteVisto) return;
			ambienteVisto = amb;
			organizaciones = null;
			organizacionElegida = '';
			nombreOrgNueva = '';
			errorOrgs = null;
			errorCrear = null;
			cargandoOrgs = false;
			if (tipoAlta === 'organizacion') cargarOrganizaciones();
		});
	});

	function elegirTipo(t: TipoAlta) {
		tipoAlta = t;
		errorCrear = null;
		if (t === 'organizacion' && organizaciones === null && !cargandoOrgs) cargarOrganizaciones();
	}

	async function crearCuentaOrganizacion() {
		const nueva = organizacionElegida === NUEVA;
		const r = await fetch(`/api/${data.ambiente}/cuentas`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				email,
				nombre,
				apellidos,
				organizacion: nueva ? null : organizacionElegida,
				organizacionNueva: nueva ? nombreOrgNueva : null,
				aNombreDe,
				enviarCorreo
			})
		});
		if (!r.ok) {
			errorCrear = await mensajeDe(r, `Error ${r.status} al crear el admin.`);
			return;
		}
		const d = (await r.json()) as CuentaCreadaDesdeMonitor;
		acceso = {
			titulo: d.organizacion.nueva ? `Organización «${d.organizacion.nombre}» y su admin creados` : `Admin de «${d.organizacion.nombre}» creado`,
			datos: { administrador: d.cuenta, correo: d.correo, contrasenaTemporal: d.contrasenaTemporal }
		};
		abiertos.add(aNombreDe);
		nombre = '';
		apellidos = '';
		email = '';
		nombreOrgNueva = '';
		organizacionElegida = '';
		if (d.organizacion.nueva) organizaciones = null;
		await invalidateAll();
		if (organizaciones === null) cargarOrganizaciones();
	}

	async function crear(e: SubmitEvent) {
		e.preventDefault();
		creando = true;
		errorCrear = null;
		if (tipoAlta === 'organizacion') {
			try {
				await crearCuentaOrganizacion();
			} catch {
				errorCrear = 'No se pudo contactar a Monitor.';
			} finally {
				creando = false;
			}
			return;
		}
		try {
			const r = await fetch(`/api/${data.ambiente}/superadmins`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email, nombre, apellidos, enviarCorreo })
			});
			if (!r.ok) {
				errorCrear = await mensajeDe(r, `Error ${r.status} al crear el superadmin.`);
				return;
			}
			acceso = { titulo: 'Superadmin creado', datos: (await r.json()) as AccesoAMostrar };
			nombre = '';
			apellidos = '';
			email = '';
			await invalidateAll();
		} catch {
			errorCrear = 'No se pudo contactar a Monitor.';
		} finally {
			creando = false;
		}
	}

	async function regenerar(a: AdminPlataforma) {
		regenerando = a.guid;
		errorFila = null;
		try {
			const r = await fetch(`/api/${data.ambiente}/superadmins/${encodeURIComponent(a.guid)}/reenviar`, { method: 'POST' });
			if (!r.ok) {
				errorFila = await mensajeDe(r, `Error ${r.status} al regenerar la contraseña.`);
				return;
			}
			acceso = { titulo: 'Contraseña nueva', datos: (await r.json()) as AccesoAMostrar };
			await invalidateAll();
		} catch {
			errorFila = 'No se pudo contactar a Monitor.';
		} finally {
			regenerando = null;
		}
	}

	function pedirRetirar(a: AdminPlataforma) {
		aRetirar = a;
		errorRetirar = null;
	}

	function cancelarRetirar() {
		aRetirar = null;
		errorRetirar = null;
	}

	async function confirmarRetirar(motivo: string) {
		if (!aRetirar) return;
		retirando = true;
		errorRetirar = null;
		try {
			const r = await fetch(`/api/${data.ambiente}/superadmins/${encodeURIComponent(aRetirar.guid)}`, {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ motivo })
			});
			if (!r.ok) {
				errorRetirar = await mensajeDe(r, `Error ${r.status} al retirar.`);
				return;
			}
			aRetirar = null;
			await invalidateAll();
		} catch {
			errorRetirar = 'No se pudo contactar a Monitor.';
		} finally {
			retirando = false;
		}
	}

	// ── Retirar una cuenta de organización (las de abajo, Moibe 2026-11-20) ──
	//
	// Al abrir el modal se le pregunta a nexus_back de qué organizaciones es el único administrador activo, para advertirlo en rojo.
	// Si mientras tanto cambió (alguien retiró al otro administrador), nexus_back se niega con 409 y aquí se vuelve a preguntar: la
	// advertencia aparece y quien opera decide otra vez.
	let cuentaARetirar = $state<CuentaCreada | null>(null);
	let detalleCuenta = $state<CuentaOrganizacion | null>(null);
	let cargandoCuenta = $state(false);
	let retirandoCuenta = $state(false);
	let errorCuenta = $state<string | null>(null);

	const urlCuenta = (guid: string) => `/api/${data.ambiente}/cuentas/${encodeURIComponent(guid)}`;

	async function cargarCuenta(c: CuentaCreada) {
		cargandoCuenta = true;
		try {
			const r = await fetch(urlCuenta(c.guid));
			if (cuentaARetirar?.guid !== c.guid) return;
			if (!r.ok) {
				errorCuenta = await mensajeDe(r, `Error ${r.status} al revisar la cuenta.`);
				return;
			}
			detalleCuenta = (await r.json()) as CuentaOrganizacion;
		} catch {
			errorCuenta = 'No se pudo contactar a Monitor.';
		} finally {
			cargandoCuenta = false;
		}
	}

	function pedirRetirarCuenta(c: CuentaCreada) {
		cuentaARetirar = c;
		detalleCuenta = null;
		errorCuenta = null;
		cargarCuenta(c);
	}

	function cancelarRetirarCuenta() {
		cuentaARetirar = null;
		detalleCuenta = null;
		errorCuenta = null;
	}

	async function confirmarRetirarCuenta(motivo: string, dejarSinAdmin: boolean) {
		const c = cuentaARetirar;
		if (!c) return;
		retirandoCuenta = true;
		errorCuenta = null;
		try {
			const r = await fetch(urlCuenta(c.guid), {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ motivo, dejarSinAdmin })
			});
			if (!r.ok) {
				const mensaje = await mensajeDe(r, `Error ${r.status} al retirar.`);
				if (r.status === 409) await cargarCuenta(c);
				errorCuenta = mensaje;
				return;
			}
			cancelarRetirarCuenta();
			await invalidateAll();
		} catch {
			errorCuenta = 'No se pudo contactar a Monitor.';
		} finally {
			retirandoCuenta = false;
		}
	}

	/** Se retiran desde aquí las cuentas de organización que siguen existiendo; un superadmin creado se retira en su propia fila. */
	const sePuedeRetirar = (c: CuentaCreada) => c.estado !== 'retirado' && c.rol !== 'ADMIN_PLATAFORMA';

	// ── Restablecer la contraseña de quien la olvidó (Moibe, 2026-11-26) ──
	//
	// Verla no se puede (nexus_back guarda un hash): se reemplaza por una temporal, que se enseña UNA vez en el modal de accesos. Sirve
	// para un superadmin que ya entró (al pendiente le basta «Regenerar contraseña», que además manda el correo) y para las cuentas de
	// organización de abajo, hayan entrado o no.
	type PorRestablecer = { guid: string; cuenta: boolean; nombre: string | null; apellidos: string | null; email: string };
	let aRestablecer = $state<PorRestablecer | null>(null);
	let restableciendo = $state(false);
	let errorRestablecer = $state<string | null>(null);

	function pedirRestablecer(p: PorRestablecer) {
		aRestablecer = p;
		errorRestablecer = null;
	}

	function cancelarRestablecer() {
		aRestablecer = null;
		errorRestablecer = null;
	}

	async function confirmarRestablecer() {
		const p = aRestablecer;
		if (!p) return;
		restableciendo = true;
		errorRestablecer = null;
		try {
			const base = p.cuenta ? 'cuentas' : 'superadmins';
			const r = await fetch(`/api/${data.ambiente}/${base}/${encodeURIComponent(p.guid)}/restablecer`, { method: 'POST' });
			if (!r.ok) {
				errorRestablecer = await mensajeDe(r, `Error ${r.status} al restablecer la contraseña.`);
				return;
			}
			const d = (await r.json()) as { email: string; contrasenaTemporal: string };
			aRestablecer = null;
			acceso = {
				titulo: 'Contraseña restablecida',
				datos: { administrador: { nombre: p.nombre, apellidos: p.apellidos, email: d.email }, correo: 'no_se_manda', contrasenaTemporal: d.contrasenaTemporal }
			};
			await invalidateAll();
		} catch {
			errorRestablecer = 'No se pudo contactar a Monitor.';
		} finally {
			restableciendo = false;
		}
	}

	/** Las cuentas de organización que se pueden restablecer: las que siguen existiendo y pueden entrar. */
	const sePuedeRestablecer = (c: CuentaCreada) => sePuedeRetirar(c) && c.estado !== 'inactivo' && !!c.email;

	// ── Refresco automático ─────────────────────────────────────────────────
	//
	// Los cambios propios ya se ven solos (cada acción llama a `invalidateAll`).
	// Lo que no se veía es lo que hace OTRA persona: alguien entra por primera
	// vez y aquí seguía diciendo "Pendiente" hasta recargar a mano.
	//
	// Se resuelve con sondeo y no con SSE/WebSocket a propósito: son unas pocas
	// filas que mira quien opera de vez en cuando, y un stream obligaría a que
	// nexus_back publicara eventos — mucho trabajo para lo que se gana.
	const CADA_MS = 15_000;

	/** Mientras hay un modal abierto o una acción en curso NO se refresca: la
	 *  lista cambiaría debajo de las manos de quien opera, y el modal de accesos
	 *  enseña una contraseña que solo se ve una vez. */
	let ocupado = $derived(
		acceso !== null || aRetirar !== null || cuentaARetirar !== null || aRestablecer !== null || creando || retirando || regenerando !== null
	);

	async function refrescar() {
		if (ocupado || document.hidden) return;
		try {
			await invalidateAll();
		} catch {
			// Un sondeo que falla no molesta a quien opera: el siguiente reintenta.
		}
	}

	onMount(() => {
		const timer = setInterval(refrescar, CADA_MS);
		// Al volver a la pestaña se refresca en el acto: es justo cuando más se
		// nota el desfase (estuviste en el correo mientras el otro entraba).
		const alVolver = () => {
			if (!document.hidden) refrescar();
		};
		document.addEventListener('visibilitychange', alVolver);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', alVolver);
		};
	});

	const ETIQUETA_ESTADO: Record<CuentaCreada['estado'], string> = {
		pendiente: 'Pendiente',
		activo: 'Activo',
		inactivo: 'Inactivo',
		retirado: 'Retirado'
	};
	const AYUDA_ESTADO: Record<CuentaCreada['estado'], string> = {
		pendiente: 'Todavía no ha hecho su primer acceso con la contraseña temporal.',
		activo: 'Ya hizo su primer acceso.',
		inactivo: 'La cuenta está desactivada: no puede entrar.',
		retirado: 'La cuenta se retiró; queda aquí porque la creó este superadmin.'
	};

	// ── Desplegable: las cuentas que creó cada superadmin ───────────────────
	//
	// Qué filas están abiertas se guarda por guid, para que el refresco automático no las cierre.
	const abiertos = new SvelteSet<string>();

	function alternar(guid: string) {
		if (abiertos.has(guid)) abiertos.delete(guid);
		else abiertos.add(guid);
	}

	const ETIQUETA_ROL: Record<string, string> = { ADMIN: 'Admin de organización', ADMIN_PLATAFORMA: 'Superadmin' };
	const rolDe = (rol: string | null) => (rol ? (ETIQUETA_ROL[rol] ?? rol) : '—');

	/** Cuántos administradores creó (de organización o de plataforma; otros roles no cuentan). */
	const adminsCreados = (a: { creados?: CuentaCreada[] }) =>
		(a.creados ?? []).filter((c) => c.rol === 'ADMIN' || c.rol === 'ADMIN_PLATAFORMA').length;
</script>

<div class="superadmins">
	<div class="cabecera">
		<h1>Superadmins</h1>
		{#if !data.error}
			<span class="total" data-testid="total-superadmins">{data.administradores.length}</span>
		{/if}
	</div>

	<p class="destino" data-testid="destino">
		{#if data.destino}
			Se crean y se retiran en el nexus_back de <code>{data.destino}</code>.
			<span class="auto">La lista se actualiza sola; no hace falta recargar.</span>
		{:else}
			<span class="sin-destino">Este Monitor no tiene NEXUS_API_URL: no sabe con qué nexus_back hablar.</span>
		{/if}
	</p>

	{#if data.error}
		<p class="error" data-testid="error-lista">{data.error}</p>
	{:else}
		<form class="nuevo" onsubmit={crear} data-testid="formulario-nuevo">
			<div class="cabeza-form">
				<h2>{tipoAlta === 'superadmin' ? 'Nuevo superadmin' : 'Nuevo admin de organización'}</h2>
				<div class="tipo-alta" role="tablist" aria-label="Qué cuenta crear">
					<button type="button" role="tab" aria-selected={tipoAlta === 'superadmin'} class:activa={tipoAlta === 'superadmin'} disabled={creando} onclick={() => elegirTipo('superadmin')} data-testid="alta-superadmin">
						Superadmin
					</button>
					<button type="button" role="tab" aria-selected={tipoAlta === 'organizacion'} class:activa={tipoAlta === 'organizacion'} disabled={creando} onclick={() => elegirTipo('organizacion')} data-testid="alta-organizacion">
						Admin de organización
					</button>
				</div>
			</div>
			<div class="campos">
				<label>
					Nombre
					<input type="text" data-testid="campo-nombre" bind:value={nombre} required maxlength={100} autocomplete="off" disabled={creando} />
				</label>
				<label>
					Apellidos
					<input type="text" data-testid="campo-apellidos" bind:value={apellidos} required maxlength={100} autocomplete="off" disabled={creando} />
				</label>
				<label class="ancho">
					Correo
					<input type="email" data-testid="campo-email" bind:value={email} required maxlength={200} autocomplete="off" disabled={creando} />
				</label>
				{#if tipoAlta === 'organizacion'}
					<label class:ancho={organizacionElegida !== NUEVA}>
						Organización
						<select data-testid="campo-organizacion" bind:value={organizacionElegida} required disabled={creando || cargandoOrgs || organizaciones === null}>
							<option value="" disabled>{cargandoOrgs ? 'Cargando organizaciones…' : 'Elige una organización'}</option>
							{#each organizaciones ?? [] as o (o.guid)}
								<option value={o.guid}>{o.nombre}{o.codigo ? ` · ${o.codigo}` : ''}</option>
							{/each}
							<option value={NUEVA}>＋ Organización nueva…</option>
						</select>
					</label>
					{#if organizacionElegida === NUEVA}
						<label>
							Nombre de la organización nueva
							<input type="text" data-testid="campo-organizacion-nueva" bind:value={nombreOrgNueva} required maxlength={200} autocomplete="off" disabled={creando} />
						</label>
					{/if}
					<label class="ancho">
						A nombre de (saldrá entre las cuentas que creó)
						<select data-testid="campo-a-nombre-de" bind:value={aNombreDe} required disabled={creando || autores.length === 0}>
							{#each autores as a (a.guid)}
								<option value={a.guid}>{a.nombre} {a.apellidos} · {a.email}</option>
							{/each}
						</select>
					</label>
				{/if}
			</div>
			{#if tipoAlta === 'organizacion' && errorOrgs}
				<p class="error" data-testid="error-organizaciones">
					{errorOrgs}
					<button type="button" class="reintentar" onclick={cargarOrganizaciones}>Reintentar</button>
				</p>
			{/if}
			<label class="casilla">
				<input type="checkbox" data-testid="campo-enviar-correo" bind:checked={enviarCorreo} disabled={creando} />
				Mandarle el correo de bienvenida con sus accesos
			</label>
			{#if errorCrear}
				<p class="error" data-testid="error-crear">{errorCrear}</p>
			{/if}
			<div class="acciones-form">
				{#if tipoAlta === 'superadmin'}
					<button type="submit" class="btn-crear" data-testid="crear-superadmin" disabled={creando}>
						{creando ? 'Creando…' : 'Crear superadmin'}
					</button>
				{:else}
					<button type="submit" class="btn-crear" data-testid="crear-admin-organizacion" disabled={creando || autores.length === 0}>
						{creando ? 'Creando…' : organizacionElegida === NUEVA ? 'Crear organización y admin' : 'Crear admin'}
					</button>
				{/if}
			</div>
		</form>

		{#if errorFila}
			<p class="error" data-testid="error-fila">{errorFila}</p>
		{/if}

		{#if data.administradores.length === 0}
			<p class="vacio">Todavía no hay superadmins.</p>
		{:else}
			<div class="tabla-wrap">
				<table class="tabla-superadmins">
					<thead>
						<tr>
							<th class="col-flecha"><span class="sr-only">Desplegar</span></th>
							<th class="col-nombre">Nombre</th>
							<th>Correo</th>
							<th>Estado</th>
							<th>Creado</th>
							<th>Último acceso</th>
							<th>Sesión</th>
							<th>Admins creados</th>
							<th class="col-accion"><span class="sr-only">Acciones</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.administradores as a (a.guid)}
							{@const abierto = abiertos.has(a.guid)}
							<tr class="fila" class:abierta={abierto} data-testid="fila-superadmin" data-email={a.email}>
								<td class="col-flecha">
									<button
										type="button"
										class="flecha"
										class:girada={abierto}
										data-testid="desplegar-superadmin"
										aria-expanded={abierto}
										aria-label={`${abierto ? 'Ocultar' : 'Ver'} las cuentas que creó ${a.nombre} ${a.apellidos}`}
										onclick={() => alternar(a.guid)}
									>
										<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
									</button>
								</td>
								<td class="col-nombre">{a.nombre} {a.apellidos}</td>
								<td><code class="correo">{a.email}</code></td>
								<td>
									<span class="estado {a.estado}" data-testid="estado-superadmin" data-estado={a.estado} title={AYUDA_ESTADO[a.estado]}>
										{ETIQUETA_ESTADO[a.estado]}
									</span>
								</td>
								<td>{a.creadoEn ? formatFecha(a.creadoEn) : '—'}</td>
								<td>{a.ultimoLoginEn ? formatFecha(a.ultimoLoginEn) : '—'}</td>
								<td>
									{#if a.sesionActiva}
										<span class="sesion abierta" data-testid="sesion-superadmin">Abierta</span>
									{:else}
										<span class="sesion">—</span>
									{/if}
								</td>
								<td>
									{#if a.creados === undefined}
										<span class="sesion" title="Este nexus_back todavía no informa quién creó a quién.">—</span>
									{:else if adminsCreados(a) > 0}
										<span class="creados si" data-testid="admins-creados">{adminsCreados(a)}</span>
									{:else}
										<span class="creados" data-testid="admins-creados">Ninguno</span>
									{/if}
								</td>
								<td class="col-accion">
									{#if a.estado === 'pendiente'}
										<button
											type="button"
											class="regenerar"
											data-testid="regenerar-superadmin"
											title="Genera una contraseña temporal nueva; la anterior deja de servir."
											disabled={regenerando === a.guid}
											onclick={() => regenerar(a)}
										>
											{regenerando === a.guid ? 'Regenerando…' : 'Regenerar contraseña'}
										</button>
									{:else if a.estado === 'activo'}
										<button
											type="button"
											class="regenerar"
											data-testid="restablecer-superadmin"
											title="Restablecer su contraseña: la que tiene no se puede ver, se reemplaza por una temporal que verás una vez."
											aria-label={`Restablecer la contraseña de ${a.nombre} ${a.apellidos}`}
											onclick={() => pedirRestablecer({ guid: a.guid, cuenta: false, nombre: a.nombre, apellidos: a.apellidos, email: a.email })}
										>
											Restablecer
										</button>
									{/if}
									<button
										type="button"
										class="retirar"
										data-testid="retirar-superadmin"
										aria-label={`Retirar a ${a.nombre} ${a.apellidos}`}
										onclick={() => pedirRetirar(a)}
									>
										Retirar
									</button>
								</td>
							</tr>
							{#if abierto}
								<tr class="detalle" data-testid="detalle-superadmin">
									<td></td>
									<td colspan="8">
										{#if a.creados === undefined}
											<p class="nota">El nexus_back de este ambiente todavía no informa quién creó a quién; aparecerá cuando tenga la versión nueva.</p>
										{:else if a.creados.length === 0}
											<p class="nota">No ha creado ninguna cuenta.</p>
										{:else}
											{@render tablaCreados(a.creados)}
										{/if}
									</td>
								</tr>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
		{/if}

		{#if data.retirados.length > 0}
			<section class="retirados" data-testid="seccion-retirados" aria-labelledby="titulo-retirados">
				<div class="cabeza-retirados">
					<h2 id="titulo-retirados">Creados por superadmins retirados</h2>
					<p>Retirar a un superadmin no toca las cuentas que dio de alta: siguen en sus organizaciones, y aquí se restablecen o se retiran como las demás.</p>
				</div>
				<div class="tabla-wrap">
					<table class="tabla-superadmins">
						<thead>
							<tr>
								<th class="col-flecha"><span class="sr-only">Desplegar</span></th>
								<th class="col-nombre">Nombre</th>
								<th>Correo</th>
								<th>Estado</th>
								<th>Retirado</th>
								<th>Motivo</th>
								<th>Admins creados</th>
							</tr>
						</thead>
						<tbody>
							{#each data.retirados as r (r.guid)}
								{@const abierto = abiertos.has(r.guid)}
								<tr class="fila" class:abierta={abierto} data-testid="fila-retirado" data-email={r.email}>
									<td class="col-flecha">
										<button
											type="button"
											class="flecha"
											class:girada={abierto}
											data-testid="desplegar-retirado"
											aria-expanded={abierto}
											aria-label={`${abierto ? 'Ocultar' : 'Ver'} las cuentas que creó ${r.nombre} ${r.apellidos}`}
											onclick={() => alternar(r.guid)}
										>
											<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
										</button>
									</td>
									<td class="col-nombre">{r.nombre} {r.apellidos}</td>
									<td><code class="correo">{r.email}</code></td>
									<td>
										<span class="estado retirado" title="Ya no entra. Sale aquí por las cuentas que dio de alta.">Retirado</span>
									</td>
									<td>{r.retiradoEn ? formatFecha(r.retiradoEn) : '—'}</td>
									<td class="motivo">{r.motivo ?? '—'}</td>
									<td>
										{#if adminsCreados(r) > 0}
											<span class="creados si" data-testid="admins-creados-retirado">{adminsCreados(r)}</span>
										{:else}
											<span class="creados" data-testid="admins-creados-retirado">Ninguno</span>
										{/if}
									</td>
								</tr>
								{#if abierto}
									<tr class="detalle" data-testid="detalle-retirado">
										<td></td>
										<td colspan="6">{@render tablaCreados(r.creados)}</td>
									</tr>
								{/if}
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/if}
	{/if}

	{#snippet tablaCreados(creados: CuentaCreada[])}
		<table class="tabla-creados">
			<thead>
				<tr>
					<th>Nombre</th>
					<th>Correo</th>
					<th>Rol</th>
					<th>Organización</th>
					<th>Estado</th>
					<th>Creado</th>
					<th class="col-accion"><span class="sr-only">Acciones</span></th>
				</tr>
			</thead>
			<tbody>
				{#each creados as c (c.guid)}
					<tr data-testid="cuenta-creada" data-email={c.email}>
						<td>{c.nombre ? `${c.nombre} ${c.apellidos ?? ''}` : '—'}</td>
						<td>{#if c.email}<code class="correo">{c.email}</code>{:else}—{/if}</td>
						<td>{rolDe(c.rol)}</td>
						<td>{c.organizacion ? (c.organizacion.nombre ?? 'Ya no existe') : '—'}</td>
						<td>
							<span class="estado {c.estado}" title={AYUDA_ESTADO[c.estado]}>{ETIQUETA_ESTADO[c.estado]}</span>
						</td>
						<td>
							{c.creadoEn ? formatFecha(c.creadoEn) : '—'}
							{#if c.desdeMonitor}
								<span class="desde-monitor" title="Se dio de alta desde Monitor, a nombre de este superadmin.">desde Monitor</span>
							{/if}
						</td>
						<td class="col-accion">
							{#if sePuedeRestablecer(c)}
								<button
									type="button"
									class="regenerar"
									data-testid="restablecer-cuenta"
									title="Restablecer su contraseña: la que tiene no se puede ver, se reemplaza por una temporal que verás una vez."
									aria-label={`Restablecer la contraseña de ${c.nombre ?? c.email}`}
									onclick={() => pedirRestablecer({ guid: c.guid, cuenta: true, nombre: c.nombre, apellidos: c.apellidos, email: c.email ?? '' })}
								>
									Restablecer
								</button>
							{/if}
							{#if sePuedeRetirar(c)}
								<button
									type="button"
									class="retirar"
									data-testid="retirar-cuenta"
									aria-label={`Retirar a ${c.nombre ?? c.email}`}
									onclick={() => pedirRetirarCuenta(c)}
								>
									Retirar
								</button>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/snippet}

	<ModalAcceso titulo={acceso?.titulo ?? ''} acceso={acceso?.datos ?? null} onCerrar={() => (acceso = null)} />

	<ModalRestablecer
		persona={aRestablecer}
		{restableciendo}
		error={errorRestablecer}
		onConfirmar={confirmarRestablecer}
		onCancelar={cancelarRestablecer}
	/>

	<ModalRetirarAdmin admin={aRetirar} {retirando} error={errorRetirar} onConfirmar={confirmarRetirar} onCancelar={cancelarRetirar} />

	<ModalRetirarCuenta
		cuenta={cuentaARetirar}
		detalle={detalleCuenta}
		cargando={cargandoCuenta}
		retirando={retirandoCuenta}
		error={errorCuenta}
		onConfirmar={confirmarRetirarCuenta}
		onCancelar={cancelarRetirarCuenta}
	/>
</div>

<style>
	/* Una columna con aire parejo entre sus bloques (ver procesadores). */
	.superadmins {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.cabecera {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.cabecera h1 {
		margin: 0;
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 2rem;
	}

	.total {
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--muted-foreground);
		background: var(--muted);
		border-radius: var(--radius-sm);
		padding: 0.125rem 0.5rem;
	}

	.cabecera + .destino {
		margin-top: -1.125rem;
	}

	.destino {
		margin: 0;
		font-size: 0.875rem;
		color: var(--muted-foreground);
	}

	.destino .auto {
		color: var(--muted-foreground);
		opacity: 0.8;
	}

	.destino code {
		font-family: var(--font-mono);
		font-size: 0.8rem;
		color: var(--secondary-foreground);
	}

	.sin-destino {
		color: var(--aviso-atencion-texto);
	}

	.error {
		margin: 0;
		font-size: 0.875rem;
		color: var(--aviso-error-texto);
		background: var(--aviso-error-fondo);
		border: 1px solid var(--aviso-error-borde);
		border-radius: var(--radius-lg);
		padding: 0.75rem 1rem;
	}

	.vacio {
		margin: 0;
		font-size: 0.875rem;
		color: var(--muted-foreground);
	}

	/* Dentro del formulario el error va entre los campos y el botón, no en la columna de la página. */
	.nuevo .error {
		margin: 0 0 1rem;
	}

	.nuevo {
		background: var(--card);
		border: 2px solid var(--border);
		border-radius: var(--radius-2xl);
		padding: 1.25rem;
	}

	.cabeza-form {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
		margin-bottom: 1rem;
	}

	.nuevo h2 {
		margin: 0;
		font-size: 0.875rem;
		font-weight: 500;
	}

	/* Qué cuenta crear: el mismo molde que las pestañas de «Datos». */
	.tipo-alta {
		display: inline-flex;
		gap: 0.25rem;
		padding: 0.25rem;
		background: var(--muted);
		border-radius: var(--radius-lg);
	}

	.tipo-alta button {
		height: 1.85rem;
		padding: 0 0.85rem;
		font: inherit;
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--muted-foreground);
		background: none;
		border: none;
		border-radius: var(--radius-md);
		cursor: pointer;
	}

	.tipo-alta button.activa {
		color: var(--foreground);
		background: var(--card);
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
	}

	.tipo-alta button:disabled {
		cursor: not-allowed;
	}

	.reintentar {
		margin-left: 0.5rem;
		font: inherit;
		font-size: 0.8125rem;
		font-weight: 500;
		color: inherit;
		background: none;
		border: none;
		text-decoration: underline;
		cursor: pointer;
	}

	.desde-monitor {
		display: inline-block;
		margin-left: 0.4rem;
		padding: 0.05rem 0.4rem;
		font-size: 0.6875rem;
		color: var(--muted-foreground);
		background: var(--muted);
		border-radius: var(--radius-sm, 0.25rem);
		white-space: nowrap;
	}

	.campos {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.85rem;
		margin-bottom: 1rem;
	}

	.campos label {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}

	.campos .ancho {
		grid-column: 1 / -1;
	}

	.campos input,
	.campos select {
		box-sizing: border-box;
		height: 2.25rem;
		font: inherit;
		font-size: 0.875rem;
		color: var(--foreground);
		background: var(--card);
		border: 1px solid var(--input);
		border-radius: var(--radius-md);
		padding: 0 0.65rem;
		transition:
			border-color 0.15s ease,
			box-shadow 0.15s ease;
	}

	.campos input:focus,
	.campos select:focus {
		outline: none;
		border-color: var(--ring);
		box-shadow: var(--ring-sombra);
	}

	.campos input:disabled,
	.campos select:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.casilla {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.875rem;
		color: var(--foreground);
		margin-bottom: 1rem;
	}

	.casilla input {
		accent-color: var(--primary);
	}

	.acciones-form {
		display: flex;
		justify-content: flex-end;
	}

	.btn-crear {
		height: 2.25rem;
		padding: 0 1rem;
		font: inherit;
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--primary-foreground);
		background: var(--primary);
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		cursor: pointer;
		white-space: nowrap;
		transition: background 0.15s ease;
	}

	.btn-crear:hover:not(:disabled) {
		background: var(--primary-hover);
	}

	.btn-crear:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	/* La tarjeta del listado: la de «Listado de usuarios» de Biblioratum. */
	/* Creados por superadmins retirados (2026-12-18): misma tabla que la de arriba, con su propio título. */
	.retirados {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.cabeza-retirados h2 {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
	}

	.cabeza-retirados p {
		margin: 0.25rem 0 0;
		font-size: 0.875rem;
		color: var(--muted-foreground);
	}

	.motivo {
		max-width: 18rem;
		color: var(--muted-foreground);
	}

	.tabla-wrap {
		overflow-x: auto;
		background: var(--card);
		border: 2px solid var(--border);
		border-radius: var(--radius-2xl);
		padding: 1.25rem;
	}

	.tabla-superadmins {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.875rem;
	}

	.tabla-superadmins thead th {
		text-align: left;
		font-size: 0.75rem;
		font-weight: 400;
		color: var(--muted-foreground);
		white-space: nowrap;
		padding: 0.625rem 1rem 0.625rem 0.5rem;
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
	}

	.fila td {
		padding: 0.75rem 1rem 0.75rem 0.5rem;
		border-bottom: 1px solid var(--border);
		vertical-align: middle;
	}

	.col-nombre {
		font-weight: 500;
		color: var(--foreground);
	}

	.col-flecha {
		width: 1.75rem;
	}

	.fila td.col-flecha {
		padding-right: 0;
	}

	.flecha {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		color: var(--muted-foreground);
		background: none;
		border: none;
		border-radius: var(--radius-sm);
		cursor: pointer;
		transition:
			transform 0.15s ease,
			background 0.15s ease;
	}

	.flecha:hover {
		color: var(--foreground);
		background: var(--muted);
	}

	.flecha.girada {
		transform: rotate(90deg);
	}

	.fila.abierta {
		background: var(--muted-soft);
	}

	.fila.abierta td {
		border-bottom-color: transparent;
	}

	.creados {
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}

	.creados.si {
		display: inline-block;
		font-weight: 500;
		color: var(--primary-strong);
		background: var(--primary-soft);
		border-radius: var(--radius-sm);
		padding: 0.125rem 0.5rem;
	}

	.detalle {
		background: var(--muted-soft);
	}

	.detalle td {
		padding: 0 0.5rem 1rem;
		border-bottom: 1px solid var(--border);
	}

	.detalle .nota {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}

	.tabla-creados {
		width: 100%;
		border-collapse: separate;
		border-spacing: 0;
		font-size: 0.8125rem;
		background: var(--card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		overflow: hidden;
	}

	.tabla-creados th {
		text-align: left;
		font-size: 0.75rem;
		font-weight: 400;
		color: var(--muted-foreground);
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid var(--border);
	}

	.tabla-creados td {
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid var(--border);
	}

	/* Rol, estado y fecha en un renglón: con la columna de «Retirar» se partían («Admin de / organización»). El nombre y la
	   organización sí pueden bajar de renglón, y si aun así no cabe, la tarjeta se desplaza a lo ancho. */
	.tabla-creados td:nth-child(3),
	.tabla-creados td:nth-child(5),
	.tabla-creados td:nth-child(6) {
		white-space: nowrap;
	}

	.tabla-creados tbody tr:last-child td {
		border-bottom: none;
	}

	.col-accion {
		text-align: right;
		white-space: nowrap;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
	}

	.correo {
		font-family: var(--font-mono);
		font-size: 0.8rem;
		color: var(--secondary-foreground);
	}

	/* Insignias: la de «Estatus» de Biblioratum (`rounded-md px-2 py-0.5 text-xs font-medium`). */
	.estado {
		display: inline-block;
		font-size: 0.75rem;
		font-weight: 500;
		border-radius: var(--radius-sm);
		padding: 0.125rem 0.5rem;
		white-space: nowrap;
	}

	.estado.activo {
		color: var(--success);
		background: var(--success-soft);
	}

	.estado.pendiente {
		color: var(--warning);
		background: var(--warning-soft);
	}

	.estado.inactivo {
		color: var(--muted-foreground);
		background: var(--muted);
	}

	.estado.retirado {
		color: var(--muted-foreground);
		background: var(--muted);
		text-decoration: line-through;
	}

	.sesion {
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}

	.sesion.abierta {
		color: var(--success);
		font-weight: 500;
	}

	.regenerar,
	.retirar {
		height: 1.75rem;
		padding: 0 0.65rem;
		font: inherit;
		font-size: 0.75rem;
		font-weight: 500;
		border-radius: var(--radius-md);
		cursor: pointer;
		margin-left: 0.35rem;
		transition: background 0.15s ease;
	}

	.regenerar {
		color: var(--foreground);
		background: var(--card);
		border: 1px solid var(--border);
	}

	.regenerar:hover:not(:disabled) {
		background: var(--muted);
	}

	.regenerar:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	/* El «destructive» de Biblioratum: rojo suave, no relleno. */
	.retirar {
		color: var(--destructive);
		background: var(--destructive-soft);
		border: 1px solid transparent;
	}

	.retirar:hover {
		background: var(--destructive-soft-hover);
	}
</style>
