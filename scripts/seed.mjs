const origin = process.env.BOARD_URL || "http://127.0.0.1:3000";
const response = await fetch(`${origin}/api/demo`, { method: "POST" });
if (!response.ok) throw new Error(`Seeding failed: ${response.status}`);
const board = await response.json();
console.log(
  `Board ready with ${board.tasks.length} tasks at revision ${board.revision}.`,
);
