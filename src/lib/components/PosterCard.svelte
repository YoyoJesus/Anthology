<script lang="ts">
	import { servicesNotListed } from '#lib/service-links.ts';
	import { serviceName } from '#lib/streaming-services.ts';
	import type { WorkCard } from '#lib/types.ts';
	import Icon from './Icon.svelte';
	import Poster from './Poster.svelte';
	import SourceTag from './SourceTag.svelte';

	let { work }: { work: WorkCard } = $props();

	const places = $derived([
		...work.sources.map((s) => ({ key: `source-${s.sourceId}`, name: s.sourceName, type: s.sourceType })),
		...servicesNotListed(work.streaming, work.sources).map((id) => ({
			key: id,
			name: serviceName(id),
			type: 'streaming' as const
		}))
	]);
</script>

<a href="/works/{work.id}" class="group block">
	<div class="relative">
		<Poster src={work.posterUrl} title={work.title} />
		<div
			class="absolute inset-0 flex flex-col justify-end gap-1 overflow-hidden rounded-sm bg-paper/95 p-2.5 opacity-0 ring-accent transition-opacity group-hover:opacity-100 group-hover:ring-2 group-focus-visible:opacity-100"
		>
			<p class="line-clamp-4 text-sm leading-tight font-medium">{work.title}</p>
			<p class="text-xs text-muted">{work.year ?? 'Unknown year'} · {work.kind === 'show' ? 'Show' : 'Movie'}</p>
			<div class="mt-1 grid max-h-20 gap-0.5 overflow-hidden">
				{#each places as place (place.key)}<SourceTag name={place.name} type={place.type} />{/each}
			</div>
		</div>
	</div>
	<!-- Touch screens have no hover, so they keep the title in view. -->
	<p class="mt-1.5 hidden truncate text-xs [@media(hover:none)]:block" aria-hidden="true">{work.title}</p>
	{#if work.rating}
		<p class="mt-1 flex items-center gap-1 text-xs text-muted tabular-nums">
			<Icon name="star" class="size-3 text-accent" /><span class="sr-only">Rated</span>{work.rating.toFixed(1)}
		</p>
	{/if}
</a>
