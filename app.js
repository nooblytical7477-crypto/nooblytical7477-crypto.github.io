(function () {
  "use strict";
  var REPO = "nooblytical7477-crypto/work-tracker-data";
  var FILE = "data.json";
  var CFG = window.PAGE_CONFIG || { kind: "tasks", key: "dailyTasks" };
  var TASK_CYCLE = ["todo", "in_progress", "done"];
  var TASK_LABEL = { todo: "Open", in_progress: "In progress", done: "Done" };
  var COMIC_CYCLE = ["Not started", "Awaiting script approval", "Draft received", "Reworking illustration", "Final version delivered"];

  var DATA = null;
  var SHA = null;
  var saving = false;

  var content = document.getElementById("content");
  var lock = document.getElementById("lock");
  var lockInput = document.getElementById("lock-input");
  var lockBtn = document.getElementById("lock-btn");
  var lockErr = document.getElementById("lock-err");
  var toast = document.getElementById("toast");

  function getToken() { return localStorage.getItem("wt_token") || ""; }
  function b64decode(s) {
    var bin = atob(s.replace(/\s/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  }
  function b64encode(s) {
    var bytes = new TextEncoder().encode(s);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function headers() {
    return { Authorization: "Bearer " + getToken(), Accept: "application/vnd.github+json" };
  }

  function showToast(msg, cls) {
    toast.textContent = msg;
    toast.className = "show" + (cls ? " " + cls : "");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { toast.className = ""; }, 2200);
  }

  function showLock(err) {
    lock.classList.remove("hidden");
    lockErr.textContent = err || "";
    if (!err) lockInput.focus();
  }

  async function loadData() {
    var res = await fetch("https://api.github.com/repos/" + REPO + "/contents/" + FILE, { headers: headers() });
    if (res.status === 401) throw new Error("That token was not accepted. Check it and try again.");
    if (res.status === 403) throw new Error("This token has no access to the tracker data. Use the repo-scoped token.");
    if (res.status === 404) throw new Error("Data file not found. Is the token for the right account?");
    if (!res.ok) throw new Error("Could not load data (HTTP " + res.status + ").");
    var j = await res.json();
    SHA = j.sha;
    DATA = JSON.parse(b64decode(j.content));
  }

  async function saveData() {
    if (saving) return;
    saving = true;
    showToast("Saving\u2026");
    try {
      var body = {
        message: "Update tracker from site",
        content: b64encode(JSON.stringify(DATA, null, 2)),
        branch: "main",
        sha: SHA
      };
      var res = await fetch("https://api.github.com/repos/" + REPO + "/contents/" + FILE, {
        method: "PUT",
        headers: Object.assign({ "Content-Type": "application/json" }, headers()),
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var j = await res.json();
      SHA = j.content.sha;
      showToast("Saved \u2713", "green");
    } catch (e) {
      showToast("Save failed \u2014 " + e.message, "amber");
    }
    saving = false;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function taskClass(status) {
    return status === "done" ? "done" : status === "in_progress" ? "doing" : "open";
  }

  function taskRow(item, list, key) {
    var li = el("li", "task");
    var box = el("span", "box" + (item.status === "done" ? " done-box" : item.status === "in_progress" ? " doing-box" : ""));
    box.title = "Click to tick / untick done";
    box.addEventListener("click", function () {
      item.status = item.status === "done" ? "todo" : "done";
      item.date = todayStr();
      saveData().then(render);
    });
    li.appendChild(box);

    var text = el("span", "task-text" + (item.status === "done" ? " done" : ""), item.text);
    li.appendChild(text);

    if (item.who) li.appendChild(el("span", "who", item.who));
    if (item.status === "done" && item.date) li.appendChild(el("span", "who", item.date));

    var badge = el("button", "badge " + taskClass(item.status), TASK_LABEL[item.status] || "Open");
    badge.title = "Click to change status";
    badge.addEventListener("click", function () {
      var i = TASK_CYCLE.indexOf(item.status);
      item.status = TASK_CYCLE[(i + 1) % TASK_CYCLE.length];
      saveData().then(render);
    });
    li.appendChild(badge);
    return li;
  }

  function summaryCard(value, label, cls) {
    var d = el("div", "stat " + (cls || ""));
    d.appendChild(el("b", null, String(value)));
    d.appendChild(el("span", null, label));
    return d;
  }

  function renderTasks(container, items, opts) {
    opts = opts || {};
    if (opts.progress) {
      var done = items.filter(function (i) { return i.status === "done"; }).length;
      var card = el("div", "card");
      var head = el("div", "progress-head");
      head.appendChild(el("strong", null, opts.progressTitle || "Progress"));
      head.appendChild(el("span", null, done + " of " + items.length + " done"));
      card.appendChild(head);
      var bar = el("div", "bar");
      var fill = el("div", "bar-fill");
      fill.style.width = (items.length ? Math.round((done / items.length) * 100) : 0) + "%";
      bar.appendChild(fill);
      card.appendChild(bar);
      container.appendChild(card);
    }
    var groups = opts.groups || [{ title: null, items: items }];
    groups.forEach(function (g) {
      if (g.title) container.appendChild(el("h2", null, g.title));
      var ul = el("ul", "tasks");
      g.items.forEach(function (item) { ul.appendChild(taskRow(item)); });
      if (!g.items.length) {
        var p = el("p", "empty", g.emptyText || "Nothing here yet.");
        ul.appendChild(p);
      }
      container.appendChild(ul);
    });
  }

  function renderComics(container) {
    var items = DATA.comics || [];
    var counts = { delivered: 0, rework: 0, draft: 0, started: 0 };
    items.forEach(function (c) {
      if (c.status === "Final version delivered") counts.delivered++;
      else if (c.status === "Reworking illustration") counts.rework++;
      else if (c.status === "Draft received") counts.draft++;
      else counts.started++;
    });
    var sum = el("div", "summary");
    sum.appendChild(summaryCard(counts.delivered, "Delivered", "green"));
    sum.appendChild(summaryCard(counts.rework, "Reworking illustration", "blue"));
    sum.appendChild(summaryCard(counts.draft, "Draft received", "blue"));
    sum.appendChild(summaryCard(counts.started, "Not started", "gray"));
    container.appendChild(sum);

    var wrap = el("div", "tablewrap");
    var table = el("table");
    var thead = el("thead");
    var hr = el("tr");
    ["#", "Stage", "Story", "Topic", "Status", "Notes"].forEach(function (h) {
      var th = el("th", null, h);
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el("tbody");
    items.forEach(function (c) {
      var tr = el("tr");
      tr.appendChild(el("td", "num", c.no ? String(c.no) : "\u2014"));
      var std = el("td");
      std.appendChild(el("span", "stage", c.stage || ""));
      tr.appendChild(std);
      var story = el("td");
      story.appendChild(el("div", "idea", c.idea || ""));
      if (c.question) story.appendChild(el("div", "subline", c.question));
      if (c.character) story.appendChild(el("div", "subline", c.character));
      tr.appendChild(story);
      tr.appendChild(el("td", null, c.topic || "\u2014"));
      var sttd = el("td");
      var badge = el("button", "badge none", c.status || "Not started");
      badge.title = "Click to change status";
      badge.addEventListener("click", function () {
        var i = COMIC_CYCLE.indexOf(c.status || "Not started");
        c.status = COMIC_CYCLE[(i + 1) % COMIC_CYCLE.length];
        saveData().then(render);
      });
      sttd.appendChild(badge);
      tr.appendChild(sttd);
      tr.appendChild(el("td", "notes", c.notes || ""));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    container.appendChild(wrap);
  }

  function renderMeeting(container) {
    var m = DATA.meeting || { agenda: [], notes: [], actions: [] };
    [["Agenda", m.agenda], ["Notes & decisions", m.notes], ["Action items", m.actions]].forEach(function (pair) {
      var card = el("div", "card");
      card.appendChild(el("h2", null, pair[0]));
      var ul = el("ul", "items");
      if (!pair[1].length) {
        ul.appendChild(el("p", "empty", "Nothing logged yet \u2014 send points in chat and they appear here."));
      }
      pair[1].forEach(function (t) {
        var li = el("li", "item");
        li.appendChild(el("span", "dot", "\u2022"));
        li.appendChild(el("span", null, t));
        ul.appendChild(li);
      });
      card.appendChild(ul);
      container.appendChild(card);
    });
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function rolloverDaily() {
    if (CFG.key !== "dailyTasks") return false;
    var t = todayStr(), changed = false;
    (DATA[CFG.key] || []).forEach(function (i) {
      if (i.status !== "done" && i.date !== t) { i.date = t; changed = true; }
    });
    return changed;
  }

  function renderDaily(container, items) {
    var t = todayStr();
    var open = items.filter(function (i) { return i.status !== "done"; });
    var doneAll = items.filter(function (i) { return i.status === "done"; })
      .sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); });
    var doneToday = doneAll.filter(function (i) { return i.date === t; });
    var card = el("div", "card");
    var head = el("div", "progress-head");
    head.appendChild(el("strong", null, "Today"));
    head.appendChild(el("span", null, doneToday.length + " done \u00b7 " + open.length + " open"));
    card.appendChild(head);
    var bar = el("div", "bar");
    var fill = el("div", "bar-fill");
    fill.style.width = ((open.length + doneToday.length) ? Math.round((doneToday.length / (open.length + doneToday.length)) * 100) : 0) + "%";
    bar.appendChild(fill);
    card.appendChild(bar);
    container.appendChild(card);
    container.appendChild(el("h2", null, "Open tasks"));
    var ul = el("ul", "tasks");
    open.forEach(function (item) { ul.appendChild(taskRow(item)); });
    if (!open.length) ul.appendChild(el("p", "empty", "All clear \u2014 nothing open."));
    container.appendChild(ul);
    container.appendChild(el("h2", null, "Done log"));
    var ul2 = el("ul", "tasks");
    doneAll.slice(0, 30).forEach(function (item) { ul2.appendChild(taskRow(item)); });
    if (!doneAll.length) ul2.appendChild(el("p", "empty", "No completed items yet."));
    else if (doneAll.length > 30) ul2.appendChild(el("p", "empty", "Showing the latest 30 of " + doneAll.length + "."));
    container.appendChild(ul2);
  }

  function render() {
    content.textContent = "";
    if (CFG.kind === "tasks") {
      var items = DATA[CFG.key] || [];
      if (CFG.key === "social") {
        var groups = [
          { title: "Pending items", items: items.filter(function (i) { return i.group !== "new"; }) },
          { title: "New additions", items: items.filter(function (i) { return i.group === "new"; }) }
        ];
        renderTasks(content, items, { groups: groups });
      } else if (CFG.key === "officePayments") {
        renderTasks(content, items, { progress: true, progressTitle: "Office payments" });
      } else {
        renderDaily(content, items);
      }
    } else if (CFG.kind === "comics") {
      renderComics(content);
    } else if (CFG.kind === "meeting") {
      renderMeeting(content);
    }
  }

  async function init() {
    if (!getToken()) {
      content.innerHTML = "";
      content.appendChild(el("div", "loading", "Locked \u2014 enter your access token to view the tracker."));
      showLock("");
      return;
    }
    lock.classList.add("hidden");
    content.textContent = "";
    content.appendChild(el("div", "loading", "Loading\u2026"));
    try {
      await loadData();
      if (rolloverDaily()) { render(); saveData(); } else { render(); }
    } catch (e) {
      content.textContent = "";
      content.appendChild(el("div", "loading", e.message));
      showLock(e.message);
    }
  }

  lockBtn.addEventListener("click", function () {
    var v = lockInput.value.trim();
    if (!v) { lockErr.textContent = "Paste your token first."; return; }
    localStorage.setItem("wt_token", v);
    lockInput.value = "";
    init();
  });
  lockInput.addEventListener("keydown", function (e) { if (e.key === "Enter") lockBtn.click(); });

  var foot = document.querySelector("footer");
  if (foot) {
    foot.appendChild(document.createElement("br"));
    var out = el("a", null, "Sign out on this device");
    out.href = "#";
    out.style.color = "var(--muted)";
    out.addEventListener("click", function (e) {
      e.preventDefault();
      localStorage.removeItem("wt_token");
      init();
    });
    foot.appendChild(out);
  }

  init();
})();
