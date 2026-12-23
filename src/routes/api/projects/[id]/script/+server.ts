import { error, json } from '@sveltejs/kit';
import { MAX_SCRIPT_SIZE, MAX_STEPS } from '#lib/editor/script-doc.ts';
import { z } from 'zod';
import type { RequestHandler } from './$types';

// Saving a project's script (story 2.6): the editor sends its changes here, built on the version
// of the script it has. The answer says they're saved, or which changes another editor saved first
// (both 200: they're the usual course of saving), or that the editor is too far behind. Signed
// out, the answer is 401 (hooks.server.ts), so the editor can ask the writer to sign in again.
// Access goes through the access module, so a project that isn't the writer's is "not found".
//
// GET gives the script as it is now, for a tab taking it over from another (one tab edits a
// script at a time), which saved its changes just before, and for an editor catching up after a
// long time offline, whose changes were built on a version the server no longer keeps the changes
// after (story 2.7).

const Save = z.object({
	version: z.int().min(0),
	clientID: z.string().min(1).max(64),
	steps: z.array(z.unknown()),
	// Story 2.7: changes merged with others' save a snapshot first, with what the merge lost. As much
	// as a long script's worth of text, in as many pieces as a save has steps.
	snapshot: z
		.object({ lost: z.array(z.string().max(MAX_SCRIPT_SIZE)).max(MAX_STEPS) })
		.refine((s) => s.lost.reduce((total, piece) => total + piece.length, 0) <= MAX_SCRIPT_SIZE)
		.optional()
});

export const POST: RequestHandler = async ({ locals, params, request }) => {
	// JSON only. A form from another site can't send it, and the browser asks this site before
	// letting another site's code send it, which this site never allows (threat T5).
	if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
		error(415, 'A save is sent as JSON.');
	const save = Save.safeParse(await request.json().catch(() => undefined));
	if (!save.success) error(400, 'That isn’t a save.');
	return json(await locals.projects!.saveScript(params.id, save.data));
};

export const GET: RequestHandler = async ({ locals, params }) =>
	json((await locals.projects!.openScript(params.id)).script);
