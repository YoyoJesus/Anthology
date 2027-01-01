import type { InStatement } from '@libsql/client';
import type { ExternalIds, MediaKind } from '#lib/types.ts';
import { all, run, writeBatch, type DB } from './db';
import type { Library, RawItem, SourceAdapter } from './adapters/types';
import { idsConflict, matchKey, normalizeTitle, parseIds } from './matcher';
import { metadataStatements, type WorkMetadata } from './metadata';

interface WorkEntry {
	id: number;
	kind: MediaKind;
	title: string;
	year: number | null;
	ids: ExternalIds;
}

const titleKey = (kind: MediaKind, title: string) => `${kind}|${normalizeTitle(title)}`;
const idKey = (kind: MediaKind, provider: string, value: string) => `${kind}|${provider}|${value}`;

/**
 * In-memory view of works used to match a whole sync without a query per item.
 * Changes are collected as statements and written in one batch.
 */
export class WorkIndex {
	private byTitle = new Map<string, WorkEntry[]>();
	private byExternalId = new Map<string, number>();
	private byId = new Map<number, WorkEntry>();
	readonly statements: InStatement[] = [];
	/** Works inserted during this sync, for the search index. */
	readonly created: { id: number; title: string }[] = [];

	private constructor(private nextId: number) {}

	static async load(db: DB): Promise<WorkIndex> {
		const works = await all<{
			id: number;
			kind: MediaKind;
			title: string;
			year: number | null;
			external_ids_json: string;
		}>(db, 'SELECT id, kind, title, year, external_ids_json FROM works');
		const externalIds = await all<{ kind: MediaKind; provider: string; value: string; work_id: number }>(
			db,
			'SELECT kind, provider, value, work_id FROM work_external_ids'
		);
		const index = new WorkIndex(works.reduce((max, w) => Math.max(max, Number(w.id)), 0) + 1);
		for (const w of works) {
			index.add({
				id: Number(w.id),
				kind: w.kind,
				title: w.title,
				year: w.year === null ? null : Number(w.year),
				ids: parseIds(w.external_ids_json)
			});
		}
		for (const row of externalIds)
			index.byExternalId.set(idKey(row.kind, row.provider, row.value), Number(row.work_id));
		return index;
	}

	private add(entry: WorkEntry): void {
		this.byId.set(entry.id, entry);
		const key = titleKey(entry.kind, entry.title);
		this.byTitle.set(key, [...(this.byTitle.get(key) ?? []), entry]);
	}

	/** Manual override, then external IDs, then title + year, then a unique title when one side has no year. */
	resolve(raw: RawItem, overrideWorkId?: number): number {
		if (overrideWorkId !== undefined && this.byId.has(overrideWorkId)) return overrideWorkId;

		for (const [provider, value] of Object.entries(raw.externalIds)) {
			const id = value ? this.byExternalId.get(idKey(raw.kind, provider, value)) : undefined;
			if (id !== undefined) return this.attach(id, raw.externalIds);
		}

		const sameTitle = (this.byTitle.get(titleKey(raw.kind, raw.title)) ?? []).filter(
			(work) => !idsConflict(work.ids, raw.externalIds)
		);
		const exact = sameTitle.find((work) => work.year === raw.year);
		if (exact) return this.attach(exact.id, raw.externalIds);

		const loose = raw.year === null ? sameTitle : sameTitle.filter((work) => work.year === null);
		if (loose.length === 1) {
			const work = loose[0];
			if (raw.year !== null) {
				work.year = raw.year;
				this.statements.push({
					sql: 'UPDATE works SET year = ?, match_key = ? WHERE id = ?',
					args: [raw.year, matchKey(work.kind, work.title, raw.year), work.id]
				});
			}
			return this.attach(work.id, raw.externalIds);
		}

		const work: WorkEntry = { id: this.nextId++, kind: raw.kind, title: raw.title, year: raw.year, ids: {} };
		this.add(work);
		this.created.push({ id: work.id, title: work.title });
		this.statements.push({
			sql: 'INSERT INTO works (id, title, year, kind, match_key, external_ids_json) VALUES (?, ?, ?, ?, ?, ?)',
			args: [work.id, raw.title, raw.year, raw.kind, matchKey(raw.kind, raw.title, raw.year), '{}']
		});
		return this.attach(work.id, raw.externalIds);
	}

	private attach(workId: number, ids: ExternalIds): number {
		const work = this.byId.get(workId);
		if (!work) return workId;
		let changed = false;
		for (const [provider, value] of Object.entries(ids)) {
			if (!value) continue;
			const key = idKey(work.kind, provider, value);
			if (!this.byExternalId.has(key)) {
				this.byExternalId.set(key, workId);
				this.statements.push({
					sql: 'INSERT OR IGNORE INTO work_external_ids (kind, provider, value, work_id) VALUES (?, ?, ?, ?)',
					args: [work.kind, provider, value, workId]
				});
			}
			const p = provider as keyof ExternalIds;
			if (!work.ids[p]) {
				work.ids[p] = value;
				changed = true;
			}
		}
		if (changed) {
			this.statements.push({
				sql: 'UPDATE works SET external_ids_json = ? WHERE id = ?',
				args: [JSON.stringify(work.ids), workId]
			});
		}
		return workId;
	}
}

async function upsertLibraries(db: DB, sourceId: number, libraries: Library[]): Promise<Map<string, number>> {
	await writeBatch(
		db,
		libraries.map((lib) => ({
			sql: `INSERT INTO libraries (source_id, remote_id, name, kind) VALUES (?, ?, ?, ?)
				ON CONFLICT(source_id, remote_id) DO UPDATE SET name = excluded.name, kind = excluded.kind
				WHERE libraries.name IS NOT excluded.name OR libraries.kind IS NOT excluded.kind`,
			args: [sourceId, lib.remoteId, lib.name, lib.kind]
		}))
	);
	const rows = await all<{ id: number; remote_id: string }>(
		db,
		'SELECT id, remote_id FROM libraries WHERE source_id = ?',
		[sourceId]
	);
	const byRemote = new Map(rows.map((row) => [row.remote_id, Number(row.id)]));
	const ids = new Map<string, number>();
	for (const lib of libraries) ids.set(lib.remoteId, byRemote.get(lib.remoteId)!);
	const keep = [...ids.values()];
	const notIn = keep.length ? `AND id NOT IN (${keep.map(() => '?').join(',')})` : '';
	await writeBatch(db, [
		{
			sql: `DELETE FROM items WHERE library_id IN (SELECT id FROM libraries WHERE source_id = ? ${notIn})`,
			args: [sourceId, ...keep]
		},
		{ sql: `DELETE FROM libraries WHERE source_id = ? ${notIn}`, args: [sourceId, ...keep] }
	]);
	return ids;
}

const POSTER_SQL =
	'SELECT i.id FROM items i WHERE i.work_id = works.id AND i.poster_url IS NOT NULL ORDER BY i.id LIMIT 1';

export interface SyncResult {
	libraries: number;
	items: number;
}

const UPSERT_ITEM = `INSERT INTO items (library_id, remote_id, work_id, title, year, kind, external_ids_json, link_url, poster_url, added_at, updated_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	ON CONFLICT(library_id, remote_id) DO UPDATE SET
		work_id = excluded.work_id, title = excluded.title, year = excluded.year, kind = excluded.kind,
		external_ids_json = excluded.external_ids_json, link_url = excluded.link_url, poster_url = excluded.poster_url,
		added_at = excluded.added_at, updated_at = excluded.updated_at`;

const IN_CHUNK = 500;

/** One statement per chunk of IDs, with `(?, ?, ...)` substituted for `$IN`. */
function forIds(sql: string, ids: number[]): InStatement[] {
	const statements: InStatement[] = [];
	for (let i = 0; i < ids.length; i += IN_CHUNK) {
		const part = ids.slice(i, i + IN_CHUNK);
		statements.push({ sql: sql.replaceAll('$IN', `(${part.map(() => '?').join(',')})`), args: part });
	}
	return statements;
}

/** Removes works and everything hanging off them. Callers pass works that no longer have items. */
export function deleteWorkStatements(ids: number[]): InStatement[] {
	return [
		...[
			'overrides',
			'work_external_ids',
			'work_availability',
			'availability_checks',
			'work_posters',
			'work_ratings',
			'work_genres'
		].flatMap((table) => forIds(`DELETE FROM ${table} WHERE work_id IN $IN`, ids)),
		...forIds('DELETE FROM works_fts WHERE rowid IN $IN', ids),
		...forIds('DELETE FROM works WHERE id IN $IN', ids)
	];
}

interface ExistingItem {
	id: number;
	workId: number;
	signature: string;
}

const signature = (values: unknown[]) => JSON.stringify(values.map((v) => v ?? null));

/**
 * Full sync: every item seen this run is kept, everything else from this source is removed.
 * Turso bills rows read and written, so unchanged items are skipped and cleanup only touches the works this sync
 * affected. A sync where nothing changed reads this source's items once and writes one row.
 */
export async function syncSource(db: DB, sourceId: number, adapter: SourceAdapter): Promise<SyncResult> {
	try {
		const existing = new Map<string, ExistingItem>();
		for (const row of await all<Record<string, unknown>>(
			db,
			`SELECT i.id, i.library_id, i.remote_id, i.work_id, i.title, i.year, i.kind, i.external_ids_json, i.link_url,
				i.poster_url, i.added_at, i.updated_at
			FROM items i JOIN libraries l ON l.id = i.library_id WHERE l.source_id = ?`,
			[sourceId]
		)) {
			existing.set(`${row.library_id}|${row.remote_id}`, {
				id: Number(row.id),
				workId: Number(row.work_id),
				signature: signature([
					row.title,
					row.year === null ? null : Number(row.year),
					row.kind,
					row.external_ids_json,
					row.link_url,
					row.poster_url,
					row.added_at,
					row.updated_at
				])
			});
		}

		const libraries = await adapter.listLibraries();
		const libraryIds = await upsertLibraries(db, sourceId, libraries);

		const overrides = new Map<string, number>();
		for (const row of await all<{ library_id: number; remote_id: string; work_id: number }>(
			db,
			`SELECT i.library_id, i.remote_id, o.work_id FROM overrides o JOIN items i ON i.id = o.item_id
			JOIN libraries l ON l.id = i.library_id WHERE l.source_id = ?`,
			[sourceId]
		)) {
			overrides.set(`${row.library_id}|${row.remote_id}`, Number(row.work_id));
		}

		let count = 0;
		const seen = new Set<string>();
		const pending: { key: string; libraryId: number; raw: RawItem; link: string }[] = [];
		for (const library of libraries) {
			const libraryId = libraryIds.get(library.remoteId)!;
			for await (const raw of adapter.fetchItems(library)) {
				count++;
				const key = `${libraryId}|${raw.remoteId}`;
				if (seen.has(key)) continue;
				seen.add(key);
				const link = adapter.buildLink(raw);
				const prev = existing.get(key);
				const override = overrides.get(key);
				const unchanged =
					prev &&
					(override === undefined || override === prev.workId) &&
					prev.signature ===
						signature([
							raw.title,
							raw.year,
							raw.kind,
							JSON.stringify(raw.externalIds),
							link,
							raw.posterRef,
							raw.addedAt,
							raw.updatedAt
						]);
				if (!unchanged) pending.push({ key, libraryId, raw, link });
			}
		}

		let statements: InStatement[] = [];
		/** Works that may have lost their last item. */
		const candidates = new Set<number>();
		/** Works whose canonical poster may have changed. */
		const touched = new Set<number>();
		let created: { id: number; title: string }[] = [];
		if (pending.length) {
			const index = await WorkIndex.load(db);
			const metadata: WorkMetadata[] = [];
			const upserts: InStatement[] = [];
			for (const { key, libraryId, raw, link } of pending) {
				const workId = index.resolve(raw, overrides.get(key));
				const prev = existing.get(key);
				if (prev && prev.workId !== workId) candidates.add(prev.workId);
				touched.add(workId);
				upserts.push({
					sql: UPSERT_ITEM,
					args: [
						libraryId,
						raw.remoteId,
						workId,
						raw.title,
						raw.year,
						raw.kind,
						JSON.stringify(raw.externalIds),
						link,
						raw.posterRef,
						raw.addedAt,
						raw.updatedAt
					]
				});
				if (raw.rating || raw.genres?.length)
					metadata.push({
						workId,
						rating: raw.rating?.average ?? null,
						votes: raw.rating?.votes ?? 0,
						genres: raw.genres ?? []
					});
			}
			// Not push(...): each spread argument uses stack, and a large catalogue overflows it.
			statements = [...index.statements, ...upserts, ...metadataStatements(metadata)];
			created = index.created;
		}

		const removed: number[] = [];
		for (const [key, item] of existing) {
			if (seen.has(key)) continue;
			removed.push(item.id);
			candidates.add(item.workId);
		}
		statements.push(
			...forIds('DELETE FROM overrides WHERE item_id IN $IN', removed),
			...forIds('DELETE FROM items WHERE id IN $IN', removed)
		);
		await writeBatch(db, statements);

		const orphans: number[] = [];
		for (const statement of forIds(
			'SELECT id FROM works WHERE id IN $IN AND NOT EXISTS (SELECT 1 FROM items WHERE items.work_id = works.id)',
			[...candidates]
		)) {
			for (const row of (await db.execute(statement)).rows) orphans.push(Number(row.id));
		}
		for (const id of candidates) touched.add(id);
		const orphanSet = new Set(orphans);

		const searchRows = created.map((w) => [w.id, w.title]);
		const fts: InStatement[] = [];
		for (let i = 0; i < searchRows.length; i += IN_CHUNK) {
			const part = searchRows.slice(i, i + IN_CHUNK);
			fts.push({
				sql: `INSERT INTO works_fts (rowid, title) VALUES ${part.map(() => '(?, ?)').join(', ')}`,
				args: part.flat()
			});
		}

		await writeBatch(db, [
			...deleteWorkStatements(orphans),
			...fts,
			...forIds(
				`UPDATE works SET canonical_poster = (${POSTER_SQL}) WHERE id IN $IN AND canonical_poster IS NOT (${POSTER_SQL})`,
				[...touched].filter((id) => !orphanSet.has(id))
			),
			{
				sql: "UPDATE sources SET last_sync_at = datetime('now'), last_sync_error = NULL WHERE id = ?",
				args: [sourceId]
			}
		]);
		return { libraries: libraries.length, items: count };
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Sync failed';
		await run(db, 'UPDATE sources SET last_sync_error = ? WHERE id = ?', [message, sourceId]).catch(() => undefined);
		throw err;
	}
}
