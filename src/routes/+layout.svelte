<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import Icon from '#lib/components/Icon.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	const onSettings = $derived(page.url.pathname.startsWith('/settings'));
	const onScan = $derived(page.url.pathname.startsWith('/scan'));
	const onLibrary = $derived(page.url.pathname === '/');
	/** A new search keeps the library filters you already picked. */
	const KEPT_FILTERS = ['kind', 'genre', 'rating', 'sort', 'source', 'streaming'];
	const keptFilters = $derived(
		onLibrary
			? KEPT_FILTERS.flatMap((key) => {
					const value = page.url.searchParams.get(key);
					return value ? [[key, value] as const] : [];
				})
			: []
	);
	const searchBy = $derived.by(() => {
		const by = onLibrary ? page.url.searchParams.get('by') : null;
		return by === 'director' ? 'director' : by === 'actor' || by === 'person' ? 'actor' : '';
	});

	/** Search as you type. While the box has focus, the URL never overwrites what is being typed. */
	let query = $state('');
	let focused = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const fromUrl = onLibrary ? (page.url.searchParams.get('q') ?? '') : '';
		if (!focused) query = fromUrl;
	});

	function searchSoon(event: Event & { currentTarget: HTMLInputElement | HTMLSelectElement }) {
		const form = event.currentTarget.form;
		if (!form) return;
		clearTimeout(timer);
		const fields = new FormData(form);
		const byPerson = fields.get('by') === 'actor' || fields.get('by') === 'director';
		const q = String(fields.get('q') ?? '').trim();
		// People searches ask TMDB, so wait for a few letters and a longer pause.
		if (byPerson && q.length > 0 && q.length < 3) return;
		if (!q && !onLibrary) return;
		timer = setTimeout(
			() => {
				const params = new URLSearchParams();
				for (const [key, value] of fields) if (typeof value === 'string' && value.trim()) params.set(key, value.trim());
				if (!q) params.delete('by');
				const search = params.toString();
				const fromElsewhere = !onLibrary;
				goto(search ? `/?${search}` : '/', { reset: false, replace: onLibrary }).then(() => {
					if (fromElsewhere) window.scrollTo(0, 0);
				});
			},
			byPerson ? 600 : 250
		);
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Anthology</title>
</svelte:head>

{#if data.authenticated}
	<header class="border-b border-line">
		<div class="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3 sm:flex-nowrap sm:gap-4 sm:px-6">
			<a href="/" class="font-serif text-xl tracking-tight">Anthology</a>
			<form
				action="/"
				method="get"
				class="order-last flex w-full min-w-0 items-center sm:order-none sm:ml-6 sm:max-w-sm"
				role="search"
			>
				{#each keptFilters as [key, value] (key)}<input type="hidden" name={key} {value} />{/each}
				<label>
					<span class="sr-only">Search by</span>
					<select name="by" class="mr-2 text-base sm:text-sm" value={searchBy} onchange={searchSoon}>
						<option value="">Titles</option>
						<option value="actor">Actors</option>
						<option value="director">Directors</option>
					</select>
				</label>
				<label class="relative w-full min-w-0">
					<span class="sr-only">Search the library</span>
					<Icon name="search" class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
					<input
						type="search"
						name="q"
						bind:value={query}
						oninput={searchSoon}
						onfocus={() => (focused = true)}
						onblur={() => (focused = false)}
						autocomplete="off"
						placeholder="Search"
						class="w-full pl-9 text-base sm:text-sm"
					/>
				</label>
			</form>
			<nav class="ml-auto flex items-center sm:ml-0 sm:gap-1">
				<a href="/scan" class="btn btn-quiet {onScan ? 'text-ink' : ''}" aria-current={onScan ? 'page' : undefined}>
					<Icon name="scan-barcode" />
					<span class="sr-only lg:not-sr-only">Scan</span>
				</a>
				<a
					href="/settings"
					class="btn btn-quiet {onSettings ? 'text-ink' : ''}"
					aria-current={onSettings ? 'page' : undefined}
				>
					<Icon name="settings" />
					<span class="sr-only sm:not-sr-only">Settings</span>
				</a>
				<form method="post" action="/logout">
					<button class="btn btn-quiet" title="Sign out">
						<Icon name="log-out" />
						<span class="sr-only">Sign out</span>
					</button>
				</form>
			</nav>
		</div>
	</header>
{/if}

<main class="mx-auto max-w-7xl px-4 py-6 sm:px-6">
	{@render children()}
</main>
