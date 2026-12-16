<script lang="ts">
	// «Conectores» (NEX-661, 2026-12-16): qué APIs de terceros dio de alta cada organización de este ambiente y cómo les va: cuántas llamadas hicieron en los
	// últimos 7 y 30 días, de dónde vinieron, cuántas fallaron y por qué. Es para dar soporte: la credencial no sale de nexus_back, y los parámetros de las
	// llamadas ni se guardan.
	import { formatFecha } from '$lib/procesadores';
	import { duracion, entero, porcentaje } from '$lib/busqueda';
	import { cuentaIncompletaDesde, descripcionDe, origenDe, pistaDeFalla, textoDeFalla, type Cuenta } from '$lib/conectores';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const p = $derived(data.panorama);
	const t = $derived(p?.totales);
	const desde = $derived(p ? cuentaIncompletaDesde(p) : null);
	const llamadas = (n: number) => (n === 1 ? '1 llamada' : `${entero(n)} llamadas`);
	const fallidas = (c: Cuenta) => (c.fallidas === 0 ? 'ninguna falló' : `${c.fallidas === 1 ? '1 falló' : `${entero(c.fallidas)} fallaron`} (${porcentaje(c.fallidas, c.llamadas)})`);
</script>

<div class="conectores">
	<header class="cabecera">
		<h1>Conectores</h1>
		{#if t}
			<span class="total">{t.conectores === 1 ? '1 conector' : `${entero(t.conectores)} conectores`}</span>
		{/if}
	</header>
	<p class="nota">
		Las APIs de terceros que cada organización dio de alta en este ambiente y cómo les va: cuántas llamadas hicieron y cuántas fallaron. La credencial
		no se muestra, y los parámetros de las llamadas no se guardan.
	</p>

	{#if data.error}
		<p class="error" data-testid="error-conectores">{data.error}</p>
	{:else if p && t}
		{#if desde}
			<p class="aviso" data-testid="cuenta-desde">
				Las llamadas se cuentan desde el {desde}. Antes no se guardaban, así que las cifras de 30 días todavía no están completas.
			</p>
		{/if}

		{#if p.organizaciones.length === 0}
			<p class="vacio" data-testid="sin-conectores">Ninguna organización de este ambiente tiene conectores.</p>
		{:else}
			<div class="kpis">
				<div class="kpi">
					<span class="kpi-etq">Conectores</span>
					<strong data-testid="kpi-conectores">{entero(t.conectores)}</strong>
					<span class="kpi-sub">en {t.organizaciones === 1 ? '1 organización' : `${entero(t.organizaciones)} organizaciones`}</span>
				</div>
				<div class="kpi">
					<span class="kpi-etq">Llamadas en 7 días</span>
					<strong data-testid="kpi-7">{entero(t.en7.llamadas)}</strong>
					<span class="kpi-sub" class:baja={t.en7.fallidas > 0}>{t.en7.llamadas ? fallidas(t.en7) : 'sin actividad'}</span>
				</div>
				<div class="kpi">
					<span class="kpi-etq">Llamadas en 30 días</span>
					<strong data-testid="kpi-30">{entero(t.en30.llamadas)}</strong>
					<span class="kpi-sub" class:baja={t.en30.fallidas > 0}>{t.en30.llamadas ? fallidas(t.en30) : 'sin actividad'}</span>
				</div>
			</div>

			{#each p.organizaciones as o (o.guid)}
				<section class="organizacion" data-testid="org-conectores" data-guid={o.guid}>
					<header>
						<h2>{o.nombre ?? 'Sin nombre'}</h2>
						<span class="sub mono">{o.guid}</span>
						<span class="resumen" data-testid="resumen-org">
							{#if o.en30.llamadas}{llamadas(o.en30.llamadas)} en 30 días, {fallidas(o.en30)}{:else}Sin llamadas en 30 días{/if}
						</span>
					</header>
					<div class="tabla-wrap">
						<table class="tabla">
							<thead>
								<tr>
									<th rowspan="2" scope="col">Conector</th>
									<th colspan="2" scope="colgroup" class="grupo">Últimos 7 días</th>
									<th colspan="2" scope="colgroup" class="grupo">Últimos 30 días</th>
									<th rowspan="2" scope="col" class="num">Tiempo promedio</th>
									<th rowspan="2" scope="col">Última llamada</th>
								</tr>
								<tr>
									<th scope="col">Llamadas</th>
									<th scope="col">Fallidas</th>
									<th scope="col">Llamadas</th>
									<th scope="col">Fallidas</th>
								</tr>
							</thead>
							<tbody>
								{#each o.conectores as c (c.id)}
									<tr data-testid="conector" data-id={c.id}>
										<td class="nombre">
											<span class="conector">{c.nombre}</span>
											{#if c.borrado}<span class="chip">Borrado</span>{/if}
											<span class="sub">
												{#each descripcionDe(c) as parte, i (parte)}{i ? ' · ' : ''}<span class="junto">{parte}</span>{/each}
											</span>
										</td>
										<td>{entero(c.en7.llamadas)}</td>
										<td class:mal={c.en7.fallidas > 0}>{entero(c.en7.fallidas)}</td>
										<td>
											{entero(c.en30.llamadas)}
											{#each origenDe(c) as origen (origen)}<span class="sub junto">{origen}</span>{/each}
										</td>
										<td>
											<span class:mal={c.en30.fallidas > 0}>{entero(c.en30.fallidas)}</span>
											{#if c.fallas.length}
												<ul class="fallas" data-testid="fallas">
													{#each c.fallas as f (`${f.motivo}${f.estatus}`)}
														<li><strong>{textoDeFalla(f)}</strong>{f.veces > 1 ? ` (${entero(f.veces)})` : ''}. {pistaDeFalla(f)}</li>
													{/each}
												</ul>
											{/if}
										</td>
										<td class="num">{duracion(c.msPromedio)}</td>
										<td class="fecha">{c.ultimaEn ? formatFecha(c.ultimaEn) : '—'}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			{/each}
		{/if}
	{/if}
</div>

<style>
	.conectores {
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
		border-radius: var(--radius-sm);
		padding: 0.125rem 0.5rem;
		color: var(--muted-foreground);
		background: var(--muted);
	}

	.cabecera + .nota {
		margin-top: -1.125rem;
	}

	.nota {
		margin: 0;
		max-width: 80ch;
		font-size: 0.875rem;
		color: var(--muted-foreground);
	}

	.error,
	.aviso {
		margin: 0;
		font-size: 0.875rem;
		border: 1px solid;
		border-radius: var(--radius-lg);
		padding: 0.75rem 1rem;
	}

	.error {
		color: var(--aviso-error-texto);
		background: var(--aviso-error-fondo);
		border-color: var(--aviso-error-borde);
	}

	.aviso {
		color: var(--muted-foreground);
		background: var(--muted-soft);
		border-color: var(--border);
	}

	.vacio {
		margin: 0;
		font-size: 0.875rem;
		color: var(--muted-foreground);
	}

	.kpis {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 1rem;
	}

	.kpi {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 1rem 1.25rem;
		background: var(--card);
		border: 2px solid var(--border);
		border-radius: var(--radius-2xl);
	}

	.kpi-etq,
	.kpi-sub {
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}

	.kpi strong {
		font-size: 1.75rem;
		font-weight: 600;
		line-height: 1.2;
	}

	.kpi-sub.baja {
		color: var(--destructive);
	}

	.organizacion {
		background: var(--card);
		border: 2px solid var(--border);
		border-radius: var(--radius-2xl);
		padding: 1.25rem;
	}

	.organizacion > header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 0.75rem;
		margin-bottom: 1rem;
	}

	.organizacion h2 {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
	}

	.resumen {
		margin-left: auto;
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}

	.tabla-wrap {
		overflow-x: auto;
	}

	.tabla {
		width: 100%;
		min-width: 52rem;
		border-collapse: collapse;
		font-size: 0.8125rem;
	}

	.tabla th {
		text-align: left;
		vertical-align: bottom;
		font-size: 0.75rem;
		font-weight: 400;
		color: var(--muted-foreground);
		padding: 0.4rem 1rem 0.4rem 0.5rem;
		white-space: nowrap;
	}

	.tabla thead {
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
	}

	.tabla .grupo {
		font-weight: 500;
		color: var(--foreground);
		padding-bottom: 0;
	}

	.tabla td {
		padding: 0.7rem 1rem 0.7rem 0.5rem;
		border-bottom: 1px solid var(--border);
		vertical-align: top;
	}

	.tabla tbody tr:last-child td {
		border-bottom: none;
		padding-bottom: 0.2rem;
	}

	.tabla .num {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.nombre {
		min-width: 14rem;
	}

	.conector {
		font-weight: 500;
	}

	.mal {
		color: var(--destructive);
		font-weight: 600;
	}

	.sub {
		display: block;
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}

	.junto {
		white-space: nowrap;
	}

	.mono {
		font-family: var(--font-mono);
		font-size: 0.6875rem;
	}

	.chip {
		margin-left: 0.35rem;
		font-size: 0.6875rem;
		font-weight: 500;
		color: var(--muted-foreground);
		background: var(--muted);
		border-radius: var(--radius-sm);
		padding: 0.1rem 0.4rem;
	}

	.fallas {
		margin: 0.2rem 0 0;
		padding: 0;
		list-style: none;
		max-width: 46ch;
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--muted-foreground);
	}

	.fallas li + li {
		margin-top: 0.25rem;
	}

	.fallas strong {
		font-weight: 600;
		color: var(--foreground);
	}

	.fecha {
		white-space: nowrap;
		color: var(--muted-foreground);
	}

	@media (max-width: 900px) {
		.kpis {
			grid-template-columns: 1fr;
		}

		.resumen {
			margin-left: 0;
			flex-basis: 100%;
		}
	}
</style>
