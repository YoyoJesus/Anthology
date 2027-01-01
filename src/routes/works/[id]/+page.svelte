<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import { GENRES } from '#lib/genres.ts';
	import Poster from '#lib/components/Poster.svelte';
	import SourceTag from '#lib/components/SourceTag.svelte';
	import { serviceSearchUrl, servicesNotListed } from '#lib/service-links.ts';
	import { serviceName as nameOf } from '#lib/streaming-services.ts';
	import type { SourceType } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const work = $derived(data.work);
	const info = $derived(data.info);
	const extraServices = $derived(servicesNotListed(work.streaming, work.sources));
	const streams = $derived(work.items.some((item) => item.sourceType === 'streaming') || extraServices.length > 0);
	const genres = $derived(work.genres.map((id) => ({ id, name: GENRES.find((g) => g.id === id)?.name ?? id })));
	const kindLabel = $derived(work.kind === 'show' ? 'Show' : 'Movie');

	/** Coming from the library, "Library" steps back so filters, page and scroll position are kept. */
	let fromLibrary = $state(false);
	afterNavigate(({ from }) => {
		fromLibrary = from?.url.pathname === '/';
	});
	function back(event: MouseEvent) {
		if (!fromLibrary) return;
		event.preventDefault();
		history.back();
	}

	const personHref = (name: string, by: 'actor' | 'director' = 'actor') => `/?${new URLSearchParams({ q: name, by })}`;
	const initials = (name: string) =>
		name
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((part) => part[0])
			.join('');
	const serviceName = nameOf;
	const sourceLabel = (item: (typeof work.items)[number]) =>
		item.sourceType === 'plex' ? 'Plex' : item.sourceType === 'jellyfin' ? 'Jellyfin' : null;

	const itemDetail = (item: (typeof work.items)[number]) => {
		const label = sourceLabel(item);
		return [label && !item.sourceName.includes(label) ? label : null, item.libraryName].filter(Boolean).join(' · ');
	};

	const providerLabels: Record<string, string> = {
		tmdb: 'TMDB',
		imdb: 'IMDb',
		tvdb: 'TVDB',
		musicbrainz: 'MusicBrainz',
		igdb: 'IGDB'
	};
	const ids = $derived.by(() => {
		const merged = new Map<string, string>();
		if (work.tmdbId) merged.set('tmdb', work.tmdbId);
		for (const item of work.items) for (const [k, v] of Object.entries(item.externalIds)) if (v) merged.set(k, v);
		return [...merged];
	});
</script>

<svelte:head><title>{work.title} · Anthology</title></svelte:head>

{#if info?.backdrop}
	<div class="backdrop" aria-hidden="true">
		<img src="/posters/tmdb{info.backdrop}?size=backdrop" alt="" class="size-full object-cover object-top" />
	</div>
{/if}

<article
	class="grid grid-cols-[1fr_7rem] gap-x-5 gap-y-8 md:grid-cols-[13rem_1fr] md:grid-rows-[auto_auto_1fr] md:gap-x-10 lg:grid-cols-[14rem_1fr_17rem] lg:grid-rows-[auto_1fr] {info?.backdrop
		? 'pt-28 md:pt-[min(30vw,24rem)]'
		: 'pt-2 md:pt-6'}"
>
	<header class="min-w-0 md:col-start-2 md:row-start-1">
		<a href="/" class="btn btn-quiet -mt-2 mb-1 -ml-2 text-ink" onclick={back}><Icon name="arrow-left" />Library</a>
		<h1 class="font-serif text-3xl leading-[1.1] tracking-tight text-balance sm:text-5xl">{work.title}</h1>
		<p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
			<span class="tabular-nums">{work.year ?? 'Unknown year'}</span>
			<span>{kindLabel}</span>
			{#if info?.runtime}
				<span class="tabular-nums">{info.runtime} min{work.kind === 'show' ? ' per episode' : ''}</span>
			{/if}
			{#if work.rating}
				<span class="inline-flex items-center gap-1.5 text-ink">
					<Icon name="star" class="size-4 text-accent" />
					<span class="font-medium tabular-nums">{work.rating.toFixed(1)}</span>
					<span class="text-sm text-muted tabular-nums">{work.votes.toLocaleString()} votes</span>
				</span>
			{/if}
		</p>
		{#if info?.directors.length}
			<p class="mt-2 text-muted">
				{work.kind === 'show' ? 'Created by' : 'Directed by'}
				{#each info.directors as name, i (name)}{i ? ', ' : ' '}<a
						href={personHref(name, 'director')}
						class="text-ink underline decoration-line underline-offset-4 hover:decoration-accent"
					>
						{name}
					</a>{/each}
			</p>
		{/if}
	</header>

	<div class="md:col-start-1 md:row-span-3 md:row-start-1 lg:row-span-2">
		<Poster src={work.posterUrl} title={work.title} class="shadow-lg shadow-black/50 md:sticky md:top-6" />
	</div>

	<section
		class="col-span-full md:col-span-1 md:col-start-2 lg:col-start-3 lg:row-span-2 lg:row-start-1"
		aria-labelledby="watch-heading"
	>
		<div class="overflow-hidden rounded-md bg-raised">
			<h2 id="watch-heading" class="px-4 pt-3 pb-2 text-sm font-medium">Where to watch</h2>
			<ul class="divide-y divide-line border-t border-line">
				{#each work.items as item (item.id)}
					<li>
						{#if item.linkUrl}
							<a href={item.linkUrl} target="_blank" rel="noopener noreferrer" class="watch-row group">
								{@render place(item.sourceName, item.sourceType, itemDetail(item), item.title)}
							</a>
						{:else}
							<div class="watch-row">
								{@render place(item.sourceName, item.sourceType, 'In your collection', item.title, false)}
							</div>
						{/if}
					</li>
				{/each}
				{#each extraServices as id (id)}
					<li>
						<a
							href={serviceSearchUrl(id, work.title)}
							target="_blank"
							rel="noopener noreferrer"
							class="watch-row group"
						>
							{@render place(serviceName(id), 'streaming', 'Streaming', work.title)}
						</a>
					</li>
				{/each}
			</ul>
		</div>
		{#if streams}
			<p class="mt-2 text-xs text-faint">
				Service links open the service's search for this title.
				{#if data.watchLink}
					<a
						href={data.watchLink}
						target="_blank"
						rel="noopener noreferrer"
						class="text-muted underline underline-offset-2 hover:text-ink"
					>
						More places to watch
					</a>
				{/if}
			</p>
		{/if}
	</section>

	<div class="col-span-full min-w-0 md:col-span-1 md:col-start-2">
		{#if info?.tagline}<p class="mb-3 font-serif text-xl text-balance text-muted">{info.tagline}</p>{/if}
		{#if info?.overview}<p class="max-w-[65ch] leading-relaxed">{info.overview}</p>{/if}
		{#if genres.length}
			<ul class="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Genres">
				{#each genres as genre (genre.id)}
					<li>
						<a
							href="/?genre={genre.id}"
							class="text-muted underline decoration-line underline-offset-4 hover:text-ink hover:decoration-accent"
						>
							{genre.name}
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		{#if info?.cast.length}
			<section class="mt-10" aria-labelledby="cast-heading">
				<h2 id="cast-heading" class="text-lg font-medium">Cast</h2>
				<ul class="mt-4 grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 xl:grid-cols-6">
					{#each info.cast as person (person.name)}
						<li>
							<a href={personHref(person.name)} class="group block" title="Titles with {person.name}">
								<div
									class="aspect-[4/5] overflow-hidden rounded-sm bg-raised ring-accent transition group-hover:ring-2"
								>
									{#if person.photo}
										<img
											src="/posters/tmdb{person.photo}"
											alt=""
											loading="lazy"
											class="size-full object-cover object-top"
										/>
									{:else}
										<div class="flex size-full items-center justify-center font-serif text-2xl text-faint">
											{initials(person.name)}
										</div>
									{/if}
								</div>
								<p class="mt-2 text-sm leading-snug font-medium group-hover:text-accent">{person.name}</p>
								{#if person.character}
									<p class="mt-0.5 line-clamp-2 text-xs leading-snug text-muted">{person.character}</p>
								{/if}
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if ids.length || work.rating || info || streams}
			<footer class="mt-14 border-t border-line pt-4 text-xs text-faint">
				{#if ids.length}
					<dl class="flex flex-wrap gap-x-5 gap-y-1">
						{#each ids as [provider, value] (provider)}
							<div class="flex gap-1.5">
								<dt>{providerLabels[provider] ?? provider}</dt>
								<dd class="font-mono text-muted">{value}</dd>
							</div>
						{/each}
					</dl>
				{/if}
				{#if work.rating || info || streams}
					<p class="mt-2">
						Details and ratings from TMDB{streams ? '. Streaming data from JustWatch via TMDB' : ''}. This product uses
						the TMDB API but is not endorsed or certified by TMDB.
					</p>
				{/if}
			</footer>
		{/if}
	</div>
</article>

{#snippet place(name: string, type: SourceType, detail: string, listedAs: string, opens = true)}
	<span class="min-w-0 flex-1">
		{#if opens}<span class="sr-only">Open in</span>{/if}
		<SourceTag {name} {type} class="text-sm text-ink" />
		<span class="block truncate pl-3 text-xs text-muted">{detail}</span>
		{#if listedAs !== work.title}
			<span class="block truncate pl-3 text-xs text-faint">Listed as “{listedAs}”</span>
		{/if}
	</span>
	{#if opens}<Icon name="external-link" class="size-4 shrink-0 text-faint group-hover:text-accent" />{/if}
{/snippet}

<style>
	.backdrop {
		position: absolute;
		inset: 0 0 auto;
		z-index: -1;
		margin-inline: auto;
		max-width: 90rem;
		height: clamp(18rem, 56vw, 38rem);
		mask-image:
			linear-gradient(to bottom, rgb(0 0 0 / 0.15) 4rem, #000 9rem, #000 40%, transparent 90%),
			linear-gradient(to right, transparent, #000 12%, #000 88%, transparent);
		mask-composite: intersect;
	}
	.watch-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.625rem 1rem;
	}
	a.watch-row {
		transition: background-color 150ms;
	}
	a.watch-row:hover {
		background-color: var(--color-line);
	}
	a.watch-row:focus-visible {
		outline-offset: -2px;
	}
</style>
