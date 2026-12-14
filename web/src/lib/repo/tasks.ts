import type { Reads, Tx } from '../db';
import type { Task } from '../tables';
import { AppError, cleanText, notFound } from '../validation';
import { requireModerator } from './accounts';

/**
 * The owner's to-do list: things only a person can do (look at a notice, send an email from Zoho, decide what happens
 * next), each with an internal target date. One task per thing to do: its id says what it is for, so writing it again
 * changes nothing, and reminders never pile up twice. Legal deadlines live on the case, not here.
 */

const DAY = 86_400_000;

export interface NewTask {
  source: Task['source'];
  kind: string;
  title: string;
  text?: string;
  to?: string;
  priority?: Task['priority'];
  /** When it should be done by (an internal target). */
  dueAt: number;
}

export const taskId = (source: Task['source'], kind: string) => `${source.kind}:${source.id}:${kind}`;

/** Adds a task, unless the same one is already there (then it is left as it is, done or not). */
export async function addTask(t: Tx, task: NewTask, now = Date.now()): Promise<Task> {
  const id = taskId(task.source, task.kind);
  const had = await t.get('tasks', id);
  if (had) return had;
  const doc: Task = {
    id, source: task.source, kind: task.kind, title: task.title.slice(0, 200), text: (task.text ?? '').slice(0, 10_000), to: (task.to ?? '').slice(0, 254),
    priority: task.priority ?? 'normal', status: 'open', dueAt: task.dueAt, createdAt: now, doneAt: null, doneBy: null, doneNote: '',
  };
  t.set('tasks', doc);
  return doc;
}

/** Closes a task that is no longer needed (its case moved on). Nothing happens when there is none, or it is closed. */
export async function dropTask(t: Tx, source: Task['source'], kind: string, now = Date.now(), note = 'No longer needed.'): Promise<void> {
  const had = await t.get('tasks', taskId(source, kind));
  if (had && had.status === 'open') t.set('tasks', { ...had, status: 'dismissed', doneAt: now, doneBy: 'system', doneNote: note });
}

/** Marks a task done by a moderator, with an optional note (for an email: when it was sent from Zoho, or its reference). */
export async function finishTask(t: Tx, moderatorId: string, id: string, noteInput: unknown, now = Date.now()): Promise<Task> {
  const had = await t.get('tasks', id);
  if (!had) throw notFound('That task');
  if (had.status !== 'open') throw new AppError(409, 'That task is already closed.');
  const done: Task = { ...had, status: 'done', doneAt: now, doneBy: moderatorId, doneNote: cleanText(noteInput, 300) };
  t.set('tasks', done);
  return done;
}

export interface TaskList {
  open: Task[];
  overdue: Task[];
  urgent: Task[];
}

/** Open tasks, soonest due first (moderators only). */
export async function listTasks(db: Reads, moderatorId: string | null, now = Date.now()): Promise<TaskList> {
  await requireModerator(db, moderatorId);
  const open = (await db.find('tasks', ['status', '==', 'open'], { limit: 500 })).sort((a, b) => (a.priority === b.priority ? a.dueAt - b.dueAt : a.priority === 'urgent' ? -1 : 1));
  return { open, overdue: open.filter((t) => t.dueAt < now), urgent: open.filter((t) => t.priority === 'urgent') };
}

/** Internal targets (never presented as legal deadlines). */
export const TARGET = { review: DAY, email: DAY, urgent: 4 * 3600_000 };
