"use strict";

const STORAGE_KEY = "rashody.expenses.v1";
const BUDGET_STORAGE_KEY = "rashody.budget.v1";
const GOALS_STORAGE_KEY = "rashody.goals.v1";
const GOAL_NAME_MAX_LENGTH = 60;
const GOAL_COMMENT_MAX_LENGTH = 120;
const CATEGORIES = new Set(["Еда", "Транспорт", "Дом", "Другое"]);
const BUDGET_FIELDS = ["food", "transport", "home", "other"];
const BUDGET_CATEGORIES = {
  food: "Еда",
  transport: "Транспорт",
  home: "Дом",
  other: "Другое"
};
const CATEGORY_ORDER = Array.from(CATEGORIES);

const form = document.querySelector("#expense-form");
const amountInput = document.querySelector("#amount");
const categoryInput = document.querySelector("#category");
const dateInput = document.querySelector("#date");
const commentInput = document.querySelector("#comment");
const formMessage = document.querySelector("#form-message");
const expenseList = document.querySelector("#expense-list");
const emptyState = document.querySelector("#empty-state");
const monthTotal = document.querySelector("#month-total");
const currentMonth = document.querySelector("#current-month");
const overviewBudget = document.querySelector("#overview-budget");
const overviewBalance = document.querySelector("#overview-balance");
const overviewBalanceLabel = document.querySelector("#overview-balance-label");
const overviewBalanceCard = document.querySelector("#overview-balance-card");
const storageWarning = document.querySelector("#storage-warning");
const reportMonth = document.querySelector("#report-month");
const reportTotal = document.querySelector("#report-total");
const reportTopCategories = document.querySelector("#report-top-categories");
const reportEmpty = document.querySelector("#report-empty");
const reportPreviousMonth = document.querySelector("#report-previous-month");
const reportPreviousTotal = document.querySelector("#report-previous-total");
const reportDifference = document.querySelector("#report-difference");
const copyReportButton = document.querySelector("#copy-report");
const copyReportMessage = document.querySelector("#copy-report-message");
const filterButtons = Array.from(document.querySelectorAll(".filter-button"));
const budgetForm = document.querySelector("#budget-form");
const budgetSettings = document.querySelector("#budget-settings");
const budgetInputs = Object.fromEntries(BUDGET_FIELDS.map((field) => [
  field,
  document.querySelector(`#budget-${field}`)
]));
const budgetMessage = document.querySelector("#budget-message");
const budgetTotal = document.querySelector("#budget-total");
const budgetStatus = Object.fromEntries(BUDGET_FIELDS.map((field) => [
  field,
  {
    limit: document.querySelector(`#budget-${field}-limit`),
    spent: document.querySelector(`#budget-${field}-spent`),
    balance: document.querySelector(`#budget-${field}-balance`),
    balanceLabel: document.querySelector(`#budget-${field}-balance-label`),
    balanceRow: document.querySelector(`#budget-${field}-balance-row`),
    progress: document.querySelector(`#budget-${field}-progress`),
    progressBar: document.querySelector(`#budget-${field}-progress-bar`),
    progressLabel: document.querySelector(`#budget-${field}-progress-label`)
  }
]));
const categoryAnalyticsEmpty = document.querySelector("#category-analytics-empty");
const categoryAnalyticsList = document.querySelector("#category-analytics-list");
const categoryAnalytics = Object.fromEntries(BUDGET_FIELDS.map((field) => [
  field,
  {
    item: document.querySelector(`.category-analytics__item--${field}`),
    amount: document.querySelector(`#analytics-${field}-amount`),
    limit: document.querySelector(`#analytics-${field}-limit`),
    balance: document.querySelector(`#analytics-${field}-balance`),
    balanceLabel: document.querySelector(`#analytics-${field}-balance-label`),
    balanceRow: document.querySelector(`#analytics-${field}-balance-row`),
    percent: document.querySelector(`#analytics-${field}-percent`),
    percentLabel: document.querySelector(`#analytics-${field}-percent-label`),
    progress: document.querySelector(`#analytics-${field}-progress`),
    bar: document.querySelector(`#analytics-${field}-bar`)
  }
]));
const goalForm = document.querySelector("#goal-form");
const goalNameInput = document.querySelector("#goal-name");
const goalTargetInput = document.querySelector("#goal-target");
const goalDeadlineInput = document.querySelector("#goal-deadline");
const goalMessage = document.querySelector("#goal-message");
const goalList = document.querySelector("#goal-list");
const goalEmpty = document.querySelector("#goal-empty");
const goalListMessage = document.querySelector("#goal-list-message");

let expenses = loadExpenses();
let budget = loadBudget();
let goals = loadGoals();
let goalItemCounter = 0;
const openGoalHistories = new Set();
let editingGoalId = null;
let activePeriod = "all";

dateInput.value = toDateInputValue(new Date());
currentMonth.textContent = new Intl.DateTimeFormat("ru-RU", {
  month: "long",
  year: "numeric"
}).format(new Date());
reportMonth.textContent = currentMonth.textContent;

fillBudgetForm();
budgetSettings.open = !hasSavedBudget();
renderBudgetTotal();
render();
goalDeadlineInput.min = toDateInputValue(addDays(startOfDay(new Date()), 1));
renderGoals();

goalForm.addEventListener("submit", (event) => {
  event.preventDefault();
  clearGoalErrors();

  const { name, targetCents, deadline, errors } = validateGoalFields(
    goalNameInput.value,
    goalTargetInput.value,
    goalDeadlineInput.value
  );
  const inputs = { name: goalNameInput, target: goalTargetInput, deadline: goalDeadlineInput };
  let firstInvalidField = null;

  for (const field of ["name", "target", "deadline"]) {
    if (errors[field]) {
      showError(inputs[field], errors[field]);
      firstInvalidField ||= inputs[field];
    }
  }

  if (firstInvalidField) {
    goalMessage.textContent = "Проверьте заполнение формы.";
    goalMessage.classList.add("is-error");
    firstInvalidField.focus();
    return;
  }

  const goal = {
    id: createId(),
    name,
    targetCents,
    deadline,
    createdAt: Date.now(),
    operations: []
  };
  const nextGoals = [goal, ...goals];

  if (!saveGoals(nextGoals)) {
    goalMessage.textContent = "Цель не сохранена. Разрешите браузеру хранить данные и попробуйте снова.";
    goalMessage.classList.add("is-error");
    return;
  }

  goals = nextGoals;
  renderGoals();
  goalForm.reset();
  goalMessage.textContent = "Цель создана";
  goalNameInput.focus();
});

budgetForm.addEventListener("submit", (event) => {
  event.preventDefault();
  clearBudgetErrors();

  const nextBudget = {};
  let firstInvalidField = null;

  for (const field of BUDGET_FIELDS) {
    const input = budgetInputs[field];
    const amountCents = parseAmountToCents(input.value);

    if (amountCents === null) {
      showError(input, getAmountError(input.value));
      firstInvalidField ||= input;
      continue;
    }

    nextBudget[field] = amountCents;
  }

  if (firstInvalidField) {
    budgetMessage.textContent = "Проверьте лимиты.";
    budgetMessage.classList.add("is-error");
    firstInvalidField.focus();
    return;
  }

  if (!saveBudget(nextBudget)) {
    budgetMessage.textContent = "Лимиты не сохранены. Разрешите браузеру хранить данные и попробуйте снова.";
    budgetMessage.classList.add("is-error");
    return;
  }

  budget = nextBudget;
  renderBudgetTotal();
  renderOverview();
  renderBudgetStatus();
  budgetMessage.textContent = "Лимиты сохранены.";
  budgetSettings.open = false;
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  clearErrors();

  const amountCents = parseAmountToCents(amountInput.value);
  const category = categoryInput.value;
  const date = dateInput.value;
  const comment = commentInput.value.trim();
  let firstInvalidField = null;

  if (amountCents === null) {
    showError(amountInput, getAmountError(amountInput.value));
    firstInvalidField = amountInput;
  }

  if (!CATEGORIES.has(category)) {
    showError(categoryInput, "Выберите категорию.");
    firstInvalidField ||= categoryInput;
  }

  if (!isValidDateValue(date)) {
    showError(dateInput, "Укажите корректную дату.");
    firstInvalidField ||= dateInput;
  }

  if (firstInvalidField) {
    formMessage.textContent = "Проверьте заполнение формы.";
    formMessage.classList.add("is-error");
    firstInvalidField.focus();
    return;
  }

  const expense = {
    id: createId(),
    amountCents,
    category,
    date,
    comment,
    createdAt: Date.now()
  };

  const nextExpenses = [expense, ...expenses];

  if (!saveExpenses(nextExpenses)) {
    formMessage.textContent = "Трата не сохранена. Разрешите браузеру хранить данные и попробуйте снова.";
    formMessage.classList.add("is-error");
    return;
  }

  expenses = nextExpenses;
  render();

  form.reset();
  dateInput.value = toDateInputValue(new Date());
  formMessage.textContent = "Трата добавлена.";
  amountInput.focus();
});

for (const button of filterButtons) {
  button.addEventListener("click", () => {
    activePeriod = button.dataset.period;

    for (const item of filterButtons) {
      const isActive = item === button;
      item.classList.toggle("is-active", isActive);
      item.setAttribute("aria-pressed", String(isActive));
    }

    renderList();
  });
}

copyReportButton.addEventListener("click", async () => {
  copyReportMessage.textContent = "";
  copyReportMessage.classList.remove("is-error");

  try {
    await copyReportText(buildMonthlyReportText());
    copyReportMessage.textContent = "Отчёт скопирован";
  } catch (error) {
    copyReportMessage.textContent = "Не удалось скопировать отчёт";
    copyReportMessage.classList.add("is-error");
  }
});

function render() {
  renderOverview();
  renderMonthlyReport();
  renderBudgetStatus();
  renderCategoryAnalytics();
  renderList();
}

function renderOverview() {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthIndex = now.getMonth();
  const spentCents = expenses.reduce((total, expense) => {
    const expenseDate = parseLocalDate(expense.date);

    if (
      expenseDate &&
      expenseDate.getFullYear() === currentYear &&
      expenseDate.getMonth() === currentMonthIndex
    ) {
      return total + BigInt(expense.amountCents);
    }

    return total;
  }, 0n);
  const budgetCents = BUDGET_FIELDS.reduce((total, field) => {
    return total + BigInt(budget[field] || 0);
  }, 0n);
  const balanceCents = budgetCents - spentCents;
  const isOverBudget = balanceCents < 0n;

  monthTotal.textContent = formatBigIntAmount(spentCents);
  overviewBudget.textContent = formatBigIntAmount(budgetCents);
  overviewBalance.textContent = formatBigIntAmount(isOverBudget ? -balanceCents : balanceCents);
  overviewBalanceLabel.textContent = isOverBudget ? "Перерасход" : "Осталось";
  overviewBalanceCard.classList.toggle("is-over-budget", isOverBudget);
}

function renderMonthlyReport() {
  const now = new Date();
  const previousMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const spending = getMonthSpendingByCategoryAsBigInt(now);
  const previousSpending = getMonthSpendingByCategoryAsBigInt(previousMonthDate);
  const totalCents = CATEGORY_ORDER.reduce((total, category) => {
    return total + spending[category];
  }, 0n);
  const previousTotalCents = CATEGORY_ORDER.reduce((total, category) => {
    return total + previousSpending[category];
  }, 0n);
  const topCategories = CATEGORY_ORDER
    .map((category, order) => ({ category, order, amountCents: spending[category] }))
    .filter((item) => item.amountCents > 0n)
    .sort((first, second) => {
      if (first.amountCents === second.amountCents) {
        return first.order - second.order;
      }

      return first.amountCents > second.amountCents ? -1 : 1;
    })
    .slice(0, 3);

  reportTotal.textContent = formatBigIntAmount(totalCents);
  reportTopCategories.replaceChildren();

  for (const item of topCategories) {
    const listItem = document.createElement("li");
    const category = document.createElement("span");
    const amount = document.createElement("strong");

    category.textContent = item.category;
    amount.textContent = formatBigIntAmount(item.amountCents) + " ₸";
    listItem.append(category, amount);
    reportTopCategories.append(listItem);
  }

  reportTopCategories.hidden = topCategories.length === 0;
  reportEmpty.hidden = topCategories.length > 0;
  reportPreviousMonth.textContent = new Intl.DateTimeFormat("ru-RU", {
    month: "long",
    year: "numeric"
  }).format(previousMonthDate);
  reportPreviousTotal.textContent = formatBigIntAmount(previousTotalCents);
  reportDifference.textContent = formatMonthlyDifference(totalCents, previousTotalCents);
}

function getMonthSpendingByCategoryAsBigInt(monthDate) {
  const spending = Object.fromEntries(CATEGORY_ORDER.map((category) => [category, 0n]));

  for (const expense of expenses) {
    const expenseDate = parseLocalDate(expense.date);

    if (
      expenseDate &&
      expenseDate.getFullYear() === monthDate.getFullYear() &&
      expenseDate.getMonth() === monthDate.getMonth()
    ) {
      spending[expense.category] += BigInt(expense.amountCents);
    }
  }

  return spending;
}

function formatMonthlyDifference(currentTotalCents, previousTotalCents) {
  if (previousTotalCents === 0n) {
    return currentTotalCents === 0n
      ? "В обоих месяцах расходов не было."
      : "В прошлом месяце расходов не было.";
  }

  const differenceCents = currentTotalCents - previousTotalCents;
  const absoluteDifferenceCents = differenceCents < 0n ? -differenceCents : differenceCents;
  const percentage = (absoluteDifferenceCents * 100n + previousTotalCents / 2n) / previousTotalCents;

  if (differenceCents === 0n) {
    return "Без изменений: 0,00 ₸ (0%).";
  }

  const direction = differenceCents > 0n ? "больше" : "меньше";
  const percentageSign = differenceCents > 0n ? "+" : "−";

  return `На ${formatBigIntAmount(absoluteDifferenceCents)} ₸ ${direction} прошлого месяца (${percentageSign}${percentage}%).`;
}

function buildMonthlyReportText() {
  const categoryLines = Array.from(reportTopCategories.children, (item, index) => {
    const category = item.querySelector("span").textContent;
    const amount = item.querySelector("strong").textContent;
    return `${index + 1}. ${category} — ${amount}`;
  });
  const comparison = reportDifference.textContent.replace(/\.$/, "");
  const comparisonText = comparison.charAt(0).toLocaleLowerCase("ru-RU") + comparison.slice(1);

  return [
    `Отчёт за ${reportMonth.textContent}`,
    `Итого: ${reportTotal.textContent} ₸`,
    "Топ категорий:",
    ...(categoryLines.length > 0 ? categoryLines : ["Нет расходов"]),
    `Сравнение: ${comparisonText}`
  ].join("\n");
}

async function copyReportText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textArea = document.createElement("textarea");
  textArea.value = text;
  textArea.setAttribute("readonly", "");
  textArea.style.position = "fixed";
  textArea.style.opacity = "0";
  document.body.append(textArea);
  textArea.select();

  try {
    if (!document.execCommand("copy")) {
      throw new Error("Copy command failed");
    }
  } finally {
    textArea.remove();
  }
}

function fillBudgetForm() {
  for (const field of BUDGET_FIELDS) {
    const amountCents = budget[field];
    budgetInputs[field].value = Number.isSafeInteger(amountCents)
      ? formatAmount(amountCents)
      : "";
  }
}

function renderBudgetTotal() {
  const totalCents = BUDGET_FIELDS.reduce((total, field) => {
    return total + BigInt(budget[field] || 0);
  }, 0n);

  budgetTotal.textContent = formatBigIntAmount(totalCents);
}

function renderBudgetStatus() {
  const spending = getMonthSpendingByCategoryAsBigInt(new Date());

  for (const field of BUDGET_FIELDS) {
    const status = budgetStatus[field];
    const spentCents = spending[BUDGET_CATEGORIES[field]];
    const limitCents = BigInt(budget[field] || 0);
    const balanceCents = limitCents - spentCents;
    const isOverBudget = balanceCents < 0n;
    const usedPercent = limitCents > 0n
      ? (spentCents * 100n + limitCents / 2n) / limitCents
      : 0n;
    const cappedPercent = usedPercent > 100n ? 100 : Number(usedPercent);

    status.limit.textContent = formatBigIntAmount(limitCents);
    status.spent.textContent = formatBigIntAmount(spentCents);
    status.balance.textContent = formatBigIntAmount(isOverBudget ? -balanceCents : balanceCents);
    status.balanceLabel.textContent = isOverBudget ? "Перерасход" : "Осталось";
    status.balanceRow.classList.toggle("is-over-budget", isOverBudget);
    status.progressBar.style.width = `${cappedPercent}%`;
    status.progress.setAttribute("aria-valuenow", String(cappedPercent));
    status.progress.classList.toggle("is-warning", !isOverBudget && usedPercent >= 80n);
    status.progress.classList.toggle("is-over-budget", isOverBudget);
    status.progressLabel.textContent = `Использовано ${usedPercent}%`;
  }
}

function hasSavedBudget() {
  return BUDGET_FIELDS.every((field) => Number.isSafeInteger(budget[field]) && budget[field] > 0);
}

function renderCategoryAnalytics() {
  const spending = getMonthSpendingByCategoryAsBigInt(new Date());
  const totalCents = CATEGORY_ORDER.reduce((total, category) => {
    return total + spending[category];
  }, 0n);

  for (const field of BUDGET_FIELDS) {
    const analytics = categoryAnalytics[field];
    const amountCents = spending[BUDGET_CATEGORIES[field]];
    const limitCents = BigInt(budget[field] || 0);
    const balanceCents = limitCents - amountCents;
    const isOverBudget = balanceCents < 0n;
    const usedPercent = limitCents > 0n
      ? (amountCents * 100n + limitCents / 2n) / limitCents
      : 0n;
    const cappedPercent = usedPercent > 100n ? 100 : Number(usedPercent);

    analytics.amount.textContent = formatBigIntAmount(amountCents);
    analytics.limit.textContent = formatBigIntAmount(limitCents);
    analytics.balance.textContent = formatBigIntAmount(isOverBudget ? -balanceCents : balanceCents);
    analytics.balanceLabel.textContent = isOverBudget ? "Перерасход" : "Осталось";
    analytics.balanceRow.classList.toggle("is-over-budget", isOverBudget);
    analytics.percent.textContent = String(usedPercent);
    analytics.percentLabel.textContent = String(usedPercent);
    analytics.bar.style.width = `${cappedPercent}%`;
    analytics.progress.setAttribute("aria-valuenow", String(cappedPercent));
    analytics.item.classList.toggle("is-warning", !isOverBudget && usedPercent >= 80n);
    analytics.item.classList.toggle("is-over-budget", isOverBudget);
  }

  categoryAnalyticsEmpty.hidden = totalCents > 0n;
  categoryAnalyticsList.hidden = totalCents === 0n;
}

function getCurrentMonthSpendingByCategory() {
  const now = new Date();
  const spending = Object.fromEntries(Array.from(CATEGORIES, (category) => [category, 0]));

  for (const expense of expenses) {
    const expenseDate = parseLocalDate(expense.date);

    if (
      expenseDate &&
      expenseDate.getFullYear() === now.getFullYear() &&
      expenseDate.getMonth() === now.getMonth()
    ) {
      spending[expense.category] += expense.amountCents;
    }
  }

  return spending;
}

function renderGoals() {
  const drafts = collectGoalDrafts();
  showGoalListMessage("");
  goalList.replaceChildren();

  for (const goal of goals) {
    const item = createGoalItem(goal);
    restoreGoalDraft(item, drafts.get(goal.id));
    goalList.append(item);
  }

  goalEmpty.hidden = goals.length > 0;
  goalList.hidden = goals.length === 0;
}

function collectGoalDrafts() {
  const drafts = new Map();

  for (const item of goalList.children) {
    const values = {};

    for (const input of item.querySelectorAll("form input")) {
      values[`${input.form.className}:${input.name}`] = input.value;
    }

    drafts.set(item.dataset.goalId, values);
  }

  return drafts;
}

function restoreGoalDraft(item, values) {
  if (!values) {
    return;
  }

  for (const input of item.querySelectorAll("form input")) {
    const key = `${input.form.className}:${input.name}`;

    if (key in values) {
      input.value = values[key];
    }
  }
}

function createGoalItem(goal) {
  const targetCents = BigInt(goal.targetCents);
  const savedCents = getGoalSavedCents(goal);
  const remainingCents = targetCents - savedCents;
  const isReached = remainingCents <= 0n;
  const percent = savedCents > 0n ? (savedCents * 100n) / targetCents : 0n;
  const cappedPercent = percent > 100n ? 100 : Number(percent);
  const titleId = `goal-${goal.id}-title`;

  const item = document.createElement("li");
  item.className = "goal-item";
  item.classList.toggle("is-reached", isReached);
  item.setAttribute("aria-labelledby", titleId);
  item.dataset.goalId = goal.id;

  const header = document.createElement("div");
  header.className = "goal-item__header";

  const title = document.createElement("h3");
  title.className = "goal-item__title";
  title.id = titleId;
  title.textContent = goal.name;

  const deadline = document.createElement("p");
  deadline.className = "goal-item__deadline";
  const deadlineTime = document.createElement("time");
  deadlineTime.dateTime = goal.deadline;
  deadlineTime.textContent = formatDate(goal.deadline);
  deadline.append("Срок: ", deadlineTime);

  header.append(title, deadline);

  if (editingGoalId === goal.id) {
    item.classList.add("is-editing");
    item.append(header, createGoalEditForm(goal));
    return item;
  }

  const metrics = document.createElement("div");
  metrics.className = "goal-item__metrics";
  metrics.append(
    createGoalMetric("Цель", targetCents),
    createGoalMetric("Накоплено", savedCents)
  );

  if (isReached) {
    const reached = document.createElement("p");
    reached.className = "goal-item__status";
    reached.textContent = "✓ Цель достигнута";
    metrics.append(reached);

    if (remainingCents < 0n) {
      metrics.append(createGoalMetric("Сверх цели", -remainingCents));
    }
  } else {
    metrics.append(createGoalMetric("Осталось", remainingCents));
  }

  const progress = document.createElement("div");
  progress.className = "goal-item__progress";
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-label", `Прогресс цели «${goal.name}»`);
  progress.setAttribute("aria-valuemin", "0");
  progress.setAttribute("aria-valuemax", "100");
  progress.setAttribute("aria-valuenow", String(cappedPercent));

  const bar = document.createElement("span");
  bar.style.width = `${cappedPercent}%`;
  progress.append(bar);

  const progressLabel = document.createElement("p");
  progressLabel.className = "goal-item__progress-label";
  progressLabel.textContent = `Прогресс ${cappedPercent}%`;

  item.append(header, metrics, progress, progressLabel);

  if (!isReached) {
    item.append(createGoalPlan(goal, remainingCents));
  }

  item.append(createGoalOperationForm(goal), createGoalHistory(goal), createGoalActions(goal));
  return item;
}

function validateGoalFields(rawName, rawTarget, deadline) {
  const name = rawName.trim();
  const targetCents = parseAmountToCents(rawTarget);
  const errors = {};

  if (name.length === 0) {
    errors.name = "Введите название цели.";
  } else if (name.length > GOAL_NAME_MAX_LENGTH) {
    errors.name = `Название — не длиннее ${GOAL_NAME_MAX_LENGTH} символов.`;
  }

  if (targetCents === null) {
    errors.target = getAmountError(rawTarget);
  }

  if (!isValidDateValue(deadline)) {
    errors.deadline = "Укажите срок.";
  } else if (!isFutureDate(deadline)) {
    errors.deadline = "Срок должен быть позже сегодняшнего дня.";
  }

  return { name, targetCents, deadline, errors };
}

function createGoalActions(goal) {
  const actions = document.createElement("div");
  actions.className = "goal-item__actions";

  const editButton = document.createElement("button");
  editButton.className = "goal-item__edit";
  editButton.type = "button";
  editButton.textContent = "Изменить";
  editButton.setAttribute("aria-label", `Изменить цель «${goal.name}»`);
  editButton.addEventListener("click", () => {
    editingGoalId = goal.id;
    goalListMessage.textContent = "";
    goalListMessage.classList.remove("is-error");
    renderGoals();
    const editForm = findGoalItem(goal.id).querySelector(".goal-edit input");
    editForm.focus();
  });

  const deleteButton = document.createElement("button");
  deleteButton.className = "goal-item__delete";
  deleteButton.type = "button";
  deleteButton.textContent = "Удалить цель";
  deleteButton.setAttribute("aria-label", `Удалить цель «${goal.name}»`);
  deleteButton.addEventListener("click", () => deleteGoal(goal));

  actions.append(editButton, deleteButton);
  return actions;
}

function createGoalEditForm(goal) {
  const idPrefix = `goal-edit-${goalItemCounter += 1}`;
  const form = document.createElement("form");
  form.className = "goal-edit";
  form.noValidate = true;
  form.setAttribute("aria-label", `Изменение цели «${goal.name}»`);

  const grid = document.createElement("div");
  grid.className = "goal-operation__grid";

  const name = createGoalOperationField(idPrefix, "name", "Название");
  name.field.classList.add("field--wide");
  name.input.type = "text";
  name.input.maxLength = GOAL_NAME_MAX_LENGTH;
  name.input.autocomplete = "off";
  name.input.value = goal.name;

  const target = createGoalOperationField(idPrefix, "target", "Целевая сумма");
  target.input.type = "text";
  target.input.inputMode = "decimal";
  target.input.autocomplete = "off";
  target.input.value = formatAmountForInput(goal.targetCents);
  const targetWrapper = document.createElement("div");
  targetWrapper.className = "amount-field";
  const currency = document.createElement("span");
  currency.setAttribute("aria-hidden", "true");
  currency.textContent = "₸";
  target.input.replaceWith(targetWrapper);
  targetWrapper.append(target.input, currency);

  const deadline = createGoalOperationField(idPrefix, "deadline", "Срок");
  deadline.input.type = "date";
  deadline.input.min = toDateInputValue(addDays(startOfDay(new Date()), 1));
  deadline.input.value = goal.deadline;

  grid.append(name.field, target.field, deadline.field);

  const message = document.createElement("p");
  message.className = "form-message";
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");

  const actions = document.createElement("div");
  actions.className = "goal-operation__actions";
  const saveButton = document.createElement("button");
  saveButton.className = "primary-button";
  saveButton.type = "submit";
  saveButton.textContent = "Сохранить";
  const cancelButton = document.createElement("button");
  cancelButton.className = "goal-operation__withdraw";
  cancelButton.type = "button";
  cancelButton.textContent = "Отмена";
  actions.append(saveButton, cancelButton);

  form.append(grid, message, actions);

  cancelButton.addEventListener("click", () => {
    editingGoalId = null;
    renderGoals();
    findGoalItem(goal.id).querySelector(".goal-item__edit").focus();
  });

  form.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      cancelButton.click();
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const parts = { name, target, deadline };
    let firstInvalid = null;

    message.textContent = "";
    message.classList.remove("is-error");

    for (const item of Object.values(parts)) {
      item.input.removeAttribute("aria-invalid");
      item.error.textContent = "";
    }

    const result = validateGoalFields(name.input.value, target.input.value, deadline.input.value);

    for (const field of ["name", "target", "deadline"]) {
      if (result.errors[field]) {
        setFieldError(parts[field], result.errors[field]);
        firstInvalid ||= parts[field].input;
      }
    }

    if (firstInvalid) {
      message.textContent = "Проверьте заполнение формы.";
      message.classList.add("is-error");
      firstInvalid.focus();
      return;
    }

    const nextGoals = goals.map((item) => (
      item.id === goal.id
        ? { ...item, name: result.name, targetCents: result.targetCents, deadline: result.deadline }
        : item
    ));

    if (!saveGoals(nextGoals)) {
      message.textContent = "Цель не изменена. Разрешите браузеру хранить данные и попробуйте снова.";
      message.classList.add("is-error");
      return;
    }

    goals = nextGoals;
    editingGoalId = null;
    renderGoals();
    showGoalListMessage("Цель изменена");
    findGoalItem(goal.id).querySelector(".goal-item__edit").focus();
  });

  return form;
}

function deleteGoal(goal) {
  const shouldDelete = window.confirm(`Удалить цель «${goal.name}» вместе со всей историей?`);

  if (!shouldDelete) {
    return;
  }

  const nextGoals = goals.filter((item) => item.id !== goal.id);

  if (!saveGoals(nextGoals)) {
    showGoalListMessage("Цель не удалена. Разрешите браузеру хранить данные и попробуйте снова.", true);
    return;
  }

  goals = nextGoals;
  openGoalHistories.delete(goal.id);

  if (editingGoalId === goal.id) {
    editingGoalId = null;
  }

  renderGoals();
  showGoalListMessage("Цель удалена");
  goalListMessage.focus();
}

function showGoalListMessage(text, isError = false) {
  goalListMessage.textContent = text;
  goalListMessage.classList.toggle("is-error", isError);
}

function findGoalItem(goalId) {
  return Array.from(goalList.children).find((item) => item.dataset.goalId === goalId);
}

function formatAmountForInput(amountCents) {
  const wholePart = Math.trunc(amountCents / 100);
  const fractionPart = amountCents % 100;

  return fractionPart === 0
    ? String(wholePart)
    : `${wholePart},${String(fractionPart).padStart(2, "0")}`;
}

function createGoalHistory(goal) {
  const history = document.createElement("details");
  history.className = "goal-history";
  history.open = openGoalHistories.has(goal.id);
  history.addEventListener("toggle", () => {
    if (history.open) {
      openGoalHistories.add(goal.id);
    } else {
      openGoalHistories.delete(goal.id);
    }
  });

  const summary = document.createElement("summary");
  summary.textContent = `История (${goal.operations.length})`;
  history.append(summary);

  if (goal.operations.length === 0) {
    const empty = document.createElement("p");
    empty.className = "goal-history__empty";
    empty.textContent = "Операций пока нет";
    history.append(empty);
    return history;
  }

  const list = document.createElement("ul");
  list.className = "goal-history__list";
  const operations = [...goal.operations].sort((first, second) => {
    if (first.date !== second.date) {
      return first.date < second.date ? 1 : -1;
    }

    return second.createdAt - first.createdAt;
  });

  for (const operation of operations) {
    const isWithdraw = operation.type === "withdraw";
    const row = document.createElement("li");
    row.className = `goal-history__item goal-history__item--${operation.type}`;

    const date = document.createElement("time");
    date.className = "goal-history__date";
    date.dateTime = operation.date;
    date.textContent = formatDate(operation.date);

    const type = document.createElement("span");
    type.className = "goal-history__type";
    type.textContent = isWithdraw ? "Снятие" : "Пополнение";

    const amount = document.createElement("strong");
    amount.className = "goal-history__amount";
    amount.textContent = `${isWithdraw ? "−" : "+"}${formatAmount(operation.amountCents)} ₸`;

    row.append(date, type, amount);

    if (operation.comment) {
      const comment = document.createElement("span");
      comment.className = "goal-history__comment";
      comment.textContent = operation.comment;
      row.append(comment);
    }

    list.append(row);
  }

  history.append(list);
  return history;
}

function createGoalPlan(goal, remainingCents) {
  const plan = document.createElement("div");
  plan.className = "goal-item__plan";
  const daysLeft = getDaysUntil(goal.deadline);

  if (daysLeft <= 0) {
    plan.classList.add("is-overdue");
    const status = document.createElement("p");
    status.className = "goal-item__overdue";
    status.textContent = "⚠ Срок прошёл";
    plan.append(status);
    return plan;
  }

  const weeksLeft = BigInt(Math.ceil(daysLeft / 7));
  const monthsLeft = BigInt(Math.ceil(daysLeft / 30));

  plan.append(
    createGoalMetric("В неделю", divideRoundingUp(remainingCents, weeksLeft)),
    createGoalMetric("В месяц", divideRoundingUp(remainingCents, monthsLeft))
  );
  return plan;
}

function getDaysUntil(dateValue) {
  const date = parseLocalDate(dateValue);
  const today = startOfDay(new Date());
  const dateUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());

  return Math.round((dateUtc - todayUtc) / 86400000);
}

function divideRoundingUp(amountCents, parts) {
  return (amountCents + parts - 1n) / parts;
}

function createGoalOperationForm(goal) {
  const idPrefix = `goal-op-${goalItemCounter += 1}`;
  const form = document.createElement("form");
  form.className = "goal-operation";
  form.noValidate = true;
  form.setAttribute("aria-label", `Операция по цели «${goal.name}»`);

  const grid = document.createElement("div");
  grid.className = "goal-operation__grid";

  const amount = createGoalOperationField(idPrefix, "amount", "Сумма");
  amount.input.type = "text";
  amount.input.inputMode = "decimal";
  amount.input.autocomplete = "off";
  amount.input.placeholder = "0,00";
  const amountWrapper = document.createElement("div");
  amountWrapper.className = "amount-field";
  const currency = document.createElement("span");
  currency.setAttribute("aria-hidden", "true");
  currency.textContent = "₸";
  amount.input.replaceWith(amountWrapper);
  amountWrapper.append(amount.input, currency);

  const date = createGoalOperationField(idPrefix, "date", "Дата");
  date.input.type = "date";
  date.input.value = toDateInputValue(new Date());

  const comment = createGoalOperationField(idPrefix, "comment", "Комментарий");
  comment.field.classList.add("field--wide");
  comment.input.type = "text";
  comment.input.maxLength = GOAL_COMMENT_MAX_LENGTH;
  comment.input.autocomplete = "off";
  comment.input.placeholder = "Необязательно";

  grid.append(amount.field, date.field, comment.field);

  const message = document.createElement("p");
  message.className = "form-message goal-operation__message";
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");

  const actions = document.createElement("div");
  actions.className = "goal-operation__actions";
  const depositButton = document.createElement("button");
  depositButton.className = "primary-button";
  depositButton.type = "submit";
  depositButton.value = "deposit";
  depositButton.textContent = "Пополнить";
  const withdrawButton = document.createElement("button");
  withdrawButton.className = "goal-operation__withdraw";
  withdrawButton.type = "submit";
  withdrawButton.value = "withdraw";
  withdrawButton.textContent = "Снять";
  actions.append(depositButton, withdrawButton);

  form.append(grid, message, actions);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const type = event.submitter && event.submitter.value === "withdraw" ? "withdraw" : "deposit";
    const fields = [amount, date, comment];

    message.textContent = "";
    message.classList.remove("is-error");
    for (const item of fields) {
      item.input.removeAttribute("aria-invalid");
      item.error.textContent = "";
    }

    const amountCents = parseAmountToCents(amount.input.value);
    const dateValue = date.input.value;
    const commentValue = comment.input.value.trim();
    let firstInvalid = null;

    if (amountCents === null) {
      setFieldError(amount, getAmountError(amount.input.value));
      firstInvalid = amount.input;
    } else if (type === "withdraw" && BigInt(amountCents) > getGoalSavedCents(goal)) {
      setFieldError(amount, "Нельзя снять больше, чем накоплено.");
      firstInvalid = amount.input;
    }

    if (!isValidDateValue(dateValue)) {
      setFieldError(date, "Укажите корректную дату.");
      firstInvalid ||= date.input;
    }

    if (commentValue.length > GOAL_COMMENT_MAX_LENGTH) {
      setFieldError(comment, `Комментарий — не длиннее ${GOAL_COMMENT_MAX_LENGTH} символов.`);
      firstInvalid ||= comment.input;
    }

    if (firstInvalid) {
      message.textContent = "Операция не сохранена.";
      message.classList.add("is-error");
      firstInvalid.focus();
      return;
    }

    const operation = {
      id: createId(),
      type,
      amountCents,
      date: dateValue,
      comment: commentValue,
      createdAt: Date.now()
    };
    const nextGoals = goals.map((item) => (
      item.id === goal.id
        ? { ...item, operations: [...item.operations, operation] }
        : item
    ));

    if (!saveGoals(nextGoals)) {
      message.textContent = "Операция не сохранена. Разрешите браузеру хранить данные и попробуйте снова.";
      message.classList.add("is-error");
      return;
    }

    goals = nextGoals;
    amount.input.value = "";
    date.input.value = toDateInputValue(new Date());
    comment.input.value = "";
    renderGoals();

    const updatedItem = Array.from(goalList.children).find((item) => item.dataset.goalId === goal.id);

    if (updatedItem) {
      updatedItem.querySelector(".goal-operation__message").textContent = type === "withdraw"
        ? "Снятие сохранено"
        : "Пополнение сохранено";
      updatedItem.querySelector(".goal-operation input").focus();
    }
  });

  return form;
}

function createGoalOperationField(idPrefix, name, labelText) {
  const field = document.createElement("div");
  field.className = "field";
  const label = document.createElement("label");
  const input = document.createElement("input");
  const error = document.createElement("p");

  input.id = `${idPrefix}-${name}`;
  input.name = name;
  error.id = `${input.id}-error`;
  error.className = "field-error";
  input.setAttribute("aria-describedby", error.id);
  label.htmlFor = input.id;
  label.textContent = labelText;
  field.append(label, input, error);

  return { field, input, error };
}

function setFieldError(fieldParts, text) {
  fieldParts.input.setAttribute("aria-invalid", "true");
  fieldParts.error.textContent = text;
}

function createGoalMetric(label, amountCents) {
  const row = document.createElement("p");
  const name = document.createElement("span");
  const value = document.createElement("strong");

  name.textContent = label;
  value.textContent = `${formatBigIntAmount(amountCents)} ₸`;
  row.append(name, value);
  return row;
}

function getGoalSavedCents(goal) {
  return goal.operations.reduce((total, operation) => {
    const amountCents = BigInt(operation.amountCents);
    return operation.type === "withdraw" ? total - amountCents : total + amountCents;
  }, 0n);
}

function isFutureDate(value) {
  const date = parseLocalDate(value);
  return date !== null && date > startOfDay(new Date());
}

function addDays(date, days) {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate;
}

function clearGoalErrors() {
  goalMessage.textContent = "";
  goalMessage.classList.remove("is-error");

  for (const input of [goalNameInput, goalTargetInput, goalDeadlineInput]) {
    input.removeAttribute("aria-invalid");
    document.querySelector(`#${input.id}-error`).textContent = "";
  }
}

function renderList() {
  expenseList.replaceChildren();
  const visibleExpenses = expenses.filter(matchesActivePeriod);

  for (const expense of visibleExpenses) {
    const item = document.createElement("li");
    item.className = "expense-item";

    const category = document.createElement("p");
    category.className = "expense-item__category";
    category.textContent = expense.category;

    const amount = document.createElement("p");
    amount.className = "expense-item__amount";
    amount.textContent = `${formatAmount(expense.amountCents)} ₸`;

    const details = document.createElement("p");
    details.className = "expense-item__details";

    const date = document.createElement("time");
    date.dateTime = expense.date;
    date.textContent = formatDate(expense.date);
    details.append(date);

    if (expense.comment) {
      const comment = document.createElement("span");
      comment.className = "expense-item__comment";
      comment.textContent = expense.comment;
      details.append(comment);
    }

    const deleteButton = document.createElement("button");
    deleteButton.className = "expense-item__delete";
    deleteButton.type = "button";
    deleteButton.textContent = "Удалить";
    deleteButton.setAttribute(
      "aria-label",
      `Удалить трату ${formatAmount(expense.amountCents)} ₸, ${expense.category}, ${formatDate(expense.date)}`
    );
    deleteButton.addEventListener("click", () => deleteExpense(expense));

    item.append(category, amount, details, deleteButton);
    expenseList.append(item);
  }

  emptyState.hidden = visibleExpenses.length > 0;
  emptyState.textContent = expenses.length === 0
    ? "Трат пока нет."
    : "За выбранный период трат нет.";
}

function deleteExpense(expense) {
  const shouldDelete = window.confirm(
    `Удалить трату ${formatAmount(expense.amountCents)} ₸ в категории «${expense.category}»?`
  );

  if (!shouldDelete) {
    return;
  }

  formMessage.textContent = "";
  formMessage.classList.remove("is-error");

  const nextExpenses = expenses.filter((item) => item !== expense);

  if (!saveExpenses(nextExpenses)) {
    storageWarning.textContent = "Трата не удалена. Разрешите браузеру хранить данные и попробуйте снова.";
    return;
  }

  expenses = nextExpenses;
  render();
}

function matchesActivePeriod(expense) {
  if (activePeriod === "all") {
    return true;
  }

  const expenseDate = parseLocalDate(expense.date);

  if (!expenseDate) {
    return false;
  }

  const today = startOfDay(new Date());

  if (activePeriod === "month") {
    return expenseDate.getFullYear() === today.getFullYear()
      && expenseDate.getMonth() === today.getMonth();
  }

  const daysByPeriod = { day: 1, "7days": 7, "14days": 14 };
  const periodDays = daysByPeriod[activePeriod];
  const firstDay = new Date(today);
  firstDay.setDate(firstDay.getDate() - periodDays + 1);

  return expenseDate >= firstDay && expenseDate <= today;
}

function parseAmountToCents(rawValue) {
  const normalized = rawValue.trim().replace(",", ".");

  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const [wholePart, fractionPart = ""] = normalized.split(".");
  const cents = Number(wholePart) * 100 + Number(fractionPart.padEnd(2, "0"));

  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

function getAmountError(rawValue) {
  const normalized = rawValue.trim().replace(",", ".");
  const isTooLarge = /^\d+(?:\.\d{1,2})?$/.test(normalized) && /[1-9]/.test(normalized);

  return isTooLarge
    ? `Сумма слишком большая: не больше ${formatBigIntAmount(BigInt(Number.MAX_SAFE_INTEGER))} ₸.`
    : "Введите сумму больше нуля, не более двух знаков после запятой.";
}

function formatAmount(amountCents) {
  return new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amountCents / 100);
}

function formatBigIntAmount(amountCents) {
  const isNegative = amountCents < 0n;
  const absoluteCents = isNegative ? -amountCents : amountCents;
  const wholePart = absoluteCents / 100n;
  const fractionPart = String(absoluteCents % 100n).padStart(2, "0");
  const formattedWholePart = new Intl.NumberFormat("ru-RU").format(wholePart);

  return `${isNegative ? "-" : ""}${formattedWholePart},${fractionPart}`;
}

function formatDate(dateValue) {
  const date = parseLocalDate(dateValue);

  return date
    ? new Intl.DateTimeFormat("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      }).format(date)
    : dateValue;
}

function isValidDateValue(value) {
  return parseLocalDate(value) !== null;
}

function parseLocalDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, monthIndex, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== monthIndex ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function showError(input, message) {
  input.setAttribute("aria-invalid", "true");
  document.querySelector(`#${input.id}-error`).textContent = message;
}

function clearErrors() {
  formMessage.textContent = "";
  formMessage.classList.remove("is-error");

  for (const input of [amountInput, categoryInput, dateInput]) {
    input.removeAttribute("aria-invalid");
    document.querySelector(`#${input.id}-error`).textContent = "";
  }
}

function clearBudgetErrors() {
  budgetMessage.textContent = "";
  budgetMessage.classList.remove("is-error");

  for (const field of BUDGET_FIELDS) {
    const input = budgetInputs[field];
    input.removeAttribute("aria-invalid");
    document.querySelector(`#${input.id}-error`).textContent = "";
  }
}

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadExpenses() {
  try {
    const storedValue = localStorage.getItem(STORAGE_KEY);

    if (!storedValue) {
      return [];
    }

    const parsedValue = JSON.parse(storedValue);

    if (!Array.isArray(parsedValue)) {
      return [];
    }

    return parsedValue.filter(isStoredExpense);
  } catch (error) {
    showStorageWarning();
    return [];
  }
}

function saveExpenses(nextExpenses = expenses) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextExpenses));
    return true;
  } catch (error) {
    showStorageWarning();
    return false;
  }
}

function loadBudget() {
  try {
    const storedValue = localStorage.getItem(BUDGET_STORAGE_KEY);

    if (!storedValue) {
      return {};
    }

    const parsedValue = JSON.parse(storedValue);
    return isStoredBudget(parsedValue) ? parsedValue : {};
  } catch (error) {
    showStorageWarning();
    return {};
  }
}

function saveBudget(nextBudget = budget) {
  try {
    localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(nextBudget));
    return true;
  } catch (error) {
    showStorageWarning();
    return false;
  }
}

function loadGoals() {
  try {
    const storedValue = localStorage.getItem(GOALS_STORAGE_KEY);

    if (!storedValue) {
      return [];
    }

    const parsedValue = JSON.parse(storedValue);

    if (!Array.isArray(parsedValue)) {
      return [];
    }

    return parsedValue.filter(isStoredGoal).map((goal) => ({
      ...goal,
      operations: goal.operations.filter(isStoredGoalOperation)
    }));
  } catch (error) {
    showStorageWarning();
    return [];
  }
}

function saveGoals(nextGoals = goals) {
  try {
    localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(nextGoals));
    return true;
  } catch (error) {
    showStorageWarning();
    return false;
  }
}

function isStoredGoal(goal) {
  return Boolean(
    goal &&
    typeof goal.id === "string" &&
    typeof goal.name === "string" &&
    goal.name.trim().length > 0 &&
    goal.name.length <= GOAL_NAME_MAX_LENGTH &&
    Number.isSafeInteger(goal.targetCents) &&
    goal.targetCents > 0 &&
    isValidDateValue(goal.deadline) &&
    Number.isFinite(goal.createdAt) &&
    Array.isArray(goal.operations)
  );
}

function isStoredGoalOperation(operation) {
  return Boolean(
    operation &&
    typeof operation.id === "string" &&
    (operation.type === "deposit" || operation.type === "withdraw") &&
    Number.isSafeInteger(operation.amountCents) &&
    operation.amountCents > 0 &&
    isValidDateValue(operation.date) &&
    typeof operation.comment === "string" &&
    operation.comment.length <= GOAL_COMMENT_MAX_LENGTH &&
    Number.isFinite(operation.createdAt)
  );
}

function isStoredBudget(value) {
  return Boolean(
    value &&
    BUDGET_FIELDS.every((field) => (
      Number.isSafeInteger(value[field]) && value[field] > 0
    ))
  );
}

function isStoredExpense(expense) {
  return Boolean(
    expense &&
    typeof expense.id === "string" &&
    Number.isSafeInteger(expense.amountCents) &&
    expense.amountCents > 0 &&
    CATEGORIES.has(expense.category) &&
    isValidDateValue(expense.date) &&
    typeof expense.comment === "string" &&
    expense.comment.length <= 200 &&
    Number.isFinite(expense.createdAt)
  );
}

function showStorageWarning() {
  if (storageWarning) {
    storageWarning.hidden = false;
  }
}
