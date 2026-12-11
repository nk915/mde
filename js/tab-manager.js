/* ==========================================================================
   MarkDown Studio - Multi-Tab State Manager (tab-manager.js)
   Manages open tabs, dirty states (●), cursor/scroll positions, & switching
   ========================================================================== */

window.MDApp = window.MDApp || {};

(function (MDApp) {
  "use strict";

  var tabs = [];
  var activeTabId = null;
  var untitledCounter = 1;

  function generateId() {
    return "tab_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
  }

  function getActiveTab() {
    return (
      tabs.find(function (t) {
        return t.id === activeTabId;
      }) || null
    );
  }

  function getAllTabs() {
    return tabs.slice();
  }

  function saveCurrentEditorViewState() {
    var current = getActiveTab();
    if (!current) return;
    var textarea = document.getElementById("markdown-input");
    if (textarea) {
      current.selectionStart = textarea.selectionStart;
      current.selectionEnd = textarea.selectionEnd;
      current.scrollTop = textarea.scrollTop;
    }
  }

  function openTab(options) {
    saveCurrentEditorViewState();

    // Check if file with same path is already open
    if (options.path) {
      var existing = tabs.find(function (t) {
        return t.path === options.path;
      });
      if (existing) {
        if (options.fileHandle) existing.fileHandle = options.fileHandle;
        activateTab(existing.id);
        return existing;
      }
    }

    var newTab = {
      id: generateId(),
      path: options.path || null,
      title: options.title || "제목 없음-" + untitledCounter++ + ".md",
      content: typeof options.content === "string" ? options.content : "",
      savedContent: typeof options.content === "string" ? options.content : "",
      dirty: Boolean(options.dirty),
      fileHandle: options.fileHandle || null,
      parentHandle: options.parentHandle || null,
      selectionStart: 0,
      selectionEnd: 0,
      scrollTop: 0,
      undoStack: [],
      redoStack: []
    };

    tabs.push(newTab);
    activateTab(newTab.id);
    return newTab;
  }

  function createNewUntitledTab(initialContent, customTitle) {
    var title = customTitle || "새 문서-" + untitledCounter++ + ".md";
    var content = typeof initialContent === "string" ? initialContent : "# " + title.replace(/\.md$/i, "") + "\n\n";
    return openTab({
      path: null,
      title: title,
      content: content,
      dirty: false
    });
  }

  function activateTab(tabId) {
    var target = tabs.find(function (t) {
      return t.id === tabId;
    });
    if (!target) return;

    saveCurrentEditorViewState();
    activeTabId = target.id;

    renderTabs();
    if (MDApp.Editor) {
      MDApp.Editor.loadTabContent(target);
    }
    if (MDApp.FSManager) {
      MDApp.FSManager.renderTree();
    }
  }

  function updateActiveTabContent(newContent) {
    var tab = getActiveTab();
    if (!tab) return;
    tab.content = newContent;
    var wasDirty = tab.dirty;
    tab.dirty = tab.content !== tab.savedContent;
    if (wasDirty !== tab.dirty) {
      renderTabs();
    }
    MDApp.App.updateStatusBar();
  }

  function markTabSaved(tabId, newTitle, newPath, fileHandle) {
    var tab = tabs.find(function (t) {
      return t.id === tabId;
    });
    if (!tab) return;
    if (newTitle) tab.title = newTitle;
    if (newPath) tab.path = newPath;
    if (fileHandle) tab.fileHandle = fileHandle;
    tab.savedContent = tab.content;
    tab.dirty = false;
    renderTabs();
    MDApp.App.updateStatusBar();
  }

  function closeTab(tabId, force) {
    var idx = tabs.findIndex(function (t) {
      return t.id === tabId;
    });
    if (idx === -1) return;

    var tab = tabs[idx];
    if (tab.dirty && !force) {
      MDApp.App.showConfirmModal({
        title: "저장되지 않은 변경사항",
        message: "'" + tab.title + "' 문서에 저장하지 않은 수정 내용이 있습니다. 저장하지 않고 닫으시겠습니까?",
        confirmText: "저장 안 함",
        danger: true,
        onConfirm: function () {
          closeTab(tabId, true);
        }
      });
      return;
    }

    tabs.splice(idx, 1);

    if (tabs.length === 0) {
      createNewUntitledTab("", "새 문서.md");
      return;
    }

    if (activeTabId === tabId) {
      var nextIdx = Math.min(idx, tabs.length - 1);
      activateTab(tabs[nextIdx].id);
    } else {
      renderTabs();
    }
  }

  function closeAllTabs() {
    var hasDirty = tabs.some(function (t) {
      return t.dirty;
    });
    if (hasDirty) {
      MDApp.App.showConfirmModal({
        title: "모든 탭 닫기",
        message: "저장되지 않은 문서가 있습니다. 모든 탭을 닫으시겠습니까?",
        confirmText: "모두 닫기",
        danger: true,
        onConfirm: function () {
          tabs = [];
          createNewUntitledTab("", "새 문서.md");
        }
      });
    } else {
      tabs = [];
      createNewUntitledTab("", "새 문서.md");
    }
  }

  function closeTabsByPrefix(pathPrefix) {
    if (!pathPrefix) return;
    var toClose = tabs.filter(function (t) {
      return t.path && (t.path === pathPrefix || t.path.indexOf(pathPrefix + "/") === 0);
    });
    toClose.forEach(function (t) {
      closeTab(t.id, true);
    });
  }

  function updateTabPathOnRename(oldPath, newPath, newName, newHandle) {
    tabs.forEach(function (t) {
      if (t.path === oldPath) {
        t.path = newPath;
        t.title = newName;
        t.fileHandle = newHandle;
      }
    });
    renderTabs();
    MDApp.App.updateStatusBar();
  }

  async function saveAllTabs() {
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      if (t.dirty) {
        await MDApp.FSManager.saveTabToDisk(t, false);
      }
    }
  }

  function renderTabs() {
    var listEl = document.getElementById("tab-list");
    if (!listEl) return;
    listEl.innerHTML = "";

    tabs.forEach(function (tab) {
      var item = document.createElement("div");
      item.className =
        "tab-item" +
        (tab.id === activeTabId ? " active" : "") +
        (tab.dirty ? " dirty" : "");
      item.title = tab.path || tab.title;

      var dot = document.createElement("span");
      dot.className = "tab-dirty-dot";
      dot.title = "수정됨 (미저장)";

      var titleSpan = document.createElement("span");
      titleSpan.className = "tab-title";
      titleSpan.textContent = tab.title;

      var closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "tab-close-btn";
      closeBtn.title = "탭 닫기 (Ctrl+W)";
      closeBtn.textContent = "×";
      closeBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        closeTab(tab.id, false);
      });

      item.appendChild(dot);
      item.appendChild(titleSpan);
      item.appendChild(closeBtn);

      item.addEventListener("click", function () {
        activateTab(tab.id);
      });

      listEl.appendChild(item);
    });
  }

  MDApp.TabManager = {
    openTab: openTab,
    createNewUntitledTab: createNewUntitledTab,
    activateTab: activateTab,
    getActiveTab: getActiveTab,
    getAllTabs: getAllTabs,
    updateActiveTabContent: updateActiveTabContent,
    markTabSaved: markTabSaved,
    closeTab: closeTab,
    closeAllTabs: closeAllTabs,
    closeTabsByPrefix: closeTabsByPrefix,
    updateTabPathOnRename: updateTabPathOnRename,
    saveAllTabs: saveAllTabs,
    renderTabs: renderTabs
  };
})(window.MDApp);
