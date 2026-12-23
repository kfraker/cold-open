// Project access (story 1.4; threat T1 in docs/security.md). Every read or change of a project goes
// through here, as the signed-in writer. Only this file imports the project tables
// (db/project-tables.ts), and a test fails if any other file does or names them in SQL
// (projects.spec.ts).
//
// The rules:
// - A project has one owner and at most one co-writer.
// - Someone who isn't a member gets "not found", exactly as for a project that doesn't exist, so
//   nobody can learn which projects exist.
// - A co-writer can do everything with a project's contents, including renaming it. Owner-only
//   actions (adding and removing the co-writer, duplicating, deleting and restoring) are refused to
//   them.
// - A deleted project (story 1.8) is "not found" to everyone, its owner included, until the owner
//   restores it from Recently deleted. After 30 days it can't be restored, and the daily cleanup
//   removes it for good.
// - Membership is looked up on every call, never remembered, so removing a member ends their
//   access at their next request.
// - A script (story 2.6) is saved as ProseMirror's own collaboration keeps it (spike 2.S): changes
//   are kept in order, each moving the script's version on by one, and a save built on an older
//   version is refused with the changes the editor hasn't seen, so it can build on them and send
//   again. Every change is applied and checked here before it's kept (threat T15).
// - Before changes merged with others' are saved, such as work held up offline, the script as it
//   is is saved as a snapshot (story 2.7), with the text the merge couldn't keep.
import { error } from '@sveltejs/kit';
import type { Node as PmNode } from '@tiptap/pm/model';
import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { isAuthors, mapAuthorsThrough, type Span } from '../editor/authors.ts';
import { capLost } from '../editor/merge.ts';
import { applySteps, emptyDoc, MAX_STEPS, scriptFromJSON } from '../editor/script-doc.ts';
import { copyTitle } from '../project-title.ts';
import type { ScriptType } from '../script-type-schema.ts';
import { scriptType } from '../script-types.ts';
import { TRASH_DAYS } from '../trash.ts';
import { isAllowed } from './allow-list.ts';
import {
	projectMembers,
	projects,
	revisions,
	ROLES,
	scriptChanges,
	scripts
} from './db/project-tables.ts';
import * as schema from './db/schema.ts';

const { users } = schema;

export type Database = PostgresJsDatabase<typeof schema>;
export type Role = (typeof ROLES)[number];
export type Project = typeof projects.$inferSelect;

/** A project, as the signed-in writer may see it, and their role on it. */
export interface Membership {
	project: Project;
	role: Role;
}

/** A project as the project list shows it (story 1.5). */
export interface ProjectSummary {
	id: string;
	title: string;
	scriptType: string;
	pageCount: number;
	/** When it was last edited. */
	updatedAt: Date;
	/** The owner's name, when the project is shared with the writer; null when it's their own. */
	sharedBy: string | null;
}

/** A project in the owner's Recently deleted (story 1.8). */
export interface TrashedProject {
	id: string;
	title: string;
	scriptType: string;
	/** When it was deleted. It can be restored for 30 days from then. */
	deletedAt: Date;
}

/** The answer for a project that doesn't exist and for one that isn't yours: always the same. */
export const NOT_FOUND = 'Not found';
export const OWNER_ONLY = "Only the project's owner can do that.";

/**
 * Adding a co-writer: `added`, or why not. `not-signed-in`: nobody on the allow-list has signed in
 * with that email yet, so the owner should ask them to sign in first. `is-owner`: that's the owner.
 * `already-co-writer`: they already are (perhaps a repeated request). `has-co-writer`: the project
 * already has someone else (perhaps added a moment ago by another request).
 */
export type AddCoWriterResult =
	'added' | 'not-signed-in' | 'is-owner' | 'already-co-writer' | 'has-co-writer';

/** A script as the editor opens it: the script now, as ProseMirror's JSON, and its version. */
export interface OpenedScript {
	doc: unknown;
	version: number;
}

/**
 * Changes the editor sends: steps (ProseMirror's JSON) built on `version`, from editor `clientID`.
 * With `snapshot`, they were merged with others' changes: the script is saved as a snapshot first,
 * with the text the merge lost (story 2.7). A merge that lost all of them sends no steps, only that.
 */
export interface ScriptSave {
	version: number;
	clientID: string;
	steps: unknown[];
	snapshot?: { lost: string[] };
}

/**
 * What became of a save. `saved`: kept, and the script is now at `version`. `behind`: another
 * editor's changes came first, and these are the ones the editor hasn't seen, with the editor each
 * came from; it builds on them and sends again. `gone`: the editor is too far behind to catch up
 * (the changes it needs were folded into the saved copy long ago) or ahead of the server.
 */
export type SaveResult =
	| { result: 'saved'; version: number }
	| { result: 'behind'; version: number; steps: unknown[]; clientIDs: string[] }
	| { result: 'gone' };

/**
 * How many changes build up before the server folds them into the saved copy, and how many it
 * keeps after folding for an editor that's catching up. About 1,000 steps is a few minutes of
 * steady typing, and 100 KB or so (spike 2.S: 3 MB an hour of heavy typing if never folded).
 */
export const FOLD_EVERY = 1000;
export const KEEP_AFTER_FOLD = 1000;

/**
 * How long after a writer's snapshot of a project another of theirs is joined to it, rather than
 * saved as well (story 2.7, code review): each is the whole script, and a writer could otherwise
 * fill the free database by asking for one with every save (threat T15). Their merges a minute
 * apart are undone together.
 */
export const SNAPSHOT_EVERY = '1 minute';

/** The script now, the saved copy's version, and who wrote what. */
interface ScriptState {
	version: number;
	savedVersion: number;
	doc: PmNode;
	authors: Span[];
}

/**
 * The scripts this server has worked out lately, so a save doesn't read the whole script back from
 * the database each time (Neon's free plan limits what's read). Each is checked against the
 * database's version before it's used, so a stale one is caught up or read again, never trusted.
 */
const recent = new Map<string, ScriptState>();
const RECENT_MAX = 20;
function remember(projectId: string, state: ScriptState) {
	recent.delete(projectId);
	recent.set(projectId, state);
	if (recent.size > RECENT_MAX) recent.delete(recent.keys().next().value!);
}

/** Forgets the scripts this server has worked out, so the next save reads them again (tests). */
export function forgetScripts() {
	recent.clear();
}

// Project ids are UUIDs. Anything else can't be a project, and is "not found" before it reaches
// the database (which would otherwise refuse it as an error).
const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A project deleted within the last 30 days, which its owner can still restore. */
const restorable = () => sql`${projects.deletedAt} > now() - make_interval(days => ${TRASH_DAYS})`;

/**
 * The projects the signed-in writer can reach, and what they may do with them.
 *
 * @param allowedEmails ALLOWED_EMAILS: only someone still on it can be made a co-writer.
 */
export function projectsFor(db: Database, writer: { id: string }, allowedEmails: Set<string>) {
	/**
	 * The project, if the writer is a member, with their role. Throws "not found" (404) otherwise,
	 * and "owner only" (403) when `need` is `owner` and they're the co-writer.
	 */
	async function open(projectId: string, need: Role = 'co-writer'): Promise<Membership> {
		if (!PROJECT_ID.test(projectId)) error(404, NOT_FOUND);
		const [membership] = await db
			.select({ project: projects, role: projectMembers.role })
			.from(projectMembers)
			.innerJoin(projects, eq(projects.id, projectMembers.projectId))
			.where(
				and(
					eq(projectMembers.projectId, projectId),
					eq(projectMembers.userId, writer.id),
					isNull(projects.deletedAt)
				)
			);
		if (!membership) error(404, NOT_FOUND);
		if (need === 'owner' && membership.role !== 'owner') error(403, OWNER_ONLY);
		return membership;
	}

	/** A new project, the writer as its owner, and its script if given, together or not at all. */
	function createOwned(
		fields: typeof projects.$inferInsert,
		script?: { doc: unknown; authors: Span[] }
	): Promise<Project> {
		return db.transaction(async (tx) => {
			const [project] = await tx.insert(projects).values(fields).returning();
			await tx
				.insert(projectMembers)
				.values({ projectId: project!.id, userId: writer.id, role: 'owner' });
			if (script)
				await tx
					.insert(scripts)
					.values({ projectId: project!.id, ...script, savedVersion: 0, version: 0 });
			return project!;
		});
	}

	/**
	 * The project's script type. Every project is made with a known one (story 1.6), so one that isn't
	 * known is an error on our side.
	 */
	function typeOf(project: Project): ScriptType {
		const type = scriptType(project.scriptType);
		if (!type) error(500, 'This script type isn’t available.');
		return type;
	}

	/** The changes after `version`, in order, or null if they're no longer all kept. */
	async function changesSince(projectId: string, version: number) {
		const rows = await db
			.select({
				fromVersion: scriptChanges.fromVersion,
				steps: scriptChanges.steps,
				clientId: scriptChanges.clientId,
				userId: scriptChanges.userId
			})
			.from(scriptChanges)
			.where(and(eq(scriptChanges.projectId, projectId), gt(scriptChanges.toVersion, version)))
			.orderBy(asc(scriptChanges.fromVersion));
		if (rows.length && rows[0]!.fromVersion > version) return null;
		return rows.map((row) => ({
			...row,
			// Only a changed editor's own version can fall inside a set of changes.
			steps: (row.steps as unknown[]).slice(Math.max(version - row.fromVersion, 0))
		}));
	}

	/**
	 * Applies changes, as kept, to a script. They aren't checked against the script type again:
	 * they fitted it when kept, and the type may have changed since (code review, story 2.6).
	 */
	function catchUp(
		type: ScriptType,
		state: ScriptState,
		changes: { steps: unknown[]; userId: string }[]
	): ScriptState {
		let { doc, authors, version } = state;
		for (const change of changes) {
			const applied = applySteps(type, doc, change.steps, false);
			doc = applied.doc;
			authors = mapAuthorsThrough(authors, applied.maps, change.userId);
			version += change.steps.length;
		}
		return { ...state, doc, authors, version };
	}

	/**
	 * The script now. A project whose script was never saved has an empty one, at version 0. It's
	 * read in one statement, so it's all as of one moment, even while another server folds changes
	 * into the saved copy: the script this server worked out earlier and the changes after it, or,
	 * if that's out of date or there's none, the saved copy and the changes after that.
	 */
	async function current(projectId: string, type: ScriptType): Promise<ScriptState> {
		const known = recent.get(projectId);
		// Each column is named with its table: inside the subquery, a bare name would be the
		// change's own column where there's one, and it matched every project's changes.
		const fresh = sql`${known?.version ?? -1} between scripts.saved_version and scripts.version`;
		const since = sql`case when ${fresh} then ${known?.version ?? -1} else scripts.saved_version end`;
		const [row] = await db
			.select({
				version: scripts.version,
				savedVersion: scripts.savedVersion,
				doc: sql<unknown>`case when ${fresh} then null else scripts.doc end`,
				authors: sql<unknown>`case when ${fresh} then null else scripts.authors end`,
				changes: sql<{ steps: unknown[]; userId: string }[]>`(
					select coalesce(json_agg(json_build_object('steps', c.steps, 'userId', c.user_id)
						order by c.from_version), '[]'::json)
					from script_changes c
					where c.project_id = scripts.project_id and c.to_version > ${since})`
			})
			.from(scripts)
			.where(eq(scripts.projectId, projectId));
		if (!row) return { version: 0, savedVersion: 0, doc: emptyDoc(type), authors: [] };
		let from: ScriptState;
		if (row.doc === null) from = known!;
		else {
			if (!isAuthors(row.authors)) throw new Error('The saved copy’s authors are unreadable.');
			from = {
				version: row.savedVersion,
				savedVersion: row.savedVersion,
				doc: scriptFromJSON(type, row.doc, false),
				authors: row.authors
			};
		}
		const state = { ...catchUp(type, from, row.changes), savedVersion: row.savedVersion };
		remember(projectId, state);
		return state;
	}

	/**
	 * What a save built on `version` hasn't seen, or that it's gone. The version given is the one
	 * the changes sent move it on to, not the version read before them: another save can land in
	 * between, and its changes are sent too (code review, story 2.6).
	 */
	async function behind(projectId: string, version: number): Promise<SaveResult> {
		const changes = await changesSince(projectId, version);
		// None kept at all: they were folded away since, or it's ahead of the server.
		if (!changes?.length) return { result: 'gone' };
		const steps = changes.flatMap((change) => change.steps);
		return {
			result: 'behind',
			version: version + steps.length,
			steps,
			clientIDs: changes.flatMap((change) => change.steps.map(() => change.clientId))
		};
	}

	/**
	 * Saves a snapshot before a merge, or, if the writer saved one of the project in the last
	 * SNAPSHOT_EVERY or of the same version, adds what this merge lost to that one.
	 */
	async function saveSnapshot(
		tx: Parameters<Parameters<Database['transaction']>[0]>[0],
		snapshot: typeof revisions.$inferInsert & { lost: string[] }
	) {
		const [recent] = await tx
			.select({ id: revisions.id, lost: revisions.lost })
			.from(revisions)
			.where(
				and(
					eq(revisions.projectId, snapshot.projectId),
					eq(revisions.userId, snapshot.userId),
					or(
						eq(revisions.version, snapshot.version),
						gt(revisions.createdAt, sql`now() - ${SNAPSHOT_EVERY}::interval`)
					)
				)
			)
			.orderBy(desc(revisions.createdAt))
			.limit(1)
			.for('update');
		if (!recent) {
			await tx.insert(revisions).values(snapshot);
			return;
		}
		if (snapshot.lost.length)
			await tx
				.update(revisions)
				.set({ lost: capLost([...(recent.lost as string[]), ...snapshot.lost]) })
				.where(eq(revisions.id, recent.id));
	}

	return {
		open,

		/** The project, the writer's role, and its script as the editor opens it (story 2.6). */
		async openScript(projectId: string): Promise<Membership & { script: OpenedScript }> {
			const membership = await open(projectId);
			const state = await current(projectId, typeOf(membership.project));
			return { ...membership, script: { doc: state.doc.toJSON(), version: state.version } };
		},

		/**
		 * Saves changes to the project's script (story 2.6), as the writer, if they're built on the
		 * script's version now; otherwise says what they haven't seen. Changes that don't apply or
		 * leave a script that doesn't fit its type are refused (400), as is a save of more than
		 * MAX_STEPS steps, or of none without a snapshot. With a snapshot, the script as it is now is
		 * saved as one first (story 2.7).
		 */
		async saveScript(projectId: string, save: ScriptSave): Promise<SaveResult> {
			const { project } = await open(projectId);
			const type = typeOf(project);
			if (save.steps.length > MAX_STEPS || (!save.steps.length && !save.snapshot))
				error(400, `A save has 1 to ${MAX_STEPS} changes.`);
			const state = await current(projectId, type);
			if (save.version !== state.version) return behind(projectId, save.version);
			const snapshot = save.snapshot && {
				projectId,
				version: state.version,
				doc: state.doc.toJSON(),
				authors: state.authors,
				reason: 'before-merge' as const,
				lost: save.snapshot.lost,
				userId: writer.id
			};
			if (!save.steps.length) {
				// Only the snapshot, of the script at the version the editor has, read again and held
				// while it's saved, so a save that lands meanwhile can't put a later one in its place.
				const kept = await db.transaction(async (tx) => {
					const [row] = await tx
						.select({ version: scripts.version })
						.from(scripts)
						.where(eq(scripts.projectId, projectId))
						.for('update');
					if ((row?.version ?? 0) !== state.version) return false;
					await saveSnapshot(tx, snapshot!);
					return true;
				});
				return kept ? { result: 'saved', version: state.version } : behind(projectId, save.version);
			}
			let applied: ReturnType<typeof applySteps>;
			try {
				applied = applySteps(type, state.doc, save.steps);
			} catch (e) {
				// Anything wrong with them is in what was sent.
				error(400, (e as Error).message);
			}
			const next: ScriptState = {
				...state,
				doc: applied.doc,
				authors: mapAuthorsThrough(state.authors, applied.maps, writer.id),
				version: state.version + applied.steps.length
			};
			const fold = next.version - state.savedVersion >= FOLD_EVERY;
			const saved = await db.transaction(async (tx) => {
				if (state.version === 0)
					await tx
						.insert(scripts)
						.values({
							projectId,
							doc: state.doc.toJSON(),
							authors: [],
							savedVersion: 0,
							version: 0
						})
						.onConflictDoNothing();
				// Only from the version the changes were built on: if another save got in first, even a
				// moment ago, nothing is saved here.
				const [moved] = await tx
					.update(scripts)
					.set({
						version: next.version,
						updatedAt: sql`now()`,
						...(fold
							? { doc: next.doc.toJSON(), authors: next.authors, savedVersion: next.version }
							: {})
					})
					.where(and(eq(scripts.projectId, projectId), eq(scripts.version, state.version)))
					.returning({ id: scripts.projectId });
				if (!moved) return false;
				if (snapshot) await saveSnapshot(tx, snapshot);
				await tx.insert(scriptChanges).values({
					projectId,
					fromVersion: state.version,
					toVersion: next.version,
					// As read, not as sent: anything else sent with them isn't kept or passed on.
					steps: applied.steps.map((step) => step.toJSON()),
					clientId: save.clientID,
					userId: writer.id
				});
				// Writing counts as an edit, so the project moves to the top of the list.
				await tx
					.update(projects)
					.set({ updatedAt: sql`now()` })
					.where(eq(projects.id, projectId));
				if (fold)
					await tx
						.delete(scriptChanges)
						.where(
							and(
								eq(scriptChanges.projectId, projectId),
								lte(scriptChanges.toVersion, next.version - KEEP_AFTER_FOLD)
							)
						);
				return true;
			});
			if (!saved) return behind(projectId, save.version);
			remember(projectId, fold ? { ...next, savedVersion: next.version } : next);
			return { result: 'saved', version: next.version };
		},

		/** Every project the writer is a member of, last edited first. */
		async list(): Promise<ProjectSummary[]> {
			const owners = alias(projectMembers, 'owners');
			const rows = await db
				.select({
					id: projects.id,
					title: projects.title,
					scriptType: projects.scriptType,
					pageCount: projects.pageCount,
					updatedAt: projects.updatedAt,
					role: projectMembers.role,
					owner: users.name
				})
				.from(projectMembers)
				.innerJoin(projects, eq(projects.id, projectMembers.projectId))
				.innerJoin(owners, and(eq(owners.projectId, projects.id), eq(owners.role, 'owner')))
				.innerJoin(users, eq(users.id, owners.userId))
				.where(and(eq(projectMembers.userId, writer.id), isNull(projects.deletedAt)))
				// The id settles ties, so projects edited at the same moment keep their order.
				.orderBy(desc(projects.updatedAt), projects.id);
			return rows.map(({ role, owner, ...project }) => ({
				...project,
				sharedBy: role === 'owner' ? null : owner
			}));
		},

		/** A new project, owned by the writer. */
		create: (fields: { title: string; scriptType: string }) => createOwned(fields),

		/**
		 * Gives the project a new title, already checked (project-title.ts), and counts as an edit, so
		 * it moves to the top of the list (story 1.7).
		 */
		async rename(projectId: string, title: string): Promise<void> {
			if (!PROJECT_ID.test(projectId)) error(404, NOT_FOUND);
			// One statement checks membership and that it isn't deleted as it saves, so a delete that
			// lands a moment before can't be renamed over (review, PR #53).
			const member = db
				.select({ id: projectMembers.projectId })
				.from(projectMembers)
				.where(eq(projectMembers.userId, writer.id));
			const [renamed] = await db
				.update(projects)
				.set({ title, updatedAt: sql`now()` })
				.where(
					and(eq(projects.id, projectId), isNull(projects.deletedAt), inArray(projects.id, member))
				)
				.returning({ id: projects.id });
			if (!renamed) error(404, NOT_FOUND);
		},

		/**
		 * Owner only. A new project called "<title> (copy)", owned by the writer, with what the project
		 * has so far: its script type, page count and script (story 2.6). Its title page, notes and cards
		 * are copied too as each arrives (Epic 6), but never its revisions, comments or co-writer (story
		 * 1.7).
		 */
		async duplicate(projectId: string): Promise<Project> {
			const { project } = await open(projectId, 'owner');
			const script = await current(projectId, typeOf(project));
			// Story 2.6: the script as it is now, with who wrote what, starting again at version 0. Even
			// one that was never changed: a copy's script is at version 0 too (found in testing: a copy
			// of a copy came out empty).
			return createOwned(
				{
					title: copyTitle(project.title),
					scriptType: project.scriptType,
					pageCount: project.pageCount
				},
				{ doc: script.doc.toJSON(), authors: script.authors }
			);
		},

		/**
		 * Owner only. Moves the project to Recently deleted (story 1.8): from the next request nobody
		 * can open it, the co-writer included, until the owner restores it. Returns it as it was.
		 */
		async trash(projectId: string): Promise<Project> {
			const { project } = await open(projectId, 'owner');
			await db
				.update(projects)
				.set({ deletedAt: sql`now()` })
				.where(and(eq(projects.id, projectId), isNull(projects.deletedAt)));
			return project;
		},

		/**
		 * The ids of every project the writer is still on, as owner or co-writer, including those in
		 * Recently deleted that can be restored: the projects whose device copies stay (story 2.6,
		 * threat T14). Removed from a project, or once it's gone for good, its copy is forgotten.
		 */
		async onDevice(): Promise<string[]> {
			const rows = await db
				.select({ id: projects.id })
				.from(projectMembers)
				.innerJoin(projects, eq(projects.id, projectMembers.projectId))
				.where(
					and(eq(projectMembers.userId, writer.id), or(isNull(projects.deletedAt), restorable()))
				);
			return rows.map((row) => row.id);
		},

		/** The writer's own projects in Recently deleted, still restorable, last deleted first. */
		async trashed(): Promise<TrashedProject[]> {
			const rows = await db
				.select({
					id: projects.id,
					title: projects.title,
					scriptType: projects.scriptType,
					deletedAt: projects.deletedAt
				})
				.from(projectMembers)
				.innerJoin(projects, eq(projects.id, projectMembers.projectId))
				.where(
					and(eq(projectMembers.userId, writer.id), eq(projectMembers.role, 'owner'), restorable())
				)
				.orderBy(desc(projects.deletedAt), projects.id);
			return rows.map((row) => ({ ...row, deletedAt: row.deletedAt! }));
		},

		/**
		 * Owner only. Brings a project back from Recently deleted, as it was, with its co-writer. A
		 * project that isn't in the owner's Recently deleted, or was deleted over 30 days ago, is
		 * "not found", and so is one they're only the co-writer of: it stays hidden from them.
		 */
		async restore(projectId: string): Promise<{ id: string; title: string }> {
			if (!PROJECT_ID.test(projectId)) error(404, NOT_FOUND);
			const owned = db
				.select({ id: projectMembers.projectId })
				.from(projectMembers)
				.where(and(eq(projectMembers.userId, writer.id), eq(projectMembers.role, 'owner')));
			const [restored] = await db
				.update(projects)
				.set({ deletedAt: null })
				.where(and(eq(projects.id, projectId), restorable(), inArray(projects.id, owned)))
				.returning({ id: projects.id, title: projects.title });
			if (!restored) error(404, NOT_FOUND);
			return restored;
		},

		/** Owner only. Makes the writer who signs in with `email` the project's co-writer. */
		async addCoWriter(projectId: string, email: string): Promise<AddCoWriterResult> {
			await open(projectId, 'owner');
			// Better Auth saves emails in lower case.
			const [coWriter] = await db
				.select()
				.from(users)
				.where(eq(users.email, email.trim().toLowerCase()));
			if (!coWriter || !isAllowed(allowedEmails, coWriter)) return 'not-signed-in';
			if (coWriter.id === writer.id) return 'is-owner';
			// The database allows one co-writer per project. If another request added one first, even
			// a moment ago, nothing is added here.
			const added = await db
				.insert(projectMembers)
				.values({ projectId, userId: coWriter.id, role: 'co-writer' })
				.onConflictDoNothing()
				.returning();
			if (added.length) return 'added';
			const [already] = await db
				.select()
				.from(projectMembers)
				.where(
					and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, coWriter.id))
				);
			return already ? 'already-co-writer' : 'has-co-writer';
		},

		/** Owner only. Ends the co-writer's access, from their next request. */
		async removeCoWriter(projectId: string): Promise<void> {
			await open(projectId, 'owner');
			await db
				.delete(projectMembers)
				.where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.role, 'co-writer')));
		}
	};
}

export type Projects = ReturnType<typeof projectsFor>;

/**
 * Removes for good every project deleted over 30 days ago, with its memberships (story 1.8), and
 * says how many. For the daily cleanup job (story 9.4), not for a writer, so it takes no writer.
 */
export async function removeExpiredTrash(db: Database): Promise<number> {
	const removed = await db
		.delete(projects)
		.where(sql`${projects.deletedAt} <= now() - make_interval(days => ${TRASH_DAYS})`)
		.returning({ id: projects.id });
	return removed.length;
}
