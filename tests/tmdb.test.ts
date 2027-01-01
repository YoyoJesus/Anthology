import { describe, expect, it, vi } from 'vitest';
import { fetchTmdbPoster } from '../src/lib/server/adapters/streaming';
import { fetchTitleInfo } from '../src/lib/server/tmdb';

const respond = (body: object) => vi.fn<typeof fetch>(async () => Response.json(body));

describe('title artwork', () => {
	it('returns the backdrop and tagline', async () => {
		const info = await fetchTitleInfo(
			'movie',
			'1',
			'token',
			respond({ tagline: ' A line. ', backdrop_path: '/wide.jpg' })
		);
		expect(info).toMatchObject({ tagline: 'A line.', backdrop: '/wide.jpg' });
	});

	it('drops missing or unexpected backdrop paths', async () => {
		expect((await fetchTitleInfo('movie', '1', 'token', respond({}))).backdrop).toBeNull();
		const odd = respond({ backdrop_path: '/../elsewhere?x=.jpg' });
		expect((await fetchTitleInfo('movie', '1', 'token', odd)).backdrop).toBeNull();
	});

	it('requests a wider image for backdrops than for posters', async () => {
		const fetchFn = respond({});
		await fetchTmdbPoster('/a.jpg', fetchFn);
		await fetchTmdbPoster('/a.jpg', fetchFn, 'backdrop');
		expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([
			'https://image.tmdb.org/t/p/w342/a.jpg',
			'https://image.tmdb.org/t/p/w1280/a.jpg'
		]);
	});
});
