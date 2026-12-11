import { describe, expect, it, vi } from 'vitest';
import { saveLook } from './look';

function fakeEvent(url = 'https://cold-open.example/welcome') {
	const updateUser = vi.fn(async () => ({ status: true }));
	const set = vi.fn();
	const headers = new Headers({ cookie: 'session=abc' });
	const event = {
		locals: { auth: { api: { updateUser } } },
		request: new Request(url, { headers }),
		cookies: { set },
		url: new URL(url)
	} as unknown as Parameters<typeof saveLook>[0];
	return { event, updateUser, set };
}

describe('saveLook', () => {
	it("saves a look to the writer's account and keeps it on the device for a year", async () => {
		const { event, updateUser, set } = fakeEvent();
		expect(await saveLook(event, 'studio')).toBe(true);
		expect(updateUser).toHaveBeenCalledWith({
			headers: event.request.headers,
			body: { look: 'studio' }
		});
		expect(set).toHaveBeenCalledWith('look', 'studio', {
			path: '/',
			maxAge: 60 * 60 * 24 * 365,
			sameSite: 'lax',
			httpOnly: false,
			secure: true
		});
	});

	it('leaves the cookie un-Secure on plain http, as on a local test server', async () => {
		const { event, set } = fakeEvent('http://127.0.0.1:4173/welcome');
		await saveLook(event, 'studio');
		expect(set.mock.calls[0][2]).toMatchObject({ secure: false });
	});

	it("saves nothing for anything that isn't a look", async () => {
		for (const look of [null, '', 'retired-look', 42]) {
			const { event, updateUser, set } = fakeEvent();
			expect(await saveLook(event, look), String(look)).toBe(false);
			expect(updateUser).not.toHaveBeenCalled();
			expect(set).not.toHaveBeenCalled();
		}
	});
});
