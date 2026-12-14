/* ==========================================================================
   MarkDown Studio - Main Application Controller (app.js)
   Manages Layout, Preview Hide/Show, Resizers, Scroll Sync, Menus & Modals
   ========================================================================== */

window.MDApp = window.MDApp || {};

(function (MDApp) {
  "use strict";

  function safeGetStorage(key, fallback) {
    try {
      var val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {}
  }

  var state = {
    sidebarVisible: true,
    previewVisible: true,
    viewMode: "split", // 'split' | 'editor-only' | 'preview-only'
    scrollSync: true,
    showLineNumbers: true,
    wordWrap: true,
    theme: safeGetStorage("md_studio_theme", "dark"),
    fontSize: parseInt(safeGetStorage("md_studio_fontsize", "15"), 10) || 15
  };

  var isSyncingEditor = false;
  var isSyncingPreview = false;
  var previousEditorMode = "split";
  var previousEditorScroll = 0;
  var previousPreviewScroll = 0;
  var previewDocument = null;

  var WELCOME_GUIDE_MD = [
    "# MarkDown Studio에 오신 것을 환영합니다",
    "",
    "**Typora**와 **Obsidian**의 장점을 결합한 **폐쇄망(오프라인) 완벽 호환 마크다운 에디터**입니다.",
    "",
    "[TOC]",
    "",
    "---",
    "",
    "## 1. 핵심 화면 구성",
    "",
    "1. **최상단 확장형 메인 메뉴바**: `파일`, `편집`, `문단`, `서식/삽입`, `보기`, `도움말` 메뉴를 마우스 클릭으로 펼쳐 모든 기능을 실행할 수 있으며, `MDApp.MenuBar.registerMenu()` API로 손쉽게 새 메뉴를 확장할 수 있습니다.",
    "2. **좌측 폴더 및 파일 트리**: **[폴더 열기]** 버튼을 눌러 내 PC의 로컬 폴더를 열면 하위 폴더와 `.md` 파일 목록을 트리 형태로 탐색하고 직접 편집·저장할 수 있습니다.",
    "3. **중앙 마크다운 에디터**: 다중 탭(Multi-tab), 줄 번호, 서식 툴바, 스마트 리스트 자동 완성, 문서 내 찾기/바꾸기(`Ctrl+F`)를 지원합니다.",
    "4. **우측 실시간 미리보기 (숨김 가능)**: 우측 상단 또는 툴바의 **[미리보기 숨김/표시]** 버튼(`Ctrl+P`)으로 언제든 미리보기 창을 숨기거나 다시 펼칠 수 있습니다.",
    "",
    "> [!TIP] 미리보기 체크박스 실시간 연동",
    "> 우측 미리보기 화면에서 아래 체크박스를 직접 클릭해 보세요! 중앙 에디터의 `- [ ]` 코드가 실시간으로 `- [x]`로 함께 변경됩니다.",
    "",
    "- [x] 좌측 로컬 폴더/파일 트리 탐색기 구현",
    "- [x] 중앙 마크다운 다중 탭 에디터 구현",
    "- [x] 우측 실시간 마크다운 미리보기 및 숨김/표시 토글 구현",
    "- [ ] 좌측 상단 **[폴더 열기]** 버튼으로 내 PC 폴더 열어보기",
    "",
    "---",
    "",
    "## 2. 마크다운 문법 미리보기 샘플",
    "",
    "### 2.1 텍스트 강조 및 인라인 문법",
    "- **굵은 텍스트 (Bold)**, *기울임 (Italic)*, ~~취소선 (Strikethrough)~~, ==옵시디언 스타일 형광펜 하이라이트==",
    "- 인라인 코드: `window.showDirectoryPicker()` 및 `MDApp.MenuBar.registerMenu()`",
    "",
    "### 2.2 코드 블록 및 문법 강조 (오프라인 내장)",
    "```javascript",
    "// 상단 메인 메뉴에 새로운 커스텀 메뉴를 동적으로 확장하는 예제",
    "MDApp.registerPlugin({",
    "  id: 'custom-tools',",
    "  init: function (app) {",
    "    app.MenuBar.registerMenu({",
    "      id: 'custom',",
    "      label: '확장기능(X)',",
    "      order: 55,",
    "      items: [",
    "        { label: '회의록 템플릿 삽입', action: () => app.Editor.insertSnippet('# 회의록\\n') }",
    "      ]",
    "    });",
    "  }",
    "});",
    "```",
    "",
    "### 2.3 표 (GFM Table)",
    "| 영역 | 주요 기능 | 단축키 |",
    "| :--- | :--- | :---: |",
    "| **상단 메뉴바** | 드롭다운 메뉴 및 플러그인 확장 | 마우스 클릭 |",
    "| **좌측 패널** | 로컬 폴더 열기 / 파일 트리 탐색 | `Ctrl + \\` |",
    "| **중앙 에디터** | 마크다운 작성 및 로컬 파일 즉시 저장 | `Ctrl + S` |",
    "| **우측 미리보기** | 실시간 렌더링 및 **창 숨김/표시 토글** | `Ctrl + P` |",
    "",
    "> [!NOTE] 폐쇄망(Air-Gapped) 동작 보장",
    "> 외부 CDN이나 인터넷 연결 없이 `index.html` 실행만으로 모든 파서와 아이콘, 스타일이 100% 동작합니다."
  ].join("\n");

  /* ------------------------------------------------------------------------
     1. Layout & View State Management (Preview Hide/Show, Sidebar, Theme)
     ------------------------------------------------------------------------ */
  function applyLayoutState() {
    var sidebarEl = document.getElementById("sidebar-pane");
    var resizerSidebar = document.getElementById("resizer-sidebar");
    var editorPane = document.getElementById("editor-pane");
    var resizerPreview = document.getElementById("resizer-preview");
    var previewPane = document.getElementById("preview-pane");
    var lineNumbersEl = document.getElementById("line-numbers");
    var textarea = document.getElementById("markdown-input");
    var previewMode = isPreviewMode();
    var sidebarVisible = previewMode || state.sidebarVisible;
    document.documentElement.setAttribute("data-view-mode", state.viewMode);

    // 1. Sidebar visibility
    if (sidebarEl && resizerSidebar) {
      sidebarEl.classList.toggle("hidden", !sidebarVisible);
      resizerSidebar.classList.toggle("hidden", !sidebarVisible);
    }

    // 2. Editor & Preview visibility based on previewVisible / viewMode
    if (previewMode) {
      state.previewVisible = true;
      if (editorPane) editorPane.classList.add("hidden");
      if (resizerPreview) resizerPreview.classList.add("hidden");
      if (previewPane) {
        previewPane.classList.remove("hidden");
        previewPane.classList.add("full-width");
      }
    } else if (!state.previewVisible || state.viewMode === "editor-only") {
      state.previewVisible = false;
      state.viewMode = "editor-only";
      if (editorPane) editorPane.classList.remove("hidden");
      if (resizerPreview) resizerPreview.classList.add("hidden");
      if (previewPane) {
        previewPane.classList.add("hidden");
        previewPane.classList.remove("full-width");
      }
    } else {
      state.viewMode = "split";
      state.previewVisible = true;
      if (editorPane) editorPane.classList.remove("hidden");
      if (resizerPreview) resizerPreview.classList.remove("hidden");
      if (previewPane) {
        previewPane.classList.remove("hidden");
        previewPane.classList.remove("full-width");
      }
    }

    // 3. Line numbers & word wrap
    if (lineNumbersEl) {
      lineNumbersEl.classList.toggle("hidden", !state.showLineNumbers);
    }
    if (textarea) {
      textarea.classList.toggle("nowrap", !state.wordWrap);
    }

    // 4. Theme & Font size
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.style.setProperty("--editor-font-size", state.fontSize + "px");

    // 5. Update toolbar active buttons
    var btnToggleSidebar = document.getElementById("btn-toggle-sidebar");
    if (btnToggleSidebar) btnToggleSidebar.classList.toggle("active", sidebarVisible);

    var btnPreviewMode = document.getElementById("btn-preview-mode");
    btnPreviewMode.classList.toggle("active", previewMode);
    btnPreviewMode.setAttribute("aria-pressed", String(previewMode));

    var btnTogglePreview = document.getElementById("btn-toggle-preview");
    if (btnTogglePreview) {
      btnTogglePreview.classList.toggle("active", state.previewVisible);
      var labelSpan = btnTogglePreview.querySelector(".preview-toggle-label");
      if (labelSpan) {
        labelSpan.textContent = state.previewVisible ? "미리보기 숨김" : "미리보기 표시";
      }
    }

    var btnScrollSync = document.getElementById("btn-scroll-sync");
    if (btnScrollSync) btnScrollSync.classList.toggle("active", state.scrollSync);

    updateStatusBar();
  }

  function toggleSidebar() {
    if (isPreviewMode()) return;
    state.sidebarVisible = !state.sidebarVisible;
    applyLayoutState();
  }

  function togglePreview() {
    if (isPreviewMode()) setViewMode(previousEditorMode);
    else setViewMode(state.previewVisible ? "editor-only" : "split");
  }

  function isPreviewMode() {
    return state.viewMode === "preview-only";
  }

  function canEdit() {
    return !isPreviewMode();
  }

  function setViewMode(mode) {
    var wasPreviewing = isPreviewMode();
    if (mode === state.viewMode) return;
    var textarea = document.getElementById("markdown-input");
    var previewScroll = document.getElementById("preview-scroll-container");
    if (mode === "preview-only") {
      previousEditorMode = state.viewMode;
      previousEditorScroll = textarea.scrollTop;
      previousPreviewScroll = previewScroll.scrollTop;
      MDApp.TabManager.saveSessionView();
      previewDocument = MDApp.TabManager.getActiveTab();
    } else {
      previewDocument = null;
    }

    state.viewMode = mode;
    state.previewVisible = mode !== "editor-only";
    applyLayoutState();
    if (isPreviewMode() || wasPreviewing) {
      renderPreviewMode();
      MDApp.FSManager.renderTree();
      if (wasPreviewing) {
        isSyncingPreview = true;
        previewScroll.scrollTop = previousPreviewScroll;
        textarea.scrollTop = previousEditorScroll;
        requestAnimationFrame(function () { isSyncingPreview = false; });
      }
    }
  }

  function getDisplayedDocument() {
    if (!isPreviewMode()) return MDApp.TabManager.getActiveTab();
    return previewDocument && typeof previewDocument.content === "string" ? previewDocument : null;
  }

  function getPreviewFilePath() {
    return previewDocument && previewDocument.node ? previewDocument.node.path : null;
  }

  function renderPreviewMode() {
    var previewMode = isPreviewMode();
    var visibleDocument = getDisplayedDocument();
    var titleEl = document.getElementById("preview-title");
    var messageEl = document.getElementById("preview-message");
    var editButton = document.getElementById("preview-edit-btn");
    titleEl.textContent = previewMode && previewDocument ? previewDocument.title : "마크다운 미리보기";
    titleEl.title = titleEl.textContent;
    messageEl.hidden = !previewMode || Boolean(visibleDocument);
    if (!messageEl.hidden) {
      messageEl.textContent = previewDocument
        ? (previewDocument.error || "파일을 불러오는 중입니다.")
        : "왼쪽 파일 목록에서 미리 볼 문서를 선택하세요.";
    }
    editButton.hidden = !previewMode;
    editButton.disabled = !visibleDocument;
    document.getElementById("preview-export-btn").disabled = previewMode && !visibleDocument;
    document.getElementById("preview-close-btn").title = previewMode
      ? "미리보기 모드 종료 (Ctrl+P)"
      : "우측 미리보기 창 숨기기 (Ctrl+P)";
    if (previewMode) {
      MDApp.Editor.renderDocumentPreview(visibleDocument ? visibleDocument.content : "", true);
      document.getElementById("preview-scroll-container").scrollTop = 0;
    } else {
      MDApp.Editor.renderPreview();
    }
    updateStatusBar();
  }

  async function previewFile(node) {
    var selection = { node: node, title: node.name, path: node.path };
    previewDocument = selection;
    renderPreviewMode();
    MDApp.FSManager.renderTree();

    try {
      var tab = await MDApp.FSManager.findOpenFileTab(node);
      if (previewDocument !== selection) return;
      var content = tab && tab.dirty ? tab.content : await MDApp.FSManager.readFileNode(node);
      if (previewDocument !== selection) return;
      selection.tab = tab;
      selection.content = content;
      selection.dirty = Boolean(tab && tab.dirty);
    } catch (err) {
      if (previewDocument !== selection) return;
      console.error("[FSManager] Failed to preview file:", err);
      selection.error = "파일을 읽을 수 없습니다. 파일에 접근할 수 있는지 확인해 주세요.";
    }
    renderPreviewMode();
  }

  function clearFilePreview() {
    if (!isPreviewMode()) return;
    previewDocument = null;
    renderPreviewMode();
  }

  function editPreview() {
    var selection = getDisplayedDocument();
    if (!isPreviewMode() || !selection) return;
    setViewMode(previousEditorMode);
    if (selection.node) {
      MDApp.FSManager.activateFileNode(selection.node, selection.content, selection.tab);
    }
    document.getElementById("markdown-input").focus({ preventScroll: true });
  }

  function toggleScrollSync() {
    state.scrollSync = !state.scrollSync;
    applyLayoutState();
    showToast("양방향 스크롤 동기화: " + (state.scrollSync ? "켜짐" : "꺼짐"), "info");
  }

  function toggleTheme() {
    state.theme = state.theme === "dark" ? "light" : "dark";
    safeSetStorage("md_studio_theme", state.theme);
    applyLayoutState();
  }

  function adjustFontSize(delta) {
    if (delta === 0) {
      state.fontSize = 15;
    } else {
      state.fontSize = Math.max(11, Math.min(26, state.fontSize + delta));
    }
    safeSetStorage("md_studio_fontsize", String(state.fontSize));
    applyLayoutState();
  }

  /* ------------------------------------------------------------------------
     2. Bidirectional Scroll Synchronization & Pane Resizers
     ------------------------------------------------------------------------ */
  function handleEditorScroll() {
    if (!state.scrollSync || state.viewMode !== "split" || isSyncingEditor) return;
    var textarea = document.getElementById("markdown-input");
    var previewScroll = document.getElementById("preview-scroll-container");
    if (!textarea || !previewScroll) return;

    var maxEditor = textarea.scrollHeight - textarea.clientHeight;
    var maxPreview = previewScroll.scrollHeight - previewScroll.clientHeight;
    if (maxEditor <= 0 || maxPreview <= 0) return;

    isSyncingPreview = true;
    var ratio = textarea.scrollTop / maxEditor;
    previewScroll.scrollTop = ratio * maxPreview;
    setTimeout(function () {
      isSyncingPreview = false;
    }, 40);
  }

  function initPreviewScrollSync() {
    var previewScroll = document.getElementById("preview-scroll-container");
    var textarea = document.getElementById("markdown-input");
    var lineNumbersEl = document.getElementById("line-numbers");
    if (!previewScroll || !textarea) return;

    previewScroll.addEventListener("scroll", function () {
      if (!state.scrollSync || state.viewMode !== "split" || isSyncingPreview) return;
      var maxPreview = previewScroll.scrollHeight - previewScroll.clientHeight;
      var maxEditor = textarea.scrollHeight - textarea.clientHeight;
      if (maxPreview <= 0 || maxEditor <= 0) return;

      isSyncingEditor = true;
      var ratio = previewScroll.scrollTop / maxPreview;
      textarea.scrollTop = ratio * maxEditor;
      if (lineNumbersEl) lineNumbersEl.scrollTop = textarea.scrollTop;
      setTimeout(function () {
        isSyncingEditor = false;
      }, 40);
    });
  }

  function initResizers() {
    var workspace = document.getElementById("workspace");
    var sidebarPane = document.getElementById("sidebar-pane");
    var previewPane = document.getElementById("preview-pane");
    var resizerSidebar = document.getElementById("resizer-sidebar");
    var resizerPreview = document.getElementById("resizer-preview");

    // 1. Sidebar Resizer
    if (resizerSidebar && sidebarPane) {
      resizerSidebar.addEventListener("mousedown", function (e) {
        e.preventDefault();
        resizerSidebar.classList.add("dragging");
        var onMove = function (moveEvent) {
          var newWidth = Math.max(170, Math.min(500, moveEvent.clientX));
          sidebarPane.style.width = newWidth + "px";
        };
        var onUp = function () {
          resizerSidebar.classList.remove("dragging");
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      });

      resizerSidebar.addEventListener("dblclick", function () {
        sidebarPane.style.width = "260px";
      });
    }

    // 2. Preview Resizer
    if (resizerPreview && previewPane && workspace) {
      resizerPreview.addEventListener("mousedown", function (e) {
        e.preventDefault();
        resizerPreview.classList.add("dragging");
        var onMove = function (moveEvent) {
          var rect = workspace.getBoundingClientRect();
          var rightWidth = rect.right - moveEvent.clientX;
          var clamped = Math.max(240, Math.min(rect.width - 280, rightWidth));
          previewPane.style.width = clamped + "px";
        };
        var onUp = function () {
          resizerPreview.classList.remove("dragging");
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      });

      resizerPreview.addEventListener("dblclick", function () {
        previewPane.style.width = "45%";
      });
    }
  }

  /* ------------------------------------------------------------------------
     3. Register Built-in Commands & Extensible Top Main Menu Bar
     ------------------------------------------------------------------------ */
  function registerDefaultCommandsAndMenus() {
    var C = MDApp.Commands;
    var M = MDApp.MenuBar;
    function registerEditorCommand(id, config) {
      config.isEnabled = canEdit;
      C.register(id, config);
    }

    // --- File Commands ---
    C.register("file.openFolder", {
      label: "로컬 폴더 열기...",
      shortcut: "Ctrl+O",
      execute: function () { MDApp.FSManager.openFolder(); }
    });
    registerEditorCommand("file.openFile", {
      label: "단일 파일 열기...",
      shortcut: "Ctrl+Shift+O",
      execute: function () { MDApp.FSManager.openSingleLocalFile(); }
    });
    C.register("file.refreshTree", {
      label: "폴더 트리 새로고침",
      shortcut: "F5",
      execute: function () { MDApp.FSManager.refreshTree(); }
    });
    registerEditorCommand("file.newFile", {
      label: "새 마크다운 파일",
      shortcut: "Ctrl+N",
      execute: function () { MDApp.FSManager.promptNewFile(); }
    });
    registerEditorCommand("file.newTab", {
      label: "빈 탭 열기",
      shortcut: "Ctrl+Alt+N",
      execute: function () { MDApp.TabManager.createNewUntitledTab(); }
    });
    registerEditorCommand("file.newFolder", {
      label: "새 폴더 만들기...",
      execute: function () { MDApp.FSManager.promptNewFolder(); }
    });
    registerEditorCommand("file.save", {
      label: "저장",
      shortcut: "Ctrl+S",
      execute: function () {
        var tab = MDApp.TabManager.getActiveTab();
        MDApp.FSManager.saveTabToDisk(tab, false);
      }
    });
    registerEditorCommand("file.saveAs", {
      label: "다른 이름으로 저장...",
      shortcut: "Ctrl+Shift+S",
      execute: function () {
        var tab = MDApp.TabManager.getActiveTab();
        MDApp.FSManager.saveTabToDisk(tab, true);
      }
    });
    registerEditorCommand("file.saveAll", {
      label: "모든 탭 저장",
      execute: function () { MDApp.TabManager.saveAllTabs(); }
    });
    C.register("file.exportMd", {
      label: "마크다운(.md) 파일 다운로드",
      isEnabled: function () { return Boolean(getDisplayedDocument()); },
      execute: function () {
        var tab = getDisplayedDocument();
        if (!tab) return;
        MDApp.FSManager.downloadFile(tab.title || "document.md", tab.content, "text/markdown;charset=utf-8");
      }
    });
    C.register("file.exportHtml", {
      label: "HTML 문서(.html)로 내보내기",
      isEnabled: function () { return Boolean(getDisplayedDocument()); },
      execute: function () { exportCurrentTabAsHtml(); }
    });
    C.register("file.editPreview", {
      label: "미리보기 문서 편집하기",
      isEnabled: function () { return isPreviewMode() && Boolean(getDisplayedDocument()); },
      execute: editPreview
    });
    registerEditorCommand("file.closeTab", {
      label: "현재 탭 닫기",
      shortcut: "Ctrl+W",
      execute: function () {
        var tab = MDApp.TabManager.getActiveTab();
        if (tab) MDApp.TabManager.closeTab(tab.id, false);
      }
    });
    registerEditorCommand("file.closeAllTabs", {
      label: "모든 탭 닫기",
      execute: function () { MDApp.TabManager.closeAllTabs(); }
    });

    // --- Edit Commands ---
    registerEditorCommand("edit.undo", {
      label: "실행 취소",
      shortcut: "Ctrl+Z",
      execute: function () { MDApp.Editor.undo(); }
    });
    registerEditorCommand("edit.redo", {
      label: "다시 실행",
      shortcut: "Ctrl+Y",
      execute: function () { MDApp.Editor.redo(); }
    });
    registerEditorCommand("edit.find", {
      label: "찾기 및 바꾸기...",
      shortcut: "Ctrl+F",
      execute: function () { MDApp.Editor.toggleFindBar(); }
    });
    registerEditorCommand("edit.insertDate", {
      label: "현재 날짜/시간 삽입",
      shortcut: "F6",
      execute: function () { MDApp.Editor.insertDateTime(); }
    });

    // --- Paragraph / Format Commands ---
    registerEditorCommand("format.h1", {
      label: "제목 1 (H1)",
      shortcut: "Ctrl+1",
      execute: function () { MDApp.Editor.setHeadingLevel(1); }
    });
    registerEditorCommand("format.h2", {
      label: "제목 2 (H2)",
      shortcut: "Ctrl+2",
      execute: function () { MDApp.Editor.setHeadingLevel(2); }
    });
    registerEditorCommand("format.h3", {
      label: "제목 3 (H3)",
      shortcut: "Ctrl+3",
      execute: function () { MDApp.Editor.setHeadingLevel(3); }
    });
    registerEditorCommand("format.h4", {
      label: "제목 4 (H4)",
      shortcut: "Ctrl+4",
      execute: function () { MDApp.Editor.setHeadingLevel(4); }
    });
    registerEditorCommand("format.bold", {
      label: "굵게 (Bold)",
      shortcut: "Ctrl+B",
      execute: function () { MDApp.Editor.wrapSelection("**", "**", "굵은 텍스트"); }
    });
    registerEditorCommand("format.italic", {
      label: "기울임 (Italic)",
      shortcut: "Ctrl+I",
      execute: function () { MDApp.Editor.wrapSelection("*", "*", "기울임 텍스트"); }
    });
    registerEditorCommand("format.strike", {
      label: "취소선 (Strikethrough)",
      shortcut: "Alt+Shift+5",
      execute: function () { MDApp.Editor.wrapSelection("~~", "~~", "취소선"); }
    });
    registerEditorCommand("format.highlight", {
      label: "형광펜 하이라이트 (==)",
      execute: function () { MDApp.Editor.wrapSelection("==", "==", "강조 텍스트"); }
    });
    registerEditorCommand("format.inlineCode", {
      label: "인라인 코드 (`)",
      execute: function () { MDApp.Editor.wrapSelection("`", "`", "code"); }
    });
    registerEditorCommand("format.ul", {
      label: "글머리 기호 목록 (-)",
      execute: function () { MDApp.Editor.prefixSelectedLines("- "); }
    });
    registerEditorCommand("format.ol", {
      label: "번호 매기기 목록 (1.)",
      execute: function () { MDApp.Editor.prefixSelectedLines("1. "); }
    });
    registerEditorCommand("format.task", {
      label: "체크리스트 (- [ ])",
      execute: function () { MDApp.Editor.prefixSelectedLines("- [ ] "); }
    });
    registerEditorCommand("format.quote", {
      label: "인용구 (>)",
      execute: function () { MDApp.Editor.prefixSelectedLines("> "); }
    });
    registerEditorCommand("format.codeblock", {
      label: "코드 블록 삽입 (```)",
      execute: function () { MDApp.Editor.insertCodeBlock("javascript"); }
    });
    registerEditorCommand("format.table", {
      label: "표(Table) 삽입...",
      shortcut: "Ctrl+T",
      execute: function () { MDApp.Editor.insertTableModal(); }
    });
    registerEditorCommand("format.link", {
      label: "링크 삽입...",
      shortcut: "Ctrl+K",
      execute: function () { MDApp.Editor.insertLinkModal(); }
    });
    registerEditorCommand("format.image", {
      label: "이미지 삽입...",
      execute: function () { MDApp.Editor.insertImageModal(); }
    });
    registerEditorCommand("format.hr", {
      label: "수평 구분선 (---)",
      execute: function () { MDApp.Editor.insertSnippet("\n---\n"); }
    });
    registerEditorCommand("format.toc", {
      label: "목차 ([TOC]) 삽입",
      execute: function () { MDApp.Editor.insertSnippet("\n[TOC]\n"); }
    });

    // --- View Commands ---
    registerEditorCommand("view.toggleSidebar", {
      label: "좌측 폴더/파일 목록 표시",
      shortcut: "Ctrl+\\",
      isChecked: function () { return state.sidebarVisible; },
      execute: function () { toggleSidebar(); }
    });
    C.register("view.togglePreview", {
      label: "우측 마크다운 미리보기 표시",
      shortcut: "Ctrl+P",
      isChecked: function () { return state.previewVisible; },
      execute: function () { togglePreview(); }
    });
    C.register("view.modeSplit", {
      label: "분할 화면 (에디터 + 미리보기)",
      isChecked: function () { return state.viewMode === "split"; },
      execute: function () { setViewMode("split"); }
    });
    C.register("view.modeEditor", {
      label: "에디터 단독 모드 (미리보기 숨김)",
      isChecked: function () { return state.viewMode === "editor-only"; },
      execute: function () { setViewMode("editor-only"); }
    });
    C.register("view.modePreview", {
      label: "미리보기 모드 (읽기 전용)",
      isChecked: isPreviewMode,
      execute: function () { setViewMode(isPreviewMode() ? previousEditorMode : "preview-only"); }
    });
    registerEditorCommand("view.toggleScrollSync", {
      label: "에디터 ↔ 미리보기 스크롤 동기화",
      isChecked: function () { return state.scrollSync; },
      execute: function () { toggleScrollSync(); }
    });
    registerEditorCommand("view.toggleLineNumbers", {
      label: "에디터 줄 번호 표시",
      isChecked: function () { return state.showLineNumbers; },
      execute: function () {
        state.showLineNumbers = !state.showLineNumbers;
        applyLayoutState();
      }
    });
    registerEditorCommand("view.toggleWordWrap", {
      label: "자동 줄바꿈 (Word Wrap)",
      isChecked: function () { return state.wordWrap; },
      execute: function () {
        state.wordWrap = !state.wordWrap;
        applyLayoutState();
      }
    });
    C.register("view.zoomIn", {
      label: "글자 크기 확대",
      shortcut: "Ctrl+=",
      execute: function () { adjustFontSize(1); }
    });
    C.register("view.zoomOut", {
      label: "글자 크기 축소",
      shortcut: "Ctrl+-",
      execute: function () { adjustFontSize(-1); }
    });
    C.register("view.zoomReset", {
      label: "글자 크기 기본값 (15px)",
      shortcut: "Ctrl+0",
      execute: function () { adjustFontSize(0); }
    });
    C.register("view.toggleTheme", {
      label: "다크 / 라이트 테마 전환",
      execute: function () { toggleTheme(); }
    });

    // --- Help & Extensibility Commands ---
    registerEditorCommand("help.openGuide", {
      label: "마크다운 문법 & 사용 가이드 열기",
      execute: function () {
        MDApp.TabManager.openTab({
          path: null,
          title: "환영 가이드.md",
          content: WELCOME_GUIDE_MD,
          dirty: false
        });
      }
    });
    C.register("help.shortcuts", {
      label: "단축키 안내",
      shortcut: "F1",
      execute: function () { showShortcutsModal(); }
    });
    C.register("help.demoPlugin", {
      label: "상단 메뉴 확장 데모 실행 (플러그인 메뉴 추가)",
      execute: function () { activateDemoExtensionMenu(); }
    });
    C.register("help.about", {
      label: "MarkDown Studio 정보",
      execute: function () { showAboutModal(); }
    });

    // --- Register Top-Level Main Menus ---
    M.registerMenu({
      id: "file",
      label: "파일(F)",
      order: 10,
      items: [
        { command: "file.openFolder" },
        { command: "file.openFile" },
        { command: "file.refreshTree" },
        { type: "divider" },
        { command: "file.newFile" },
        { command: "file.newTab" },
        { command: "file.newFolder" },
        { type: "divider" },
        { command: "file.save" },
        { command: "file.saveAs" },
        { command: "file.saveAll" },
        { type: "divider" },
        {
          type: "submenu",
          label: "내보내기 (Export)",
          items: [
            { command: "file.exportMd" },
            { command: "file.exportHtml" }
          ]
        },
        { type: "divider" },
        { command: "file.closeTab" },
        { command: "file.closeAllTabs" }
      ]
    });

    M.registerMenu({
      id: "edit",
      label: "편집(E)",
      order: 20,
      items: [
        { command: "edit.undo" },
        { command: "edit.redo" },
        { type: "divider" },
        { command: "edit.find" },
        { type: "divider" },
        { command: "edit.insertDate" }
      ]
    });

    M.registerMenu({
      id: "paragraph",
      label: "문단(P)",
      order: 30,
      items: [
        { command: "format.h1" },
        { command: "format.h2" },
        { command: "format.h3" },
        { command: "format.h4" },
        { type: "divider" },
        { command: "format.ul" },
        { command: "format.ol" },
        { command: "format.task" },
        { type: "divider" },
        { command: "format.quote" },
        {
          type: "submenu",
          label: "콜아웃 박스 삽입 (Callout)",
          items: [
            { label: "[!NOTE] 참고 콜아웃", isEnabled: canEdit, action: function () { MDApp.Editor.insertCallout("NOTE"); } },
            { label: "[!TIP] 팁 콜아웃", isEnabled: canEdit, action: function () { MDApp.Editor.insertCallout("TIP"); } },
            { label: "[!IMPORTANT] 중요 콜아웃", isEnabled: canEdit, action: function () { MDApp.Editor.insertCallout("IMPORTANT"); } },
            { label: "[!WARNING] 주의 콜아웃", isEnabled: canEdit, action: function () { MDApp.Editor.insertCallout("WARNING"); } },
            { label: "[!CAUTION] 경고 콜아웃", isEnabled: canEdit, action: function () { MDApp.Editor.insertCallout("CAUTION"); } }
          ]
        }
      ]
    });

    M.registerMenu({
      id: "insert",
      label: "서식/삽입(I)",
      order: 40,
      items: [
        { command: "format.bold" },
        { command: "format.italic" },
        { command: "format.strike" },
        { command: "format.highlight" },
        { command: "format.inlineCode" },
        { type: "divider" },
        { command: "format.codeblock" },
        { command: "format.table" },
        { command: "format.link" },
        { command: "format.image" },
        { type: "divider" },
        { command: "format.toc" },
        { command: "format.hr" }
      ]
    });

    M.registerMenu({
      id: "view",
      label: "보기(V)",
      order: 50,
      items: [
        { command: "view.toggleSidebar" },
        { command: "view.togglePreview" },
        { type: "divider" },
        {
          type: "submenu",
          label: "화면 레이아웃 모드",
          items: [
            { command: "view.modeSplit" },
            { command: "view.modeEditor" },
            { command: "view.modePreview" }
          ]
        },
        { type: "divider" },
        { command: "view.toggleScrollSync" },
        { command: "view.toggleLineNumbers" },
        { command: "view.toggleWordWrap" },
        { type: "divider" },
        { command: "view.zoomIn" },
        { command: "view.zoomOut" },
        { command: "view.zoomReset" },
        { type: "divider" },
        { command: "view.toggleTheme" }
      ]
    });

    M.registerMenu({
      id: "help",
      label: "도움말(H)",
      order: 60,
      items: [
        { command: "help.openGuide" },
        { command: "help.shortcuts" },
        { type: "divider" },
        { command: "help.demoPlugin" },
        { type: "divider" },
        { command: "help.about" }
      ]
    });
  }

  var demoPluginRegistered = false;
  function activateDemoExtensionMenu() {
    if (demoPluginRegistered) {
      showToast("이미 상단 메뉴바에 [확장도구(T)] 메뉴가 추가되어 있습니다!", "info");
      return;
    }
    demoPluginRegistered = true;
    MDApp.registerPlugin({
      id: "demo-template-tools",
      name: "업무 템플릿 확장 메뉴",
      init: function (app) {
        app.MenuBar.registerMenu({
          id: "tools",
          label: "확장도구(T)",
          order: 55,
          items: [
            {
              label: "회의록 템플릿 삽입",
              isEnabled: canEdit,
              action: function () {
                app.Editor.insertSnippet(
                  "\n## 주간 회의록\n- **일시**: \n- **참석자**: \n\n### 주요 안건\n1. \n\n### 결정 사항\n- [ ] \n"
                );
              }
            },
            {
              label: "장애/이슈 보고서 템플릿 삽입",
              isEnabled: canEdit,
              action: function () {
                app.Editor.insertSnippet(
                  "\n## 이슈 리포트\n> [!WARNING] 현상 요약\n> \n\n### 원인 분석\n- \n\n### 조치 내역\n- [ ] \n"
                );
              }
            },
            { type: "divider" },
            {
              label: "현재 문서 단어 통계 팝업",
              isEnabled: canEdit,
              action: function () {
                var st = app.Editor.getStats();
                app.App.showConfirmModal({
                  title: "문서 상세 통계",
                  message:
                    "총 줄 수: " + st.lines + "줄 / 단어 수: " + st.words + "개 / 글자 수: " + st.chars + "자",
                  confirmText: "확인"
                });
              }
            }
          ]
        });
      }
    });
    showToast("상단 메인 메뉴에 [확장도구(T)] 메뉴가 동적으로 추가되었습니다!", "success");
  }

  /* ------------------------------------------------------------------------
     4. Global Keyboard Shortcuts
     ------------------------------------------------------------------------ */
  function initGlobalShortcuts() {
    window.addEventListener("keydown", function (e) {
      var ctrl = e.ctrlKey || e.metaKey;
      var shift = e.shiftKey;
      var key = e.key.toLowerCase();

      if (e.key === "F1") {
        e.preventDefault();
        MDApp.Commands.execute("help.shortcuts");
        return;
      }
      if (e.key === "F5") {
        e.preventDefault();
        MDApp.Commands.execute("file.refreshTree");
        return;
      }
      if (e.key === "F6") {
        e.preventDefault();
        MDApp.Commands.execute("edit.insertDate");
        return;
      }

      if (!ctrl) return;

      if (key === "s") {
        e.preventDefault();
        if (shift) {
          MDApp.Commands.execute("file.saveAs");
        } else {
          MDApp.Commands.execute("file.save");
        }
      } else if (key === "o") {
        e.preventDefault();
        if (shift) {
          MDApp.Commands.execute("file.openFile");
        } else {
          MDApp.Commands.execute("file.openFolder");
        }
      } else if (key === "n") {
        e.preventDefault();
        MDApp.Commands.execute("file.newFile");
      } else if (key === "w") {
        e.preventDefault();
        MDApp.Commands.execute("file.closeTab");
      } else if (key === "p") {
        e.preventDefault();
        MDApp.Commands.execute("view.togglePreview");
      } else if (e.key === "\\") {
        e.preventDefault();
        MDApp.Commands.execute("view.toggleSidebar");
      } else if (key === "b") {
        e.preventDefault();
        MDApp.Commands.execute("format.bold");
      } else if (key === "i") {
        e.preventDefault();
        MDApp.Commands.execute("format.italic");
      } else if (key === "k") {
        e.preventDefault();
        MDApp.Commands.execute("format.link");
      } else if (key === "t") {
        e.preventDefault();
        MDApp.Commands.execute("format.table");
      } else if (key === "f") {
        if (isPreviewMode()) return;
        e.preventDefault();
        MDApp.Commands.execute("edit.find");
      } else if (key === "1" || key === "2" || key === "3" || key === "4") {
        e.preventDefault();
        MDApp.Commands.execute("format.h" + key);
      } else if (key === "=" || key === "+") {
        e.preventDefault();
        MDApp.Commands.execute("view.zoomIn");
      } else if (key === "-") {
        e.preventDefault();
        MDApp.Commands.execute("view.zoomOut");
      } else if (key === "0") {
        e.preventDefault();
        MDApp.Commands.execute("view.zoomReset");
      }
    });
  }

  /* ------------------------------------------------------------------------
     5. Status Bar, Modals, Toast, and HTML Export
     ------------------------------------------------------------------------ */
  function updateStatusBar() {
    var tab = MDApp.TabManager ? MDApp.TabManager.getActiveTab() : null;
    var stats = MDApp.Editor ? MDApp.Editor.getStats() : { line: 1, col: 1, chars: 0, words: 0, lines: 1 };

    var statusFileEl = document.getElementById("status-file-info");
    var statusDotEl = document.getElementById("status-save-dot");
    var statusCursorEl = document.getElementById("status-cursor");
    var statusCountsEl = document.getElementById("status-counts");
    var statusSyncEl = document.getElementById("status-scroll-sync");
    var statusPreviewEl = document.getElementById("status-preview-toggle");

    if (isPreviewMode()) {
      var selected = previewDocument;
      statusFileEl.textContent = selected
        ? (selected.path || selected.title) + (selected.dirty ? " (미저장)" : "")
        : "선택된 문서 없음";
      statusPreviewEl.textContent = "미리보기 모드";
      return;
    }

    if (statusFileEl && tab) {
      statusFileEl.textContent = (tab.path || tab.title) + (tab.dirty ? " (수정됨)" : " (저장됨)");
    }
    if (statusDotEl && tab) {
      statusDotEl.classList.toggle("dirty", Boolean(tab.dirty));
    }
    if (statusCursorEl) {
      statusCursorEl.textContent = "줄 " + stats.line + ", 열 " + stats.col;
    }
    if (statusCountsEl) {
      statusCountsEl.textContent = stats.lines + "줄 · " + stats.words + "단어 · " + stats.chars + "자";
    }
    if (statusSyncEl) {
      statusSyncEl.textContent = "스크롤 동기화: " + (state.scrollSync ? "ON" : "OFF");
    }
    if (statusPreviewEl) {
      statusPreviewEl.textContent = "미리보기: " + (state.previewVisible ? "표시됨" : "숨김");
    }
  }

  function exportCurrentTabAsHtml() {
    var tab = getDisplayedDocument();
    if (!tab) return;
    var renderedBody = MDApp.MarkdownEngine.render(tab.content);
    var docTitle = (tab.title || "document").replace(/\.md$/i, "");
    var fullHtml = [
      "<!DOCTYPE html>",
      '<html lang="ko">',
      "<head>",
      '<meta charset="UTF-8" />',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      "<title>" + MDApp.MarkdownEngine.escapeHtml(docTitle) + "</title>",
      "<style>",
      "body { font-family: -apple-system, BlinkMacSystemFont, 'Malgun Gothic', sans-serif; max-width: 820px; margin: 40px auto; padding: 0 24px; line-height: 1.75; color: #1f2328; }",
      "h1, h2 { border-bottom: 1px solid #d8dee4; padding-bottom: 0.3em; }",
      "pre { background: #f6f8fa; padding: 14px; border-radius: 6px; overflow-x: auto; }",
      "code { font-family: Consolas, monospace; background: #f6f8fa; padding: 2px 5px; border-radius: 4px; }",
      "table { width: 100%; border-collapse: collapse; margin: 16px 0; }",
      "th, td { border: 1px solid #d8dee4; padding: 8px 12px; }",
      "th { background: #f6f8fa; }",
      "blockquote { margin: 0; padding: 8px 16px; border-left: 4px solid #5b48d9; background: #f6f8fa; }",
      ".md-copy-btn { display: none; }",
      "</style>",
      "</head>",
      "<body>",
      renderedBody,
      "</body>",
      "</html>"
    ].join("\n");

    MDApp.FSManager.downloadFile(docTitle + ".html", fullHtml, "text/html;charset=utf-8");
    showToast("HTML 내보내기 완료: " + docTitle + ".html", "success");
  }

  function showToast(message, type) {
    var container = document.getElementById("toast-container");
    if (!container) return;
    var t = document.createElement("div");
    t.className = "toast " + (type || "info");
    t.textContent = message;
    container.appendChild(t);

    setTimeout(function () {
      if (t.parentNode) t.parentNode.removeChild(t);
    }, 2800);
  }

  function closeModal() {
    var backdrop = document.getElementById("modal-backdrop");
    if (backdrop) backdrop.classList.remove("open");
  }

  function showPromptModal(opts) {
    var backdrop = document.getElementById("modal-backdrop");
    var titleEl = document.getElementById("modal-title");
    var bodyEl = document.getElementById("modal-body");
    var footerEl = document.getElementById("modal-footer");
    if (!backdrop || !titleEl || !bodyEl || !footerEl) return;

    titleEl.textContent = opts.title || "입력";
    bodyEl.innerHTML =
      '<div class="modal-field">' +
      "<label>" +
      MDApp.MarkdownEngine.escapeHtml(opts.label || "") +
      "</label>" +
      '<input type="text" class="modal-input" id="modal-prompt-input" />' +
      "</div>";

    var input = bodyEl.querySelector("#modal-prompt-input");
    input.value = opts.defaultValue || "";

    footerEl.innerHTML = "";
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn";
    cancelBtn.textContent = "취소";
    cancelBtn.addEventListener("click", closeModal);

    var okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "btn btn-primary";
    okBtn.textContent = opts.confirmText || "확인";

    var submit = function () {
      var val = input.value.trim();
      closeModal();
      if (typeof opts.onConfirm === "function") opts.onConfirm(val);
    };

    okBtn.addEventListener("click", submit);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      } else if (e.key === "Escape") {
        closeModal();
      }
    });

    footerEl.appendChild(cancelBtn);
    footerEl.appendChild(okBtn);
    backdrop.classList.add("open");
    setTimeout(function () {
      input.focus();
      input.select();
    }, 30);
  }

  function showConfirmModal(opts) {
    var backdrop = document.getElementById("modal-backdrop");
    var titleEl = document.getElementById("modal-title");
    var bodyEl = document.getElementById("modal-body");
    var footerEl = document.getElementById("modal-footer");
    if (!backdrop || !titleEl || !bodyEl || !footerEl) return;

    titleEl.textContent = opts.title || "확인";
    bodyEl.innerHTML = "<p>" + MDApp.MarkdownEngine.escapeHtml(opts.message || "") + "</p>";

    footerEl.innerHTML = "";
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn";
    cancelBtn.textContent = "취소";
    cancelBtn.addEventListener("click", closeModal);

    var okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "btn " + (opts.danger ? "btn-danger" : "btn-primary");
    okBtn.textContent = opts.confirmText || "확인";
    okBtn.addEventListener("click", function () {
      closeModal();
      if (typeof opts.onConfirm === "function") opts.onConfirm();
    });

    footerEl.appendChild(cancelBtn);
    footerEl.appendChild(okBtn);
    backdrop.classList.add("open");
  }

  function showTableModal(onInsert) {
    var backdrop = document.getElementById("modal-backdrop");
    var titleEl = document.getElementById("modal-title");
    var bodyEl = document.getElementById("modal-body");
    var footerEl = document.getElementById("modal-footer");
    if (!backdrop || !titleEl || !bodyEl || !footerEl) return;

    titleEl.textContent = "마크다운 표(Table) 삽입";
    bodyEl.innerHTML =
      '<div style="display:flex; gap:12px;">' +
      '<div class="modal-field" style="flex:1;"><label>행(Row) 개수</label><input type="number" class="modal-input" id="table-rows-input" value="3" min="1" max="30" /></div>' +
      '<div class="modal-field" style="flex:1;"><label>열(Column) 개수</label><input type="number" class="modal-input" id="table-cols-input" value="3" min="1" max="12" /></div>' +
      "</div>";

    footerEl.innerHTML = "";
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn";
    cancelBtn.textContent = "취소";
    cancelBtn.addEventListener("click", closeModal);

    var okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "btn btn-primary";
    okBtn.textContent = "표 삽입";
    okBtn.addEventListener("click", function () {
      var r = bodyEl.querySelector("#table-rows-input").value;
      var c = bodyEl.querySelector("#table-cols-input").value;
      closeModal();
      if (typeof onInsert === "function") onInsert(r, c);
    });

    footerEl.appendChild(cancelBtn);
    footerEl.appendChild(okBtn);
    backdrop.classList.add("open");
  }

  function showShortcutsModal() {
    var backdrop = document.getElementById("modal-backdrop");
    var titleEl = document.getElementById("modal-title");
    var bodyEl = document.getElementById("modal-body");
    var footerEl = document.getElementById("modal-footer");
    if (!backdrop || !titleEl || !bodyEl || !footerEl) return;

    titleEl.textContent = "단축키 안내";
    bodyEl.innerHTML = [
      '<table class="shortcut-table">',
      "<thead><tr><th>기능</th><th>단축키</th></tr></thead>",
      "<tbody>",
      '<tr><td>로컬 폴더 열기</td><td><span class="kbd-badge">Ctrl + O</span></td></tr>',
      '<tr><td>새 마크다운 파일</td><td><span class="kbd-badge">Ctrl + N</span></td></tr>',
      '<tr><td>파일 저장 / 다른 이름으로 저장</td><td><span class="kbd-badge">Ctrl + S</span> / <span class="kbd-badge">Ctrl + Shift + S</span></td></tr>',
      '<tr><td>우측 미리보기 창 숨김/표시 토글</td><td><span class="kbd-badge">Ctrl + P</span></td></tr>',
      '<tr><td>좌측 폴더/파일 트리 숨김/표시</td><td><span class="kbd-badge">Ctrl + \\</span></td></tr>',
      '<tr><td>굵게 / 기울임 / 링크 삽입</td><td><span class="kbd-badge">Ctrl + B</span> / <span class="kbd-badge">Ctrl + I</span> / <span class="kbd-badge">Ctrl + K</span></td></tr>',
      '<tr><td>제목 1 ~ 4</td><td><span class="kbd-badge">Ctrl + 1 ~ 4</span></td></tr>',
      '<tr><td>표(Table) 삽입 마법사</td><td><span class="kbd-badge">Ctrl + T</span></td></tr>',
      '<tr><td>문서 내 찾기 및 바꾸기</td><td><span class="kbd-badge">Ctrl + F</span></td></tr>',
      '<tr><td>현재 탭 닫기</td><td><span class="kbd-badge">Ctrl + W</span></td></tr>',
      '<tr><td>VIM 편집 모드 켜기/끄기</td><td><span class="kbd-badge">Alt + V</span></td></tr>',
      "</tbody></table>"
    ].join("");

    footerEl.innerHTML = '<button type="button" class="btn btn-primary" id="modal-ok-close">닫기</button>';
    footerEl.querySelector("#modal-ok-close").addEventListener("click", closeModal);
    backdrop.classList.add("open");
  }

  function showAboutModal() {
    var backdrop = document.getElementById("modal-backdrop");
    var titleEl = document.getElementById("modal-title");
    var bodyEl = document.getElementById("modal-body");
    var footerEl = document.getElementById("modal-footer");
    if (!backdrop || !titleEl || !bodyEl || !footerEl) return;

    titleEl.textContent = "MarkDown Studio 정보";
    bodyEl.innerHTML =
      "<p><strong>MarkDown Studio v1.0 (Air-Gapped Edition)</strong></p>" +
      '<p style="margin-top:8px; color:var(--text-secondary);">Typora와 Obsidian 스타일의 로컬 폴더 기반 3단 마크다운 에디터입니다.<br/>외부 인터넷(CDN) 의존성 없이 순수 HTML/CSS/JS로 동작하며, 상단 메인 메뉴 확장 레지스트리(Command & Menu Registry)를 지원합니다.</p>';

    footerEl.innerHTML = '<button type="button" class="btn btn-primary" id="modal-about-close">확인</button>';
    footerEl.querySelector("#modal-about-close").addEventListener("click", closeModal);
    backdrop.classList.add("open");
  }

  /* ------------------------------------------------------------------------
     6. Initialize UI Event Bindings & Startup
     ------------------------------------------------------------------------ */
  function bindToolbarAndSidebarButtons() {
    // Sidebar buttons
    var onClick = function (id, fn) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("click", fn);
    };

    onClick("sidebar-btn-open-folder", function () { MDApp.Commands.execute("file.openFolder"); });
    onClick("sidebar-btn-new-file", function () { MDApp.Commands.execute("file.newFile"); });
    onClick("sidebar-btn-new-folder", function () { MDApp.Commands.execute("file.newFolder"); });
    onClick("sidebar-btn-refresh", function () { MDApp.Commands.execute("file.refreshTree"); });
    onClick("sidebar-btn-collapse-all", function () { MDApp.FSManager.collapseAllFolders(); });

    var searchInput = document.getElementById("tree-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        MDApp.FSManager.setSearchQuery(searchInput.value);
      });
    }

    // Fallback hidden inputs
    var folderInput = document.getElementById("fallback-folder-input");
    if (folderInput) {
      folderInput.addEventListener("change", function (e) {
        MDApp.FSManager.handleFallbackFolderFiles(e.target.files);
      });
    }
    var fileInput = document.getElementById("fallback-file-input");
    if (fileInput) {
      fileInput.addEventListener("change", async function (e) {
        var files = e.target.files;
        if (!files) return;
        for (var i = 0; i < files.length; i++) {
          var text = await files[i].text();
          MDApp.TabManager.openTab({
            path: files[i].name,
            title: files[i].name,
            content: text,
            fileHandle: null
          });
        }
      });
    }

    // Tab new button
    onClick("tab-new-btn", function () { MDApp.TabManager.createNewUntitledTab(); });

    // Toolbar buttons with data-command attribute
    var cmdButtons = document.querySelectorAll("[data-command]");
    cmdButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var cmdId = btn.getAttribute("data-command");
        if (cmdId) MDApp.Commands.execute(cmdId);
      });
    });

    // Preview header close button
    onClick("preview-close-btn", function () { togglePreview(); });
    onClick("modal-close-x", closeModal);

    // Status bar clickable items
    onClick("status-scroll-sync", function () { toggleScrollSync(); });
    onClick("status-preview-toggle", function () { togglePreview(); });

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") MDApp.TabManager.saveSessionView();
    });
    window.addEventListener("pagehide", MDApp.TabManager.saveSessionView);

    // Warn before closing browser if dirty tabs exist
    window.addEventListener("beforeunload", function (e) {
      var tabs = MDApp.TabManager.getAllTabs();
      var hasUnsaved = tabs.some(function (t) { return t.dirty; });
      if (hasUnsaved) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  }

  function init() {
    registerDefaultCommandsAndMenus();
    MDApp.MenuBar.initGlobalEvents();
    MDApp.Editor.init();
    initPreviewScrollSync();
    initResizers();
    initGlobalShortcuts();
    bindToolbarAndSidebarButtons();

    if (!MDApp.TabManager.restoreSession()) {
      MDApp.TabManager.openTab({
        path: null,
        title: "환영 가이드.md",
        content: WELCOME_GUIDE_MD,
        dirty: false
      });
    }

    MDApp.FSManager.renderTree();
    applyLayoutState();

    MDApp._initialized = true;
    MDApp.initPlugins();
  }

  document.addEventListener("DOMContentLoaded", init);

  MDApp.App = {
    toggleSidebar: toggleSidebar,
    togglePreview: togglePreview,
    setViewMode: setViewMode,
    isPreviewMode: isPreviewMode,
    previewFile: previewFile,
    clearFilePreview: clearFilePreview,
    getPreviewFilePath: getPreviewFilePath,
    toggleScrollSync: toggleScrollSync,
    toggleTheme: toggleTheme,
    handleEditorScroll: handleEditorScroll,
    updateStatusBar: updateStatusBar,
    showToast: showToast,
    showPromptModal: showPromptModal,
    showConfirmModal: showConfirmModal,
    showTableModal: showTableModal
  };
})(window.MDApp);
