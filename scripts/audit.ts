// Fails on any high or critical advisory from `npm audit`, except one accepted for a fixed time.
//
//   node scripts/audit.ts
//
// An exception is for an advisory whose fix is under 14 days old (.npmrc's min-release-age) and
// that can't affect Cold Open. Each is logged in docs/decisions.md with its end date. Once the
// date passes it fails again, so it can't be forgotten. Moderate and low findings never fail.
import { execSync } from 'node:child_process';

const ACCEPTED: Record<string, { until: string; why: string }> = {
	'cross-spawn': {
		until: '2026-12-12',
		why: 'ESLint only (dev); Windows batch-file injection. Fix 7.1.1 is from 2026-11-28.'
	},
	tar: {
		until: '2026-12-12',
		why: "Vercel's build tracer only (dev); it never extracts archives. Fix 8.0.2 is from 2026-11-28."
	}
};

interface Advisory {
	name: string;
	severity: string;
	title: string;
	url: string;
}
interface Audit {
	vulnerabilities: Record<string, { via: (string | Advisory)[] }>;
}

// npm exits non-zero when it finds anything, so read its output rather than its exit code. If it
// prints no report (a network error, say), parsing fails and so does this check.
function auditReport(): string {
	try {
		return execSync('npm audit --json', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
	} catch (error) {
		return (error as { stdout: string }).stdout;
	}
}
const audit: Audit = JSON.parse(auditReport());
const today = new Date().toISOString().slice(0, 10);

const advisories = new Map<string, Advisory>();
for (const { via } of Object.values(audit.vulnerabilities)) {
	for (const advisory of via) {
		if (typeof advisory === 'object' && ['high', 'critical'].includes(advisory.severity))
			advisories.set(advisory.url, advisory);
	}
}

let failed = 0;
for (const advisory of advisories.values()) {
	const exception = ACCEPTED[advisory.name];
	const accepted = exception !== undefined && today <= exception.until;
	if (!accepted) failed++;
	const label = accepted ? `accepted until ${exception.until}` : 'FAIL';
	console.log(
		`${label}: ${advisory.name} (${advisory.severity}) ${advisory.title} ${advisory.url}`
	);
}
for (const [name, { until, why }] of Object.entries(ACCEPTED)) {
	if (today <= until) console.log(`Exception for ${name} until ${until}: ${why}`);
}

if (failed > 0) {
	console.error(`\n${failed} high or critical advisories. Fix them, or see docs/decisions.md.`);
	process.exit(1);
}
console.log(
	`\nNo high or critical advisories beyond the accepted ones (${advisories.size} found).`
);
