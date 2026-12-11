"use strict";

const STORAGE_KEY = "sycn-data";
const SESSION_KEY = "sycn-session";
const ACCOUNT_KEY = "sycn-account";
const CURRENCY = "NGN";

const authScreen = document.querySelector("#auth-screen");
const app = document.querySelector("#app");
const authForm = document.querySelector("#auth-form");
const authError = document.querySelector("#auth-error");
const scheduleForm = document.querySelector("#schedule-form");
const expenseForm = document.querySelector("#expense-form");
const limitForm = document.querySelector("#limit-form");
const toastRegion = document.querySelector("#toast-region");

let authMode = "login";
let data = loadData();
let user = readSession();

function loadData() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return { expenses: [], plans: [], notified: [] };
    try {
        const parsed = JSON.parse(saved);
        return {
            expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
            plans: Array.isArray(parsed.plans) ? parsed.plans : [],
            notified: Array.isArray(parsed.notified) ? parsed.notified : [],
            monthlyLimit: Number.isFinite(Number(parsed.monthlyLimit)) && Number(parsed.monthlyLimit) > 0
                ? Number(parsed.monthlyLimit)
                : null
        };
    } catch (error) {
        console.error("Could not read saved SYCN data.", error);
        window.alert("SYCN couldn't read your saved data. Your existing browser data was left untouched.");
        return { expenses: [], plans: [], notified: [] };
    }
}

function saveData() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
        console.error("Could not save SYCN data.", error);
        showToast("Your changes could not be saved in this browser.");
    }
}

function readSession() {
    try {
        return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    } catch (error) {
        console.error("Could not read the SYCN session.", error);
        return null;
    }
}

function escapeInitial(name) {
    return (name || "S").trim().charAt(0).toUpperCase() || "S";
}

function formatCurrency(amount) {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency: CURRENCY }).format(Number(amount) || 0);
}

function dateKey(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function formatDate(value, options) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Date not set";
    return new Intl.DateTimeFormat(undefined, options || { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function isThisMonth(value) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)))
        : new Date(value);
    const now = new Date();
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
}

function showToast(message) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    toastRegion.append(toast);
    window.setTimeout(() => toast.remove(), 4200);
}

function setAuthenticatedState() {
    authScreen.hidden = Boolean(user);
    app.hidden = !user;
    if (!user) return;
    const name = user.name || user.email || "Your account";
    document.querySelector("#profile-name").textContent = name;
    document.querySelector("#profile-avatar").textContent = escapeInitial(name);
    document.querySelector("#topbar-avatar").textContent = escapeInitial(name);
    document.querySelector("#today-label").textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date());
    document.querySelector("#home-title").textContent = `Hello, ${(name.split(" ")[0] || "there")}.`;
    renderAll();
    setView(window.location.hash.slice(1) || "home");
    checkReminders();
}

function toggleAuthMode() {
    authMode = authMode === "login" ? "signup" : "login";
    const signup = authMode === "signup";
    document.querySelector("#auth-eyebrow").textContent = signup ? "A GOOD PLACE TO BEGIN" : "WELCOME BACK";
    document.querySelector("#auth-title").textContent = signup ? "Let’s get started." : "Good to see you.";
    document.querySelector("#auth-subtitle").textContent = signup ? "Create your space and make today feel a little clearer." : "Sign in to pick up where you left off.";
    document.querySelector("#auth-switch-copy").textContent = signup ? "Already have an account?" : "New to SYCN?";
    document.querySelector("#auth-switch").textContent = signup ? "Sign in" : "Create an account";
    document.querySelector("#auth-submit").innerHTML = signup ? 'Create account <span aria-hidden="true">→</span>' : 'Sign in <span aria-hidden="true">→</span>';
    document.querySelector("#auth-name").hidden = !signup;
    document.querySelector("#name-label").hidden = !signup;
    document.querySelector("#auth-name").required = signup;
    document.querySelector("#auth-name").autocomplete = signup ? "name" : "off";
    document.querySelector("#auth-password").autocomplete = signup ? "new-password" : "current-password";
    authError.textContent = "";
}

async function hashPassword(password) {
    if (!window.crypto || !window.crypto.subtle) {
        throw new Error("Secure password hashing is unavailable. Open SYCN from a local web server (localhost) and try again.");
    }
    const bytes = new TextEncoder().encode(password);
    const digest = await window.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

authForm.addEventListener("submit", async event => {
    event.preventDefault();
    authError.textContent = "";
    const formData = new FormData(authForm);
    const email = String(formData.get("email") || "").trim().toLowerCase();
    const password = String(formData.get("password") || "");
    const savedAccountText = localStorage.getItem(ACCOUNT_KEY);

    try {
        const passwordHash = await hashPassword(password);
        if (authMode === "signup") {
            if (savedAccountText) {
                const existing = JSON.parse(savedAccountText);
                if (existing.email === email) {
                    authError.textContent = "An account with this email already exists. Please sign in.";
                    return;
                }
            }
            const name = String(formData.get("name") || "").trim();
            localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ email, name, passwordHash }));
            user = { email, name };
        } else {
            if (!savedAccountText) {
                authError.textContent = "No account found on this device. Create an account to get started.";
                return;
            }
            const account = JSON.parse(savedAccountText);
            if (account.email !== email || account.passwordHash !== passwordHash) {
                authError.textContent = "That email and password don’t match an account on this device.";
                return;
            }
            user = { email: account.email, name: account.name };
        }
        localStorage.setItem(SESSION_KEY, JSON.stringify(user));
        authForm.reset();
        setAuthenticatedState();
    } catch (error) {
        console.error("Could not complete sign in.", error);
        authError.textContent = error instanceof SyntaxError
            ? "Saved account data could not be read. Your browser data was left untouched."
            : error.message || "Could not save your account in this browser.";
    }
});

document.querySelector("#auth-switch").addEventListener("click", toggleAuthMode);
document.querySelector("#profile-button").addEventListener("click", () => {
    localStorage.removeItem(SESSION_KEY);
    user = null;
    if (authMode === "signup") toggleAuthMode();
    setAuthenticatedState();
});

function setView(view, updateHistory = true) {
    if (!document.getElementById(`view-${view}`)) return;
    document.querySelectorAll(".view-section").forEach(section => {
        section.classList.toggle("active", section.id === `view-${view}`);
    });
    document.querySelectorAll(".nav-link").forEach(link => {
        const isActive = link.dataset.view === view;
        link.classList.toggle("active", isActive);
        if (isActive) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
    });
    const activeLink = document.querySelector(`.nav-link[data-view="${view}"]`);
    if (activeLink) document.querySelector("#breadcrumb-current").textContent = activeLink.textContent.trim();
    document.querySelector("#sidebar").classList.remove("is-open");
    if (updateHistory && window.location.hash !== `#${view}`) window.history.pushState(null, "", `#${view}`);
}

document.querySelectorAll(".nav-link").forEach(link => link.addEventListener("click", () => setView(link.dataset.view)));
document.querySelectorAll("[data-go]").forEach(link => link.addEventListener("click", () => setView(link.dataset.go)));
window.addEventListener("popstate", () => setView(window.location.hash.slice(1) || "home", false));
document.querySelector("#mobile-menu").addEventListener("click", () => document.querySelector("#sidebar").classList.toggle("is-open"));
const sidebar = document.querySelector("#sidebar");
const sidebarToggle = document.querySelector("#sidebar-toggle");
sidebarToggle.addEventListener("click", () => {
    const collapsed = sidebar.classList.toggle("is-collapsed");
    sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
    sidebarToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
    sidebarToggle.title = collapsed ? "Expand sidebar" : "Collapse sidebar";
});
document.querySelectorAll("[data-action='add-expense']").forEach(button => button.addEventListener("click", () => {
    setView("expenses");
    showForm(expenseForm);
}));

function showForm(form) {
    form.hidden = false;
    const firstInput = form.querySelector("input");
    if (firstInput) firstInput.focus();
}

document.querySelector("#open-schedule-form").addEventListener("click", () => showForm(scheduleForm));
document.querySelector("#open-expense-form").addEventListener("click", () => showForm(expenseForm));
document.querySelectorAll(".close-form").forEach(button => button.addEventListener("click", () => {
    button.closest("form").hidden = true;
}));

function localDateTimeValue(date) {
    const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return offsetDate.toISOString().slice(0, 16);
}

const now = new Date();
document.querySelector("#schedule-date").value = localDateTimeValue(new Date(now.getTime() + 60 * 60 * 1000));
document.querySelector("#schedule-date").min = localDateTimeValue(now);
document.querySelector("#expense-date").value = dateKey(now);

limitForm.addEventListener("submit", event => {
    event.preventDefault();
    const limit = Number(new FormData(limitForm).get("limit"));
    if (!Number.isFinite(limit) || limit <= 0) {
        showToast("Enter a monthly limit greater than zero.");
        return;
    }
    data.monthlyLimit = limit;
    saveData();
    renderAll();
    showToast("Your monthly spending limit has been saved.");
});

scheduleForm.addEventListener("submit", event => {
    event.preventDefault();
    const formData = new FormData(scheduleForm);
    const title = String(formData.get("title") || "").trim();
    const date = new Date(String(formData.get("date") || ""));
    if (!title || Number.isNaN(date.getTime())) {
        showToast("Add a plan and a valid date to continue.");
        return;
    }
    if (date.getTime() <= Date.now()) {
        showToast("Choose a time in the future for your reminder.");
        return;
    }
    data.plans.push({
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        title,
        note: String(formData.get("note") || "").trim(),
        date: date.toISOString(),
        completed: false
    });
    saveData();
    scheduleForm.reset();
    scheduleForm.hidden = true;
    document.querySelector("#schedule-date").value = localDateTimeValue(new Date(Date.now() + 60 * 60 * 1000));
    document.querySelector("#schedule-date").min = localDateTimeValue(new Date());
    renderAll();
    showToast("Your plan has been added.");
});

expenseForm.addEventListener("submit", event => {
    event.preventDefault();
    const formData = new FormData(expenseForm);
    const title = String(formData.get("title") || "").trim();
    const amount = Number(formData.get("amount"));
    const date = String(formData.get("date") || "");
    if (!title || !Number.isFinite(amount) || amount <= 0 || !date) {
        showToast("Enter a description, a valid amount, and a date.");
        return;
    }
    const previousMonthTotal = data.expenses
        .filter(expense => isThisMonth(expense.date))
        .reduce((sum, expense) => sum + Number(expense.amount), 0);
    data.expenses.push({
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        title,
        amount,
        category: String(formData.get("category") || "Other"),
        date
    });
    saveData();
    expenseForm.reset();
    expenseForm.hidden = true;
    document.querySelector("#expense-date").value = dateKey(new Date());
    renderAll();
    showToast("Your expense has been added.");
    if (data.monthlyLimit && isThisMonth(date)) {
        const newMonthTotal = previousMonthTotal + amount;
        if (previousMonthTotal < data.monthlyLimit && newMonthTotal >= data.monthlyLimit) {
            showToast("You’ve reached your monthly spending limit.");
        } else if (previousMonthTotal < data.monthlyLimit * 0.8 && newMonthTotal >= data.monthlyLimit * 0.8) {
            showToast("You’ve used 80% of your monthly spending limit.");
        }
    }
});

function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function emptyState(title, message) {
    const empty = makeElement("div", "empty-state");
    empty.append(makeElement("strong", "", title), makeElement("span", "", message));
    return empty;
}

function removeById(collection, id, type) {
    data[collection] = data[collection].filter(item => item.id !== id);
    if (type === "plan") data.notified = data.notified.filter(itemId => itemId !== id);
    saveData();
    renderAll();
    showToast(type === "plan" ? "Plan removed." : "Expense removed.");
}

function planRow(plan, allowDelete) {
    const row = makeElement("div", `list-row${plan.completed ? " is-completed" : ""}`);
    const icon = makeElement("span", "row-icon", plan.completed ? "✓" : "▦");
    icon.setAttribute("aria-hidden", "true");
    const copy = makeElement("div", "row-copy");
    copy.append(makeElement("strong", "", plan.title));
    copy.append(makeElement("span", "", plan.note || formatDate(plan.date, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })));
    const right = makeElement("div", "row-right");
    right.append(makeElement("span", "", formatDate(plan.date, { month: "short", day: "numeric" })));
    if (allowDelete) {
        const actions = makeElement("div", "");
        const checkbox = makeElement("input", "schedule-done");
        checkbox.type = "checkbox";
        checkbox.checked = Boolean(plan.completed);
        checkbox.setAttribute("aria-label", `Mark ${plan.title} as ${plan.completed ? "not completed" : "completed"}`);
        checkbox.addEventListener("change", () => {
            const found = data.plans.find(item => item.id === plan.id);
            if (found) {
                found.completed = checkbox.checked;
                saveData();
                renderAll();
            }
        });
        actions.append(checkbox);
        const remove = makeElement("button", "delete-button", "×");
        remove.type = "button";
        remove.setAttribute("aria-label", `Delete ${plan.title}`);
        remove.addEventListener("click", () => removeById("plans", plan.id, "plan"));
        actions.append(remove);
        right.append(actions);
    }
    row.append(icon, copy, right);
    return row;
}

function expenseRow(expense, allowDelete) {
    const row = makeElement("div", "list-row");
    const icon = makeElement("span", "row-icon", categoryIcon(expense.category));
    icon.setAttribute("aria-hidden", "true");
    const copy = makeElement("div", "row-copy");
    copy.append(makeElement("strong", "", expense.title));
    copy.append(makeElement("span", "", `${expense.category} · ${formatDate(expense.date)}`));
    const right = makeElement("div", "row-right");
    right.append(makeElement("strong", "", formatCurrency(expense.amount)));
    if (allowDelete) {
        const remove = makeElement("button", "delete-button", "×");
        remove.type = "button";
        remove.setAttribute("aria-label", `Delete ${expense.title}`);
        remove.addEventListener("click", () => removeById("expenses", expense.id, "expense"));
        right.append(remove);
    }
    row.append(icon, copy, right);
    return row;
}

function categoryIcon(category) {
    const icons = {
        "Food & dining": "◒",
        Transport: "↗",
        Shopping: "◇",
        Bills: "▤",
        Health: "✳",
        Entertainment: "♫",
        Other: "·"
    };
    return icons[category] || "·";
}

function fillList(containerId, items, makeRow, title, message) {
    const container = document.querySelector(`#${containerId}`);
    container.replaceChildren();
    if (!items.length) {
        container.append(emptyState(title, message));
        return;
    }
    items.forEach(item => container.append(makeRow(item)));
}

function renderAll() {
    const now = new Date();
    const upcoming = data.plans
        .filter(plan => !plan.completed && new Date(plan.date).getTime() >= now.getTime())
        .sort((a, b) => new Date(a.date) - new Date(b.date));
    const expenses = [...data.expenses].sort((a, b) => new Date(b.date) - new Date(a.date));
    const monthExpenses = expenses.filter(expense => isThisMonth(expense.date));
    const monthTotal = monthExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
    const soon = upcoming.filter(plan => new Date(plan.date).getTime() <= now.getTime() + 7 * 24 * 60 * 60 * 1000);

    document.querySelector("#home-spent").textContent = formatCurrency(monthTotal);
    document.querySelector("#home-spent-foot").textContent = `${monthExpenses.length} ${monthExpenses.length === 1 ? "expense" : "expenses"} logged this month`;
    document.querySelector("#home-plans").textContent = String(upcoming.length);
    document.querySelector("#home-reminders").textContent = String(soon.length);
    document.querySelector("#expense-month-total").textContent = formatCurrency(monthTotal);
    document.querySelector("#expense-month-count").textContent = String(monthExpenses.length);
    document.querySelector("#expense-count").textContent = `${expenses.length} ${expenses.length === 1 ? "entry" : "entries"}`;
    document.querySelector("#schedule-count").textContent = `${data.plans.length} ${data.plans.length === 1 ? "plan" : "plans"}`;
    document.querySelector("#summary-total").textContent = formatCurrency(monthTotal);
    document.querySelector("#summary-average").textContent = formatCurrency(monthExpenses.length ? monthTotal / monthExpenses.length : 0);
    document.querySelector("#summary-completed").textContent = String(data.plans.filter(plan => plan.completed).length);
    renderBudget(monthTotal);

    fillList("home-schedule-list", upcoming.slice(0, 4), plan => planRow(plan, false), "Nothing on the calendar yet", "Add a plan to make room for something good.");
    fillList("summary-schedule-list", upcoming.slice(0, 4), plan => planRow(plan, false), "A little breathing room", "Your upcoming plans will appear here.");
    fillList("schedule-list", [...data.plans].sort((a, b) => new Date(a.date) - new Date(b.date)), plan => planRow(plan, true), "Your schedule is open", "Add a plan and we’ll keep it here for you.");
    fillList("home-expense-list", expenses.slice(0, 4), expense => expenseRow(expense, false), "No expenses just yet", "Your spending will show up here when you add it.");
    fillList("expense-list", expenses, expense => expenseRow(expense, true), "No expenses just yet", "Add an expense to start keeping track.");
    renderCategories(monthExpenses);
    renderScheduleProgress();
}

function renderCategories(monthExpenses) {
    const container = document.querySelector("#category-breakdown");
    const chart = document.querySelector("#category-chart");
    container.replaceChildren();
    const totals = new Map();
    monthExpenses.forEach(expense => totals.set(expense.category, (totals.get(expense.category) || 0) + Number(expense.amount)));
    const categories = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    if (!categories.length) {
        chart.style.background = "#263247";
        chart.setAttribute("aria-label", "No expenses recorded this month");
        container.append(emptyState("Your story starts here", "Add an expense to see your spending by category."));
        return;
    }
    const colors = ["#2874d0", "#49a68a", "#f0a24b", "#9a79c8", "#df6f72", "#5a9fb8", "#8c9aab"];
    let accumulated = 0;
    const segments = categories.map(([, amount], index) => {
        const start = accumulated;
        accumulated += amount / categories.reduce((sum, [, total]) => sum + total, 0) * 100;
        return `${colors[index % colors.length]} ${start}% ${accumulated}%`;
    });
    chart.style.background = `conic-gradient(${segments.join(", ")})`;
    chart.setAttribute("aria-label", `Expenses by category: ${categories.map(([category, amount]) => `${category}, ${formatCurrency(amount)}`).join("; ")}`);
    const total = categories.reduce((sum, [, amount]) => sum + amount, 0);
    categories.forEach(([category, amount], index) => {
        const row = makeElement("div", "legend-row");
        const swatch = makeElement("span", "legend-swatch");
        swatch.style.backgroundColor = colors[index % colors.length];
        swatch.setAttribute("aria-hidden", "true");
        row.append(swatch, makeElement("span", "legend-label", category), makeElement("strong", "", `${formatCurrency(amount)} · ${Math.round(amount / total * 100)}%`));
        container.append(row);
    });
}

function renderBudget(monthTotal) {
    const input = document.querySelector("#monthly-limit");
    const status = document.querySelector("#budget-status");
    const progress = document.querySelector("#budget-progress");
    const limit = data.monthlyLimit;
    input.value = limit ? String(limit) : "";
    progress.style.width = limit ? `${Math.min(monthTotal / limit * 100, 100)}%` : "0%";
    progress.classList.toggle("is-warning", Boolean(limit && monthTotal >= limit * 0.8));
    if (!limit) {
        status.textContent = "No monthly limit set yet.";
        status.className = "budget-status";
        return;
    }
    const percent = Math.round(monthTotal / limit * 100);
    status.textContent = monthTotal >= limit
        ? `Limit reached: ${formatCurrency(monthTotal)} spent of ${formatCurrency(limit)} (${percent}%).`
        : monthTotal >= limit * 0.8
            ? `Budget warning: ${formatCurrency(monthTotal)} of ${formatCurrency(limit)} spent (${percent}%).`
            : `${formatCurrency(monthTotal)} of ${formatCurrency(limit)} spent (${percent}%).`;
    status.className = `budget-status${monthTotal >= limit * 0.8 ? " is-warning" : ""}`;
}

function renderScheduleProgress() {
    const chart = document.querySelector("#schedule-chart");
    const breakdown = document.querySelector("#schedule-breakdown");
    const completed = data.plans.filter(plan => plan.completed).length;
    const pending = data.plans.length - completed;
    breakdown.replaceChildren();
    if (!data.plans.length) {
        chart.style.background = "#263247";
        chart.setAttribute("aria-label", "No plans recorded");
        breakdown.append(emptyState("No plans yet", "Add plans and mark them complete to track your progress."));
        return;
    }
    const completionPercent = Math.round(completed / data.plans.length * 100);
    chart.style.background = `conic-gradient(#49a68a 0% ${completionPercent}%, #263247 ${completionPercent}% 100%)`;
    chart.setAttribute("aria-label", `Schedule progress: ${completed} completed, ${pending} not completed, ${completionPercent}% completion rate`);
    [
        ["Completed", completed, "#49a68a"],
        ["Not completed", pending, "#263247"]
    ].forEach(([label, count, color]) => {
        const row = makeElement("div", "legend-row");
        const swatch = makeElement("span", "legend-swatch");
        swatch.style.backgroundColor = color;
        swatch.setAttribute("aria-hidden", "true");
        row.append(swatch, makeElement("span", "legend-label", label), makeElement("strong", "", `${count} · ${Math.round(Number(count) / data.plans.length * 100)}%`));
        breakdown.append(row);
    });
}

function checkReminders() {
    const currentTime = Date.now();
    const reminderWindow = currentTime + 60 * 60 * 1000;
    const due = data.plans.filter(plan => {
        const planTime = new Date(plan.date).getTime();
        return !plan.completed && planTime >= currentTime && planTime <= reminderWindow && !data.notified.includes(plan.id);
    });
    due.forEach(plan => {
        showToast(`Coming up: ${plan.title} — ${formatDate(plan.date, { hour: "numeric", minute: "2-digit" })}`);
        data.notified.push(plan.id);
    });
    if (due.length) saveData();
}

setAuthenticatedState();
window.setInterval(checkReminders, 60 * 1000);
