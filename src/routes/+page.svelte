<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import PosterCard from '#lib/components/PosterCard.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const kinds = [
		{ value: '', label: 'All' },
		{ value: 'movie', label: 'Movies' },
		{ value: 'show', label: 'Shows' }
	];

	function submit(event: Event & { currentTarget: HTMLSelectElement }) {
		event.currentTarget.form?.requestSubmit();
	}

	const heading = $derived(
		data.filters.by
			? data.person
				? data.filters.by === 'director'
					? `Directed or created by ${data.person}`
					: `Titles with ${data.person}`
				: `No one found for “${data.filters.q}”`
			: data.filters.q
				? `Results for “${data.filters.q}”`
				: 'Library'
	);

	const filtered = $derived(
		Boolean(data.filters.genre || data.filters.rating || data.filters.source || data.filters.streaming)
	);

	function href(changes: Record<string, string | number>): string {
		const params = new URLSearchParams();
		const merged = { ...data.filters, page: '', ...changes };
		for (const [key, value] of Object.entries(merged)) if (value !== '' && value !== 1) params.set(key, String(value));
		const query = params.toString();
		return query ? `/?${query}` : '/';
	}
</script>

<svelte:head><title>{data.filters.q ? `${data.filters.q} · ` : ''}Anthology</title></svelte:head>

<div class="flex flex-wrap items-baseline gap-x-3">
	<h1 class="font-serif text-3xl tracking-tight">{heading}</h1>
	<p class="text-sm text-muted tabular-nums">
		{data.total.toLocaleString()}
		{data.total === 1 ? 'title' : 'titles'}
	</p>
</div>

<div class="mt-3 flex flex-wrap items-center justify-between gap-x-6 border-y border-line py-1">
	<nav class="-ml-2 flex text-sm" aria-label="Media kind">
		{#each kinds as kind (kind.value)}
			<a
				href={href({ kind: kind.value })}
				class="px-2 py-1.5 {data.filters.kind === kind.value ? 'font-medium text-ink' : 'text-muted hover:text-ink'}"
				aria-current={data.filters.kind === kind.value ? 'true' : undefined}
			>
				{kind.label}
			</a>
		{/each}
	</nav>
	<form method="get" action="/" class="-ml-1 flex flex-wrap items-center gap-x-3">
		{#if data.filters.q}<input type="hidden" name="q" value={data.filters.q} />{/if}
		{#if data.filters.by}<input type="hidden" name="by" value={data.filters.by} />{/if}
		{#if data.filters.kind}<input type="hidden" name="kind" value={data.filters.kind} />{/if}
		<label>
			<span class="sr-only">Sort</span>
			<select name="sort" class="filter {data.filters.sort ? 'filter-on' : ''}" onchange={submit}>
				<option value="" selected={data.filters.sort === ''}>Top rated</option>
				<option value="newest" selected={data.filters.sort === 'newest'}>Newest</option>
				<option value="title" selected={data.filters.sort === 'title'}>Title</option>
			</select>
		</label>
		<label>
			<span class="sr-only">Genre</span>
			<select name="genre" class="filter {data.filters.genre ? 'filter-on' : ''}" onchange={submit}>
				<option value="" selected={data.filters.genre === ''}>All genres</option>
				{#each data.genres as genre (genre.id)}
					<option value={genre.id} selected={data.filters.genre === genre.id}>{genre.name}</option>
				{/each}
			</select>
		</label>
		<label>
			<span class="sr-only">Minimum rating</span>
			<select name="rating" class="filter {data.filters.rating ? 'filter-on' : ''}" onchange={submit}>
				<option value="" selected={data.filters.rating === ''}>Any rating</option>
				{#each data.ratings as rating (rating)}
					<option value={rating} selected={data.filters.rating === rating}>{rating}+ rated</option>
				{/each}
			</select>
		</label>
		{#if data.sources.length > 1}
			<label>
				<span class="sr-only">Source</span>
				<select name="source" class="filter {data.filters.source ? 'filter-on' : ''}" onchange={submit}>
					<option value="" selected={data.filters.source === ''}>All sources</option>
					{#each data.sources as source (source.id)}
						<option value={source.id} selected={data.filters.source === source.id}>{source.name}</option>
					{/each}
				</select>
			</label>
		{:else if data.filters.source}
			<input type="hidden" name="source" value={data.filters.source} />
		{/if}
		{#if data.streamingServices.length}
			<label>
				<span class="sr-only">Streaming</span>
				<select name="streaming" class="filter {data.filters.streaming ? 'filter-on' : ''}" onchange={submit}>
					<option value="" selected={data.filters.streaming === ''}>Any availability</option>
					<option value="any" selected={data.filters.streaming === 'any'}>On my services</option>
					{#each data.streamingServices as service (service.id)}
						<option value={service.id} selected={data.filters.streaming === service.id}>On {service.name}</option>
					{/each}
				</select>
			</label>
		{/if}
		{#if filtered}
			<a
				href={href({ genre: '', rating: '', source: '', streaming: '' })}
				class="px-1 py-1.5 text-sm text-ink underline decoration-line underline-offset-4 hover:decoration-accent"
			>
				Clear filters
			</a>
		{/if}
		<noscript><button class="btn">Apply</button></noscript>
	</form>
</div>

{#if data.personError}
	<p class="mt-4 flex items-center gap-1.5 text-sm text-danger" role="alert">
		<Icon name="circle-alert" />{data.personError}
	</p>
{/if}

{#if data.works.length}
	<ul class="mt-5 grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-5 sm:gap-x-3 sm:gap-y-4 lg:grid-cols-8">
		{#each data.works as work (work.id)}
			<li><PosterCard {work} /></li>
		{/each}
	</ul>

	{#if data.pageCount > 1}
		<nav class="mt-10 flex items-center justify-center gap-4 text-sm" aria-label="Pagination">
			{#if data.page > 1}<a class="btn" href={href({ page: data.page - 1 })}>Previous</a>{/if}
			<span class="text-muted">Page {data.page} of {data.pageCount}</span>
			{#if data.page < data.pageCount}<a class="btn" href={href({ page: data.page + 1 })}>Next</a>{/if}
		</nav>
	{/if}
{:else}
	<div class="mt-16 max-w-md">
		{#if !data.sources.length}
			<p class="text-lg">No sources yet.</p>
			<p class="mt-1 text-muted">Add a Plex or Jellyfin server and run a sync to fill the library.</p>
			<a href="/settings" class="btn btn-primary mt-4">Add a source</a>
		{:else if data.filters.q}
			<p class="text-lg">Nothing matches “{data.filters.q}”.</p>
			<a href={href({ q: '' })} class="mt-2 inline-block text-sm text-accent hover:underline">Clear search</a>
		{:else if data.sources.every((s) => s.itemCount === 0)}
			<p class="text-lg">Nothing synced yet.</p>
			<p class="mt-1 text-muted">Run a sync from Settings to pull in your libraries.</p>
			<a href="/settings" class="btn mt-4">Open settings</a>
		{:else}
			<p class="text-lg">No titles match these filters.</p>
			<a href="/" class="mt-2 inline-block text-sm text-accent hover:underline">Reset filters</a>
		{/if}
	</div>
{/if}
