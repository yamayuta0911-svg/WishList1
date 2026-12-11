require("dotenv").config();

const express = require("express");
const path = require("path");
const db = require("./db");

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const CATEGORIES = ["学校", "仕事", "プライベート", "趣味", "買い物"];
const PRIORITIES = ["高", "中", "低"];

app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "..", "public")));

async function initializeDatabase() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 既存データを保持したままカテゴリ列を追加する
  const tableInfo = await db.execute("PRAGMA table_info(tasks)");
  const hasCategory = tableInfo.rows.some(
    (column) => column.name === "category"
  );

  if (!hasCategory) {
    await db.execute(`
      ALTER TABLE tasks
      ADD COLUMN category TEXT NOT NULL DEFAULT 'プライベート'
    `);
  }

  // 既存タスクを保持したまま優先度列を追加する（既存タスクは「中」）
  const updatedTableInfo = await db.execute("PRAGMA table_info(tasks)");
  const hasPriority = updatedTableInfo.rows.some(
    (column) => column.name === "priority"
  );

  if (!hasPriority) {
    await db.execute(`
      ALTER TABLE tasks
      ADD COLUMN priority TEXT NOT NULL DEFAULT '中'
    `);
  }

  // 既存タスクを保持したまま締切日列を追加する（既存タスクは期限なし）
  const deadlineTableInfo = await db.execute("PRAGMA table_info(tasks)");
  const hasDeadline = deadlineTableInfo.rows.some(
    (column) => column.name === "deadline"
  );

  if (!hasDeadline) {
    await db.execute("ALTER TABLE tasks ADD COLUMN deadline TEXT");
  }
}

function isValidDeadline(value) {
  if (value === null || value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

app.get("/api/tasks", async (_req, res) => {
  try {
    const result = await db.execute(
      "SELECT id, title, completed, category, priority, deadline, created_at FROM tasks ORDER BY id DESC"
    );
    res.json(result.rows);
  } catch (error) {
    console.error("GET /api/tasks:", error);
    res.status(500).json({ error: "タスクを読み込めませんでした。" });
  }
});

app.post("/api/tasks", async (req, res) => {
  try {
    const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
    const category = CATEGORIES.includes(req.body.category)
      ? req.body.category
      : "プライベート";
    const priority = PRIORITIES.includes(req.body.priority)
      ? req.body.priority
      : "中";
    const deadline = req.body.deadline || null;

    if (!isValidDeadline(deadline)) {
      return res.status(400).json({ error: "締切日を正しく入力してください。" });
    }
    if (!title || title.length > 100) {
      return res.status(400).json({ error: "タスク名は1〜100文字で入力してください。" });
    }

    const result = await db.execute({
      sql: "INSERT INTO tasks (title, category, priority, deadline) VALUES (?, ?, ?, ?)",
      args: [title, category, priority, deadline],
    });

    res.status(201).json({
      id: Number(result.lastInsertRowid),
      title,
      completed: 0,
      category,
      priority,
      deadline,
    });
  } catch (error) {
    console.error("POST /api/tasks:", error);
    res.status(500).json({ error: "タスクを追加できませんでした。" });
  }
});

app.patch("/api/tasks/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: "タスクIDが正しくありません。" });
    }

    // 完了状態の更新（既存機能）
    if (Object.prototype.hasOwnProperty.call(req.body, "completed")) {
      const completed = req.body.completed;
      if (![0, 1].includes(completed)) {
        return res.status(400).json({ error: "完了状態が正しくありません。" });
      }

      const result = await db.execute({
        sql: "UPDATE tasks SET completed = ? WHERE id = ?",
        args: [completed, id],
      });

      if (Number(result.rowsAffected) === 0) {
        return res.status(404).json({ error: "タスクが見つかりません。" });
      }
      return res.json({ message: "完了状態を更新しました。" });
    }

    // タスク名・カテゴリの編集
    const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
    const category = req.body.category;
    const priority = req.body.priority;
    const deadline = req.body.deadline || null;

    if (!isValidDeadline(deadline)) {
      return res.status(400).json({ error: "締切日を正しく入力してください。" });
    }
    if (!title || title.length > 100) {
      return res.status(400).json({ error: "タスク名は1〜100文字で入力してください。" });
    }
    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({ error: "カテゴリを正しく選択してください。" });
    }
    if (!PRIORITIES.includes(priority)) {
      return res.status(400).json({ error: "優先度を正しく選択してください。" });
    }

    const result = await db.execute({
      sql: "UPDATE tasks SET title = ?, category = ?, priority = ?, deadline = ? WHERE id = ?",
      args: [title, category, priority, deadline, id],
    });

    if (Number(result.rowsAffected) === 0) {
      return res.status(404).json({ error: "タスクが見つかりません。" });
    }
    res.json({ message: "タスクを編集しました。" });
  } catch (error) {
    console.error("PATCH /api/tasks/:id:", error);
    res.status(500).json({ error: "タスクを更新できませんでした。" });
  }
});

app.delete("/api/tasks/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: "タスクIDが正しくありません。" });
    }

    const result = await db.execute({
      sql: "DELETE FROM tasks WHERE id = ?",
      args: [id],
    });

    if (Number(result.rowsAffected) === 0) {
      return res.status(404).json({ error: "タスクが見つかりません。" });
    }
    res.json({ message: "削除しました。" });
  } catch (error) {
    console.error("DELETE /api/tasks/:id:", error);
    res.status(500).json({ error: "タスクを削除できませんでした。" });
  }
});

initializeDatabase()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Simple Checklist is running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("データベースの初期化に失敗しました:", error);
    process.exit(1);
  });
