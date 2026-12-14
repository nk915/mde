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
  var recoveryKey = "md_studio_tabs_v1:" + window.location.pathname;
  var lastRecovery = null;
  var recoveryFailed = false;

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
    if (!current || MDApp.App.isPreviewMode()) return;
    var textarea = document.getElementById("markdown-input");
    if (textarea) {
      current.selectionStart = textarea.selectionStart;
      current.selectionEnd = textarea.selectionEnd;
      current.scrollTop = textarea.scrollTop;
    }
  }

  function persistSession(viewOnly) {
    if (!tabs.length) return;

    try {
      // A background window closing should not replace a newer workspace.
      if (viewOnly && window.localStorage.getItem(recoveryKey) !== lastRecovery) return;

      var snapshot = JSON.stringify({
        activeTabId: activeTabId,
        untitledCounter: untitledCounter,
        tabs: tabs.map(function (tab) {
          return {
            id: tab.id,
            title: tab.title,
            content: tab.content,
            savedContent: tab.savedContent === tab.content ? null : tab.savedContent,
            dirty: tab.dirty,
            needsSaveAs: Boolean(tab.path || tab.fileHandle || tab.needsSaveAs),
            selectionStart: tab.selectionStart,
            selectionEnd: tab.selectionEnd,
            scrollTop: tab.scrollTop
          };
        })
      });

      if (viewOnly && snapshot === lastRecovery) return;
      window.localStorage.setItem(recoveryKey, snapshot);
      lastRecovery = snapshot;
      recoveryFailed = false;
    } catch (err) {
      if (!recoveryFailed && tabs.some(function (tab) { return tab.dirty; })) {
        recoveryFailed = true;
        MDApp.App.showToast("브라우저에 복구본을 저장할 수 없습니다. 변경한 문서를 파일로 저장해 주세요.", "warning");
      }
    }
  }

  function saveSessionView() {
    saveCurrentEditorViewState();
    persistSession(true);
  }

  function restoreSession() {
    var session;
    try {
      lastRecovery = window.localStorage.getItem(recoveryKey);
      session = JSON.parse(lastRecovery);
    } catch (err) {
      return false;
    }

    if (!session || !Array.isArray(session.tabs) || !session.tabs.length ||
        !session.tabs.every(function (tab) {
          return tab && typeof tab.id === "string" && typeof tab.title === "string" && typeof tab.content === "string";
        })) return false;

    tabs = session.tabs.map(function (tab) {
      return {
        id: tab.id,
        path: null,
        title: tab.title,
        content: tab.content,
        savedContent: typeof tab.savedContent === "string" ? tab.savedContent : tab.content,
        dirty: Boolean(tab.dirty),
        fileHandle: null,
        parentHandle: null,
        // A recovery copy has no permission to write back to its source file.
        needsSaveAs: Boolean(tab.needsSaveAs),
        selectionStart: tab.selectionStart || 0,
        selectionEnd: tab.selectionEnd || 0,
        scrollTop: tab.scrollTop || 0,
        undoStack: [],
        redoStack: []
      };
    });
    if (Number.isSafeInteger(session.untitledCounter) && session.untitledCounter > 0) {
      untitledCounter = session.untitledCounter;
    }
    var activeTab = tabs.find(function (tab) { return tab.id === session.activeTabId; }) || tabs[0];
    activateTab(activeTab.id);
    return true;
  }

  function openTab(options) {
    // Check if file with same path is already open
    if (options.path && !options.skipPathMatch) {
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
      sourceFile: options.sourceFile || null,
      needsSaveAs: false,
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

    persistSession();
    renderTabs();
    var activeItem = document.querySelector("#tab-list .tab-item.active");
    if (activeItem) activeItem.scrollIntoView({ block: "nearest", inline: "nearest" });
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
    saveCurrentEditorViewState();
    persistSession();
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
    if (fileHandle) {
      tab.fileHandle = fileHandle;
      tab.sourceFile = null;
    }
    tab.needsSaveAs = false;
    tab.savedContent = tab.content;
    tab.dirty = false;
    persistSession();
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
      persistSession();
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

  function updateTabPathOnRename(oldPath, newPath, newName, newHandle, tabId) {
    tabs.forEach(function (t) {
      if (tabId ? t.id === tabId : t.path === oldPath) {
        t.path = newPath;
        t.title = newName;
        t.fileHandle = newHandle;
      }
    });
    persistSession();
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
    restoreSession: restoreSession,
    saveSessionView: saveSessionView,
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
