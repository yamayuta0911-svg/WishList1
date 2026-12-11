const form = document.querySelector("#task-form");
const input = document.querySelector("#task-input");
const categorySelect = document.querySelector("#category-select");
const prioritySelect = document.querySelector("#priority-select");
const deadlineInput = document.querySelector("#deadline-input");
const sortSelect = document.querySelector("#sort-select");
const categoryFilters = document.querySelector("#category-filters");
const list = document.querySelector("#task-list");
const emptyState = document.querySelector("#empty-state");
const statusMessage = document.querySelector("#status-message");
const progressLabel = document.querySelector("#progress-label");
const progressPercent = document.querySelector("#progress-percent");
const progressFill = document.querySelector("#progress-fill");
const progressBar = document.querySelector("#progress-bar");
let selectedCategory = "すべて";
let selectedSort = "newest";
let allTasks = [];

const CATEGORIES = ["学校", "仕事", "プライベート", "趣味", "買い物"];
const PRIORITIES = ["高", "中", "低"];

const categoryClass = {
  "学校": "school",
  "仕事": "work",
  "プライベート": "private",
  "趣味": "hobby",
  "買い物": "shopping",
};

const today = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric", month: "long", day: "numeric", weekday: "short"
});
document.querySelector("#today-label").textContent = today.format(new Date());

function showError(message) {
  statusMessage.textContent = message;
}
function clearError() {
  statusMessage.textContent = "";
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "処理に失敗しました。");
  return data;
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDeadline(deadline) {
  if (!deadline) return "期限なし";
  const [year, month, day] = deadline.split("-").map(Number);
  const dueDate = new Date(year, month - 1, day);
  const now = new Date();
  const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const remainingDays = Math.round((dueDate - todayDate) / 86400000);
  const dateLabel = `${year}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
  if (remainingDays < 0) return `${dateLabel}・期限切れ（${Math.abs(remainingDays)}日超過）`;
  if (remainingDays === 0) return `${dateLabel}・今日まで`;
  return `${dateLabel}・あと${remainingDays}日`;
}

function updateProgress(tasks) {
  const completed = tasks.filter(task => Number(task.completed) === 1).length;
  const total = tasks.length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  progressLabel.textContent = `${total}件中 ${completed}件完了`;
  progressPercent.textContent = `${percent}%`;
  progressFill.style.width = `${percent}%`;
  progressBar.setAttribute("aria-valuenow", String(percent));
}

function renderTasks(tasks) {
  allTasks = tasks;
  const visibleTasks = (selectedCategory === "すべて"
    ? [...tasks]
    : tasks.filter(task => (task.category || "プライベート") === selectedCategory));

  // 並び替えは表示用配列だけに適用し、保存データや進捗計算には影響させない
  if (selectedSort === "priority") {
    const priorityOrder = { "高": 0, "中": 1, "低": 2 };
    visibleTasks.sort((a, b) =>
      (priorityOrder[a.priority] ?? 1) - (priorityOrder[b.priority] ?? 1)
    );
  } else if (selectedSort === "incomplete") {
    visibleTasks.sort((a, b) => Number(a.completed) - Number(b.completed));
  }

  list.replaceChildren();
  emptyState.hidden = visibleTasks.length !== 0;
  emptyState.innerHTML = visibleTasks.length === 0 && tasks.length > 0
    ? "このカテゴリのタスクはありません。"
    : "まだタスクがありません。<br>最初のタスクを追加してみましょう。";

  for (const task of visibleTasks) {
    const item = document.createElement("li");
    item.className = "task-item";
    if (Number(task.completed) === 1) item.classList.add("is-completed");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "task-check";
    checkbox.checked = Number(task.completed) === 1;
    checkbox.setAttribute("aria-label", `${task.title}を完了にする`);
    checkbox.addEventListener("change", async () => {
      clearError();
      checkbox.disabled = true;
      try {
        await request(`/api/tasks/${task.id}`, {
          method: "PATCH",
          body: JSON.stringify({ completed: checkbox.checked ? 1 : 0 }),
        });
        await loadTasks();
      } catch (error) {
        showError(error.message);
        checkbox.disabled = false;
        checkbox.checked = !checkbox.checked;
      }
    });

    const title = document.createElement("span");
    title.className = "task-title";
    title.textContent = task.title;

    const details = document.createElement("div");
    details.className = "task-details";
    const category = document.createElement("span");
    const taskCategory = task.category || "プライベート";
    category.className = `category-tag category-${categoryClass[taskCategory] || "private"}`;
    category.textContent = taskCategory;
    const priority = document.createElement("span");
    const taskPriority = PRIORITIES.includes(task.priority) ? task.priority : "中";
    priority.className = `priority-tag priority-${taskPriority === "高" ? "high" : taskPriority === "低" ? "low" : "medium"}`;
    priority.textContent = `優先度：${taskPriority}`;
    const deadlineTag = document.createElement("span");
    deadlineTag.className = `deadline-tag${task.deadline && task.deadline < localDateString() ? " deadline-overdue" : ""}`;
    deadlineTag.textContent = formatDeadline(task.deadline);
    details.append(title, category, priority, deadlineTag);

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "edit-button";
    editButton.textContent = "編集";
    editButton.setAttribute("aria-label", `${task.title}を編集`);
    editButton.addEventListener("click", () => {
      const editForm = document.createElement("form");
      editForm.className = "edit-form";

      const titleInput = document.createElement("input");
      titleInput.type = "text";
      titleInput.maxLength = 100;
      titleInput.required = true;
      titleInput.value = task.title;
      titleInput.setAttribute("aria-label", "タスク名");

      const editCategory = document.createElement("select");
      editCategory.setAttribute("aria-label", "カテゴリ");
      for (const name of CATEGORIES) {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        option.selected = name === (task.category || "プライベート");
        editCategory.append(option);
      }

      const editPriority = document.createElement("select");
      editPriority.setAttribute("aria-label", "優先度");
      for (const name of PRIORITIES) {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = `優先度：${name}`;
        option.selected = name === (task.priority || "中");
        editPriority.append(option);
      }

      const editDeadline = document.createElement("input");
      editDeadline.type = "date";
      editDeadline.value = task.deadline || "";
      editDeadline.setAttribute("aria-label", "締切日（任意）");

      const actions = document.createElement("div");
      actions.className = "edit-actions";
      const saveButton = document.createElement("button");
      saveButton.type = "submit";
      saveButton.className = "save-button";
      saveButton.textContent = "保存";
      const cancelButton = document.createElement("button");
      cancelButton.type = "button";
      cancelButton.className = "cancel-button";
      cancelButton.textContent = "キャンセル";
      cancelButton.addEventListener("click", () => renderTasks(allTasks));
      actions.append(saveButton, cancelButton);
      editForm.append(titleInput, editCategory, editPriority, editDeadline, actions);

      editForm.addEventListener("submit", async event => {
        event.preventDefault();
        clearError();
        const updatedTitle = titleInput.value.trim();
        if (!updatedTitle) {
          showError("タスク名を入力してください。");
          titleInput.focus();
          return;
        }
        saveButton.disabled = true;
        cancelButton.disabled = true;
        try {
          await request(`/api/tasks/${task.id}`, {
            method: "PATCH",
            body: JSON.stringify({
              title: updatedTitle,
              category: editCategory.value,
              priority: editPriority.value,
              deadline: editDeadline.value || null,
            }),
          });
          await loadTasks();
        } catch (error) {
          showError(error.message);
          saveButton.disabled = false;
          cancelButton.disabled = false;
        }
      });

      details.replaceChildren(editForm);
      titleInput.focus();
      titleInput.select();
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-button";
    deleteButton.textContent = "削除";
    deleteButton.setAttribute("aria-label", `${task.title}を削除`);
    deleteButton.addEventListener("click", async () => {
      clearError();
      deleteButton.disabled = true;
      try {
        await request(`/api/tasks/${task.id}`, { method: "DELETE" });
        await loadTasks();
      } catch (error) {
        showError(error.message);
        deleteButton.disabled = false;
      }
    });

    item.append(checkbox, details, editButton, deleteButton);
    list.append(item);
  }

  updateProgress(tasks);
  categoryFilters.querySelectorAll(".filter-button").forEach(button => {
    const active = button.dataset.category === selectedCategory;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

async function loadTasks() {
  const tasks = await request("/api/tasks");
  renderTasks(tasks);
}

sortSelect.addEventListener("change", () => {
  selectedSort = sortSelect.value;
  renderTasks(allTasks);
});

categoryFilters.addEventListener("click", event => {
  const button = event.target.closest("button[data-category]");
  if (!button) return;
  selectedCategory = button.dataset.category;
  renderTasks(allTasks);
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  clearError();
  const title = input.value.trim();
  if (!title) {
    showError("タスク名を入力してください。");
    input.focus();
    return;
  }

  const submitButton = form.querySelector("button");
  submitButton.disabled = true;
  try {
    await request("/api/tasks", {
      method: "POST",
      body: JSON.stringify({
        title,
        category: categorySelect.value,
        priority: prioritySelect.value,
        deadline: deadlineInput.value || null,
      }),
    });
    input.value = "";
    deadlineInput.value = "";
    await loadTasks();
    input.focus();
  } catch (error) {
    showError(error.message);
  } finally {
    submitButton.disabled = false;
  }
});

loadTasks().catch(error => {
  showError(`${error.message} データベースの接続設定を確認してください。`);
  progressLabel.textContent = "データを読み込めません";
});
