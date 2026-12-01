import { expect, test } from "vitest";
import { reconcile, visibleTasks, movePatch } from "../src/client/state";
import type { Task } from "../src/shared/types";
const task = {
  id: "a",
  title: "Ship API",
  description: "",
  priority: "high",
  assignee: "Prathamesh",
  status: "Todo",
  position: 1024,
  updatedAt: "2026-12-01T00:00:00Z",
  version: 1,
} as Task;
test("retains pending changes over remote snapshots and reveals remote truth on rollback", () => {
  const remote = {
    revision: 2,
    tasks: [
      { ...task, title: "Remote" },
      { ...task, id: "b", title: "Other task" },
    ],
  };
  expect(
    reconcile(remote, { a: { ...task, title: "Local" } }).map((t) => t.title),
  ).toEqual(["Local", "Other task"]);
  expect(reconcile(remote, {}).map((t) => t.title)).toEqual([
    "Remote",
    "Other task",
  ]);
});
test("pending deletes stay hidden and pending creates survive snapshots", () => {
  expect(
    reconcile(
      { revision: 1, tasks: [task] },
      { a: null, b: { ...task, id: "b" } },
    ).map((t) => t.id),
  ).toEqual(["b"]);
});
test("combines title search, priority and assignee filters", () => {
  const tasks = [
    task,
    { ...task, id: "b", priority: "low" as const },
    { ...task, id: "c", assignee: "Maya" },
  ];
  expect(
    visibleTasks(tasks, {
      q: "  API ",
      priority: "high",
      assignee: "Prathamesh",
    }).map((t) => t.id),
  ).toEqual(["a"]);
});
test("moving over a card inserts before it without touching hidden neighbors", () => {
  const tasks: Task[] = [
    task,
    { ...task, id: "b", position: 2048 },
    { ...task, id: "c", status: "Done", position: 1024 },
  ];
  expect(movePatch(tasks, "c", "b")).toEqual({
    status: "Todo",
    position: 1536,
  });
});
test("reordering down inserts after the hovered card and empty-column drops append", () => {
  expect(
    movePatch([task, { ...task, id: "b", position: 2048 }], "a", "b"),
  ).toEqual({ status: "Todo", position: 3072 });
  expect(movePatch([task], "a", "Done")).toEqual({
    status: "Done",
    position: 1024,
  });
});
test("exhausted floating-point gaps request transactional rank rebalancing", () => {
  const tasks: Task[] = [
    { ...task, position: 2047.9999999999998 },
    { ...task, id: "b", position: 2048 },
    { ...task, id: "c", status: "Done" },
  ];
  expect(movePatch(tasks, "c", "b")).toMatchObject({
    rankBeforeId: "a",
    rankAfterId: "b",
  });
});
