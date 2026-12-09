import { describe, expect, it } from 'vitest';
import { shippedLocations, type InstalledPackage } from './shipped-packages.ts';

describe('shippedLocations', () => {
	it("doesn't ship a development tool that a shipped package names as an optional peer", () => {
		// Better Auth names SvelteKit as an optional peer. npm then marked SvelteKit, and the Vite
		// and lightningcss under it, as shipped, and the license check failed on lightningcss.
		const packages: InstalledPackage[] = [
			{ location: '', dependencies: { 'better-auth': '1' } },
			{
				location: 'node_modules/better-auth',
				dependencies: { zod: '4' },
				peerDependencies: { '@sveltejs/kit': '3' },
				peerDependenciesMeta: { '@sveltejs/kit': { optional: true } }
			},
			{ location: 'node_modules/zod' },
			{ location: 'node_modules/@sveltejs/kit', dependencies: { vite: '8' } },
			{ location: 'node_modules/vite', dependencies: { lightningcss: '1' } },
			{ location: 'node_modules/lightningcss' }
		];
		expect([...shippedLocations(packages)].sort()).toEqual([
			'node_modules/better-auth',
			'node_modules/zod'
		]);
	});

	it('ships required peers and optional dependencies', () => {
		const packages: InstalledPackage[] = [
			{ location: '', dependencies: { adapter: '1' } },
			{
				location: 'node_modules/adapter',
				optionalDependencies: { native: '1', 'other-platform': '1' },
				peerDependencies: { orm: '1' }
			},
			{ location: 'node_modules/native' },
			{ location: 'node_modules/orm' }
		];
		expect([...shippedLocations(packages)].sort()).toEqual([
			'node_modules/adapter',
			'node_modules/native',
			'node_modules/orm'
		]);
	});

	it('finds nested copies the way Node does, nearest first', () => {
		const packages: InstalledPackage[] = [
			{ location: '', dependencies: { a: '1', b: '1' } },
			{ location: 'node_modules/a', dependencies: { b: '2' } },
			{ location: 'node_modules/a/node_modules/b', dependencies: { c: '1' } },
			{ location: 'node_modules/b' },
			{ location: 'node_modules/c' },
			{ location: 'node_modules/unused' }
		];
		expect([...shippedLocations(packages)].sort()).toEqual([
			'node_modules/a',
			'node_modules/a/node_modules/b',
			'node_modules/b',
			'node_modules/c'
		]);
	});

	it('handles dependency loops', () => {
		const packages: InstalledPackage[] = [
			{ location: '', dependencies: { a: '1' } },
			{ location: 'node_modules/a', dependencies: { b: '1' } },
			{ location: 'node_modules/b', dependencies: { a: '1' } }
		];
		expect(shippedLocations(packages).size).toBe(2);
	});

	it('needs the project itself in the list', () => {
		expect(() => shippedLocations([{ location: 'node_modules/a' }])).toThrow('project itself');
	});
});
