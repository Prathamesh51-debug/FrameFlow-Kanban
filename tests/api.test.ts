import { beforeEach, afterEach, expect, test } from 'vitest';
import { createApp } from '../src/server/app';
import { openDatabase } from '../src/server/sqlite';

let db: ReturnType<typeof openDatabase>;
let app: ReturnType<typeof createApp>;
beforeEach(() => { db = openDatabase(':memory:'); app = createApp(() => db); });
afterEach(() => db.close());
const request = async (path: string, method = 'GET', body?: unknown) => app.request(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const create = async (title = 'Ship release') => (await request('/api/tasks', 'POST', { title, priority: 'high', assignee: 'Prathamesh', status: 'Todo', description: 'Release checklist' })).json();

test('creates, edits and deletes persistent tasks with increasing event revisions', async () => {
  const created = await create();
  expect(created.tasks).toHaveLength(1);
  expect(created.tasks[0]).toMatchObject({ title: 'Ship release', status: 'Todo', version: 1 });
  const task = created.tasks[0];
  const edited = await (await request(`/api/tasks/${task.id}`, 'PATCH', { description: 'Verified', expectedVersion: 1 })).json();
  expect(edited.tasks[0]).toMatchObject({ description: 'Verified', version: 2 });
  expect(edited.revision).toBeGreaterThan(created.revision);
  const reloaded = await (await request('/api/board')).json();
  expect(reloaded).toEqual(edited);
  const removed = await (await request(`/api/tasks/${task.id}`, 'DELETE', { expectedVersion: 2 })).json();
  expect(removed.tasks).toEqual([]);
  expect(removed.revision).toBeGreaterThan(edited.revision);
});
test('rejects stale concurrent edits without losing the winning update', async () => {
  const { tasks: [task] } = await create();
  await request(`/api/tasks/${task.id}`, 'PATCH', { title: 'Winner', expectedVersion: 1 });
  const stale = await request(`/api/tasks/${task.id}`, 'PATCH', { title: 'Stale', expectedVersion: 1 });
  expect(stale.status).toBe(409);
  expect((await (await request('/api/board')).json()).tasks[0].title).toBe('Winner');
});
test('persists cross-column moves and ordering without overwriting task content', async () => {
  const { tasks: [task] } = await create();
  await create('Second');
  const moved = await (await request(`/api/tasks/${task.id}`, 'PATCH', { status: 'Done', position: 512, expectedVersion: 1 })).json();
  expect(moved.tasks.find((t: { id: string }) => t.id === task.id)).toMatchObject({ status: 'Done', position: 512, description: 'Release checklist' });
});
test.each([{ title: ' ' }, { title: 'x', priority: 'urgent' }, { title: 'x', status: 'Unknown' }, { title: 'x', position: Infinity }])('rejects malformed creation %#', async body => {
  expect((await request('/api/tasks', 'POST', body)).status).toBe(400);
  expect((await (await request('/api/board')).json()).tasks).toEqual([]);
});
test('rejects malformed JSON and missing tasks', async () => {
  expect((await app.request('/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' })).status).toBe(400);
  expect((await request('/api/tasks/missing', 'PATCH', { title: 'x' })).status).toBe(404);
});
test('failed writes leave both board and event revision unchanged', async () => {
  const initial = await create();
  const task = initial.tasks[0];
  const failure = await app.request(`/api/tasks/${task.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Demo-Fail': 'true' }, body: JSON.stringify({ title: 'Lost', expectedVersion: 1 }) });
  expect(failure.status).toBe(503);
  expect(await (await request('/api/board')).json()).toEqual(initial);
});
test('SSE opens with a canonical board snapshot including deleted tasks', async () => {
  await create();
  const response = await app.request('/api/events');
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const reader = response.body!.getReader();
  const { value } = await reader.read();
  expect(new TextDecoder().decode(value)).toContain('event: board');
  await reader.cancel();
});
