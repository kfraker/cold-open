// Which installed packages ship with the app, for the license check.
//
// npm's own `dev` flag isn't enough: a package another one names as an *optional* peer is marked
// as shipped as soon as it's installed for any reason. Better Auth names SvelteKit, Vitest and
// drizzle-kit as optional peers (it supports many frameworks), so npm counted those development
// tools, and everything under them, as shipped. This walks what really ships instead: the
// project's `dependencies`, then each package's `dependencies`, `optionalDependencies` and
// required peers, never optional peers.

/** The parts of an `npm query` entry this needs. */
export interface InstalledPackage {
	/** Where it's installed, relative to the project, like `node_modules/a/node_modules/b`. The project itself is `''`. */
	location: string;
	dependencies?: Record<string, string>;
	optionalDependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
	peerDependenciesMeta?: Record<string, { optional?: boolean }>;
}

/** The names a package needs at run time: its dependencies and its required peers. */
function needs(p: InstalledPackage): string[] {
	const peers = Object.keys(p.peerDependencies ?? {}).filter(
		(name) => !p.peerDependenciesMeta?.[name]?.optional
	);
	return [
		...Object.keys(p.dependencies ?? {}),
		...Object.keys(p.optionalDependencies ?? {}),
		...peers
	];
}

/**
 * Where `name` resolves from a package at `from`, as Node finds it: the nearest `node_modules`
 * folder going up. Undefined if it isn't installed (an optional dependency for another platform).
 */
function resolve(name: string, from: string, installed: Set<string>): string | undefined {
	let dir = from;
	for (;;) {
		const candidate = dir === '' ? `node_modules/${name}` : `${dir}/node_modules/${name}`;
		if (installed.has(candidate)) return candidate;
		if (dir === '') return undefined;
		const up = dir.lastIndexOf('/node_modules/');
		dir = up === -1 ? '' : dir.slice(0, up);
	}
}

/** The locations of every package that ships with the project, found from its `dependencies`. */
export function shippedLocations(packages: InstalledPackage[]): Set<string> {
	const byLocation = new Map(packages.map((p) => [p.location, p]));
	const installed = new Set(byLocation.keys());
	const project = byLocation.get('');
	if (!project) throw new Error('The list has no entry for the project itself.');
	const shipped = new Set<string>();
	const queue = Object.keys(project.dependencies ?? {}).map((name) => ({ name, from: '' }));
	while (queue.length > 0) {
		const { name, from } = queue.pop()!;
		const location = resolve(name, from, installed);
		if (location === undefined || shipped.has(location)) continue;
		shipped.add(location);
		for (const next of needs(byLocation.get(location)!)) queue.push({ name: next, from: location });
	}
	return shipped;
}
