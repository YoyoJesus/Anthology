<script lang="ts">
	import type { SourceType } from '#lib/types.ts';

	let {
		name,
		type,
		class: className = 'text-xs text-muted'
	}: { name: string; type: SourceType; class?: string } = $props();

	const dot: Record<SourceType, string> = {
		plex: 'bg-src-plex',
		jellyfin: 'bg-src-jellyfin',
		navidrome: 'bg-src-navidrome',
		kodi: 'bg-src-kodi',
		roms: 'bg-src-roms',
		collection: 'bg-src-collection',
		streaming: 'bg-src-streaming',
		mock: 'bg-src-mock'
	};
</script>

<span class="inline-flex items-center gap-1.5 {className}">
	<span class="size-1.5 shrink-0 rounded-full {dot[type]}"></span>
	<span class="truncate">{name}</span>
</span>
