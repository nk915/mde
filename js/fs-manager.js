/* ==========================================================================
   MarkDown Studio - Local Folder & File System Manager (fs-manager.js)
   Uses File System Access API (showDirectoryPicker) with input fallback
   ========================================================================== */

window.MDApp = window.MDApp || {};

(function (MDApp) {
  "use strict";

  var rootDirHandle = null;
  var rootTree = null;
  var expandedPaths = {};
  var searchQuery = "";
  var showOnlyMarkdown = false;

  var IGNORED_DIRS = {
    ".git": true,
    "node_modules": true,
    ".idea": true,
    ".vscode": true,
    "__pycache__": true,
    "dist": true
  };

  var SUPPORTED_EXT = /\.(md|markdown|mdx|txt|json|yml|yaml|csv|html|css|js)$/i;

  function isSupportedFile(name) {
    if (showOnlyMarkdown) {
      return /\.(md|markdown|mdx)$/i.test(name);
    }
    return SUPPORTED_EXT.test(name);
  }

  function ensureMdExtension(name) {
    var trimmed = String(name || "").trim();
    if (!trimmed) return "";
    if (!/\.[a-z0-9]+$/i.test(trimmed)) {
      return trimmed + ".md";
    }
    return trimmed;
  }

  /* ------------------------------------------------------------------------
     1. Scan Local Folder via FileSystemDirectoryHandle
     ------------------------------------------------------------------------ */
  async function scanDirectoryHandle(dirHandle, parentPath) {
    var children = [];
    for await (var entry of dirHandle.values()) {
      if (entry.name.startsWith(".") && IGNORED_DIRS[entry.name]) continue;
      if (entry.kind === "directory" && IGNORED_DIRS[entry.name]) continue;

      var entryPath = parentPath ? parentPath + "/" + entry.name : entry.name;

      if (entry.kind === "directory") {
        var subChildren = await scanDirectoryHandle(entry, entryPath);
        children.push({
          kind: "directory",
          name: entry.name,
          path: entryPath,
          handle: entry,
          parentHandle: dirHandle,
          children: subChildren
        });
      } else if (entry.kind === "file" && isSupportedFile(entry.name)) {
        children.push({
          kind: "file",
          name: entry.name,
          path: entryPath,
          handle: entry,
          parentHandle: dirHandle
        });
      }
    }

    children.sort(function (a, b) {
      if (a.kind !== b.kind) {
        return a.kind === "directory" ? -1 : 1;
      }
      return a.name.localeCompare(b.name, "ko");
    });

    return children;
  }

  /* ------------------------------------------------------------------------
     2. Open Folder (Native File System Access API + Fallback)
     ------------------------------------------------------------------------ */
  async function openFolder() {
    if (typeof window.showDirectoryPicker === "function") {
      try {
        var handle = await window.showDirectoryPicker({ mode: "readwrite" });
        rootDirHandle = handle;
        expandedPaths[""] = true;
        await refreshTree(true);
        MDApp.App.showToast("폴더 열기 완료: " + handle.name, "success");
      } catch (err) {
        if (err && err.name === "AbortError") return;
        console.error("[FSManager] showDirectoryPicker failed:", err);
        triggerFallbackFolderInput();
      }
    } else {
      triggerFallbackFolderInput();
    }
  }

  function triggerFallbackFolderInput() {
    var input = document.getElementById("fallback-folder-input");
    if (input) {
      input.value = "";
      input.click();
    }
  }

  function handleFallbackFolderFiles(fileList) {
    if (!fileList || fileList.length === 0) return;
    rootDirHandle = null;

    var firstRel = fileList[0].webkitRelativePath || "";
    var rootName = firstRel.split("/")[0] || "선택된 폴더";

    var rootNode = {
      kind: "directory",
      name: rootName,
      path: "",
      handle: null,
      children: []
    };

    var dirMap = { "": rootNode };

    function ensureDir(dirPath) {
      if (dirMap[dirPath]) return dirMap[dirPath];
      var parts = dirPath.split("/");
      var name = parts[parts.length - 1];
      var parentPath = parts.slice(0, -1).join("/");
      var parentNode = ensureDir(parentPath);

      var newDir = {
        kind: "directory",
        name: name,
        path: dirPath,
        handle: null,
        children: []
      };
      parentNode.children.push(newDir);
      dirMap[dirPath] = newDir;
      expandedPaths[dirPath] = true;
      return newDir;
    }

    Array.from(fileList).forEach(function (file) {
      var rel = file.webkitRelativePath || file.name;
      var parts = rel.split("/").slice(1);
      if (parts.length === 0) parts = [file.name];
      if (parts.some(function (p) { return IGNORED_DIRS[p]; })) return;

      var fileName = parts[parts.length - 1];
      if (!isSupportedFile(fileName)) return;

      var dirPath = parts.slice(0, -1).join("/");
      var parentDir = ensureDir(dirPath);
      var filePath = dirPath ? dirPath + "/" + fileName : fileName;

      parentDir.children.push({
        kind: "file",
        name: fileName,
        path: filePath,
        fileObj: file,
        handle: null
      });
    });

    function sortTreeRecursive(node) {
      if (!node.children) return;
      node.children.sort(function (a, b) {
        if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
        return a.name.localeCompare(b.name, "ko");
      });
      node.children.forEach(sortTreeRecursive);
    }

    sortTreeRecursive(rootNode);
    rootTree = rootNode;
    MDApp.App.clearFilePreview();
    updateHeaderTitle(rootName);
    renderTree();
    MDApp.App.showToast("폴더 로드 완료: " + rootName, "success");
  }

  async function refreshTree(folderChanged) {
    if (!rootDirHandle) {
      renderTree();
      return;
    }
    var children = await scanDirectoryHandle(rootDirHandle, "");
    rootTree = {
      kind: "directory",
      name: rootDirHandle.name,
      path: "",
      handle: rootDirHandle,
      children: children
    };
    if (folderChanged) MDApp.App.clearFilePreview();
    updateHeaderTitle(rootDirHandle.name);
    renderTree();
  }

  function updateHeaderTitle(folderName) {
    var titleEl = document.getElementById("sidebar-folder-name");
    if (titleEl) {
      titleEl.textContent = folderName || "열린 폴더 없음";
      titleEl.title = folderName || "폴더를 열어주세요";
    }
  }

  /* ------------------------------------------------------------------------
     3. Read & Write Files
     ------------------------------------------------------------------------ */
  async function readFileNode(node) {
    var file = node.handle ? await node.handle.getFile() : node.fileObj;
    return file.text();
  }

  async function findOpenFileTab(node) {
    var tabs = MDApp.TabManager.getAllTabs();
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      if (node.fileObj && tab.sourceFile === node.fileObj) return tab;
      if (!node.handle || !tab.fileHandle) continue;
      if (node.handle === tab.fileHandle) return tab;
      if (node.name === tab.fileHandle.name && typeof node.handle.isSameEntry === "function" &&
          await node.handle.isSameEntry(tab.fileHandle)) {
        return tab;
      }
    }
    return null;
  }

  function activateFileNode(node, content, tab) {
    if (tab && MDApp.TabManager.getAllTabs().includes(tab)) {
      MDApp.TabManager.activateTab(tab.id);
      return;
    }
    MDApp.TabManager.openTab({
      path: node.path,
      title: node.name,
      content: content,
      fileHandle: node.handle,
      parentHandle: node.parentHandle,
      sourceFile: node.fileObj,
      skipPathMatch: true
    });
  }

  async function openFileNode(node) {
    var folder = rootTree;
    try {
      var tab = await findOpenFileTab(node);
      var text = tab ? tab.content : await readFileNode(node);
      if (folder === rootTree && !MDApp.App.isPreviewMode()) activateFileNode(node, text, tab);
    } catch (err) {
      console.error("[FSManager] Failed to read file:", err);
      MDApp.App.showToast("파일을 읽는 중 오류가 발생했습니다: " + err.message, "error");
    }
  }

  async function openSingleLocalFile() {
    if (typeof window.showOpenFilePicker === "function") {
      try {
        var handles = await window.showOpenFilePicker({
          multiple: true,
          types: [
            {
              description: "Markdown & Text Files",
              accept: {
                "text/markdown": [".md", ".markdown", ".mdx"],
                "text/plain": [".txt", ".json", ".yml", ".yaml"]
              }
            }
          ]
        });
        for (var i = 0; i < handles.length; i++) {
          var h = handles[i];
          var node = { name: h.name, path: h.name, handle: h };
          await openFileNode(node);
        }
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    } else {
      var input = document.getElementById("fallback-file-input");
      if (input) {
        input.value = "";
        input.click();
      }
    }
  }

  async function saveTabToDisk(tab, forceSaveAs) {
    if (!tab) return false;

    try {
      // 1. Direct write if fileHandle exists and not Save As
      if (tab.fileHandle && !forceSaveAs) {
        var writable = await tab.fileHandle.createWritable();
        await writable.write(tab.content);
        await writable.close();
        MDApp.TabManager.markTabSaved(tab.id, tab.title, tab.path, tab.fileHandle);
        MDApp.App.showToast("저장 완료: " + tab.title, "success");
        return true;
      }

      // 2. If a root folder is open and it's an untitled tab, offer creating in root folder
      if (rootDirHandle && !forceSaveAs && !tab.needsSaveAs) {
        return new Promise(function (resolve) {
          MDApp.App.showPromptModal({
            title: "현재 폴더에 파일 저장",
            label: "저장할 파일명 (.md)",
            defaultValue: ensureMdExtension(tab.title || "새 문서.md"),
            confirmText: "저장",
            onConfirm: async function (inputName) {
              var finalName = ensureMdExtension(inputName);
              if (!finalName) {
                resolve(false);
                return;
              }
              try {
                var newHandle = await rootDirHandle.getFileHandle(finalName, { create: true });
                var w = await newHandle.createWritable();
                await w.write(tab.content);
                await w.close();
                MDApp.TabManager.markTabSaved(tab.id, finalName, finalName, newHandle);
                await refreshTree();
                MDApp.App.showToast("저장 완료: " + finalName, "success");
                resolve(true);
              } catch (e) {
                MDApp.App.showToast("파일 저장 실패: " + e.message, "error");
                resolve(false);
              }
            }
          });
        });
      }

      // 3. Native Save File Picker
      if (typeof window.showSaveFilePicker === "function") {
        var saveHandle = await window.showSaveFilePicker({
          suggestedName: ensureMdExtension(tab.title || "document.md"),
          types: [
            {
              description: "Markdown File",
              accept: { "text/markdown": [".md"] }
            }
          ]
        });
        var writableStream = await saveHandle.createWritable();
        await writableStream.write(tab.content);
        await writableStream.close();
        MDApp.TabManager.markTabSaved(tab.id, saveHandle.name, saveHandle.name, saveHandle);
        await refreshTree();
        MDApp.App.showToast("저장 완료: " + saveHandle.name, "success");
        return true;
      }

      // 4. Download Fallback
      downloadFile(ensureMdExtension(tab.title || "document.md"), tab.content, "text/markdown;charset=utf-8");
      MDApp.TabManager.markTabSaved(tab.id, ensureMdExtension(tab.title), tab.path, null);
      MDApp.App.showToast("브라우저 다운로드로 저장되었습니다.", "success");
      return true;
    } catch (err) {
      if (err && err.name === "AbortError") return false;
      console.error("[FSManager] Save error:", err);
      MDApp.App.showToast("저장 중 오류 발생: " + err.message, "error");
      return false;
    }
  }

  function downloadFile(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /* ------------------------------------------------------------------------
     4. Create / Rename / Delete Files & Folders in Sidebar
     ------------------------------------------------------------------------ */
  function promptNewFile(targetDirNode) {
    var dirHandle = (targetDirNode && targetDirNode.handle) || rootDirHandle;
    var dirPath = targetDirNode && targetDirNode.path ? targetDirNode.path : "";

    if (!dirHandle) {
      // No local folder open yet -> create a new untitled tab in editor
      MDApp.TabManager.createNewUntitledTab();
      return;
    }

    MDApp.App.showPromptModal({
      title: "새 마크다운 파일 만들기",
      label: (dirPath ? "[" + dirPath + "] 하위 " : "") + "파일 이름을 입력하세요",
      defaultValue: "새 문서.md",
      confirmText: "생성",
      onConfirm: async function (rawName) {
        var fileName = ensureMdExtension(rawName);
        if (!fileName) return;
        try {
          var fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
          var initialMd = "# " + fileName.replace(/\.md$/i, "") + "\n\n";
          var writable = await fileHandle.createWritable();
          await writable.write(initialMd);
          await writable.close();

          if (dirPath) expandedPaths[dirPath] = true;
          await refreshTree();

          var fullPath = dirPath ? dirPath + "/" + fileName : fileName;
          MDApp.TabManager.openTab({
            path: fullPath,
            title: fileName,
            content: initialMd,
            fileHandle: fileHandle,
            parentHandle: dirHandle
          });
          renderTree();
          MDApp.App.showToast("파일 생성 완료: " + fileName, "success");
        } catch (err) {
          MDApp.App.showToast("파일 생성 실패: " + err.message, "error");
        }
      }
    });
  }

  function promptNewFolder(targetDirNode) {
    var dirHandle = (targetDirNode && targetDirNode.handle) || rootDirHandle;
    var dirPath = targetDirNode && targetDirNode.path ? targetDirNode.path : "";

    if (!dirHandle) {
      MDApp.App.showToast("먼저 좌측 상단 [폴더 열기]로 로컬 폴더를 열어주세요.", "warning");
      return;
    }

    MDApp.App.showPromptModal({
      title: "새 폴더 만들기",
      label: (dirPath ? "[" + dirPath + "] 하위 " : "") + "새 폴더 이름을 입력하세요",
      defaultValue: "새 폴더",
      confirmText: "폴더 생성",
      onConfirm: async function (folderName) {
        var clean = String(folderName || "").trim();
        if (!clean) return;
        try {
          await dirHandle.getDirectoryHandle(clean, { create: true });
          if (dirPath) expandedPaths[dirPath] = true;
          var newFolderPath = dirPath ? dirPath + "/" + clean : clean;
          expandedPaths[newFolderPath] = true;
          await refreshTree();
          MDApp.App.showToast("폴더 생성 완료: " + clean, "success");
        } catch (err) {
          MDApp.App.showToast("폴더 생성 실패: " + err.message, "error");
        }
      }
    });
  }

  function promptRenameNode(node) {
    if (!node || !node.handle || !node.parentHandle) {
      MDApp.App.showToast("실제 로컬 폴더 연동 모드에서만 이름 변경이 가능합니다.", "warning");
      return;
    }
    if (node.kind === "directory") {
      MDApp.App.showToast("폴더 이름 변경은 파일 시스템 제약으로 파일 단위로만 지원됩니다.", "warning");
      return;
    }

    MDApp.App.showPromptModal({
      title: "파일 이름 변경",
      label: "새 파일 이름을 입력하세요",
      defaultValue: node.name,
      confirmText: "변경",
      onConfirm: async function (rawNewName) {
        var newName = ensureMdExtension(rawNewName);
        if (!newName || newName === node.name) return;
        try {
          var tab = await findOpenFileTab(node);
          var oldFile = await node.handle.getFile();
          var content = await oldFile.text();

          var newHandle = await node.parentHandle.getFileHandle(newName, { create: true });
          var writable = await newHandle.createWritable();
          await writable.write(content);
          await writable.close();

          await node.parentHandle.removeEntry(node.name);

          var parentDir = node.path.indexOf("/") !== -1 ? node.path.slice(0, node.path.lastIndexOf("/")) : "";
          var newPath = parentDir ? parentDir + "/" + newName : newName;

          if (tab) MDApp.TabManager.updateTabPathOnRename(node.path, newPath, newName, newHandle, tab.id);
          await refreshTree();
          MDApp.App.showToast("이름 변경 완료: " + newName, "success");
        } catch (err) {
          MDApp.App.showToast("이름 변경 실패: " + err.message, "error");
        }
      }
    });
  }

  function promptDeleteNode(node) {
    if (!node || !node.parentHandle) {
      MDApp.App.showToast("실제 로컬 폴더 연동 모드에서만 삭제가 가능합니다.", "warning");
      return;
    }

    var typeLabel = node.kind === "directory" ? "폴더(하위 항목 포함)" : "파일";
    MDApp.App.showConfirmModal({
      title: typeLabel + " 삭제 확인",
      message: "정말로 '" + node.name + "' " + typeLabel + "을(를) 디스크에서 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.",
      confirmText: "삭제",
      danger: true,
      onConfirm: async function () {
        try {
          var tabsToClose;
          if (node.kind === "file") {
            tabsToClose = [await findOpenFileTab(node)];
          } else {
            tabsToClose = await Promise.all(MDApp.TabManager.getAllTabs().map(async function (tab) {
              return tab.fileHandle && await node.handle.resolve(tab.fileHandle) ? tab : null;
            }));
          }
          await node.parentHandle.removeEntry(node.name, { recursive: true });
          tabsToClose.forEach(function (tab) {
            if (tab) MDApp.TabManager.closeTab(tab.id, true);
          });
          await refreshTree();
          MDApp.App.showToast("삭제 완료: " + node.name, "success");
        } catch (err) {
          MDApp.App.showToast("삭제 실패: " + err.message, "error");
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     5. Render Sidebar File/Folder Tree
     ------------------------------------------------------------------------ */
  function matchesFilter(node, q) {
    if (!q) return true;
    var lower = q.toLowerCase();
    if (node.name.toLowerCase().indexOf(lower) !== -1) return true;
    if (node.kind === "directory" && Array.isArray(node.children)) {
      return node.children.some(function (child) {
        return matchesFilter(child, lower);
      });
    }
    return false;
  }

  function renderTree() {
    var container = document.getElementById("file-tree");
    if (!container) return;

    var scrollTop = container.scrollTop;
    container.innerHTML = "";

    if (!rootTree) {
      var empty = document.createElement("div");
      empty.className = "sidebar-empty-state";
      empty.innerHTML =
        '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
        '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>' +
        "</svg>" +
        "<div><strong>열린 로컬 폴더가 없습니다</strong><p>PC의 폴더를 열어 마크다운 문서를 탐색하고 직접 편집/저장하세요.</p></div>" +
        '<button type="button" class="btn-open-folder" id="empty-open-folder-btn">로컬 폴더 열기</button>';

      container.appendChild(empty);
      var btn = empty.querySelector("#empty-open-folder-btn");
      if (btn) {
        btn.addEventListener("click", function () {
          openFolder();
        });
      }
      return;
    }

    var previewMode = MDApp.App.isPreviewMode();
    var activeTab = MDApp.TabManager.getActiveTab();
    var activePath = previewMode ? MDApp.App.getPreviewFilePath() : activeTab && activeTab.path;

    function buildNodeDom(node) {
      if (!matchesFilter(node, searchQuery)) return null;

      var wrap = document.createElement("div");
      wrap.className = "tree-node";

      var row = document.createElement("div");
      var isActive = node.kind === "file" && activePath && node.path === activePath;
      row.className = "tree-row" + (isActive ? " active" : "");
      if (isActive) row.setAttribute("aria-current", "true");

      var isExpanded = searchQuery ? true : Boolean(expandedPaths[node.path]);

      var left = document.createElement("div");
      left.className = "tree-row-left";

      // Chevron
      var chevron = document.createElement("span");
      chevron.className = "tree-chevron" + (isExpanded ? " expanded" : "");
      chevron.textContent = node.kind === "directory" ? "▶" : "";
      left.appendChild(chevron);

      // Icon
      var icon = document.createElement("span");
      icon.className = "tree-icon";
      if (node.kind === "directory") {
        icon.innerHTML =
          '<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
      } else {
        icon.innerHTML =
          '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
      }
      left.appendChild(icon);

      // Label
      var label = document.createElement("span");
      label.className = "tree-label";
      label.textContent = node.name;
      label.title = node.path;
      left.appendChild(label);

      row.appendChild(left);

      // Action buttons on hover
      if (node.handle && !previewMode) {
        var actions = document.createElement("div");
        actions.className = "tree-row-actions";

        if (node.kind === "directory") {
          var addFileBtn = document.createElement("button");
          addFileBtn.type = "button";
          addFileBtn.className = "tree-action-btn";
          addFileBtn.title = "이 폴더에 새 파일 만들기";
          addFileBtn.textContent = "+";
          addFileBtn.addEventListener("click", function (e) {
            e.stopPropagation();
            promptNewFile(node);
          });
          actions.appendChild(addFileBtn);
        } else {
          var renameBtn = document.createElement("button");
          renameBtn.type = "button";
          renameBtn.className = "tree-action-btn";
          renameBtn.title = "이름 변경";
          renameBtn.textContent = "✎";
          renameBtn.addEventListener("click", function (e) {
            e.stopPropagation();
            promptRenameNode(node);
          });
          actions.appendChild(renameBtn);
        }

        var delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "tree-action-btn danger";
        delBtn.title = "삭제";
        delBtn.textContent = "×";
        delBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          promptDeleteNode(node);
        });
        actions.appendChild(delBtn);

        row.appendChild(actions);
      }

      row.addEventListener("click", function () {
        if (node.kind === "directory") {
          expandedPaths[node.path] = !expandedPaths[node.path];
          renderTree();
        } else if (previewMode) {
          MDApp.App.previewFile(node);
        } else {
          openFileNode(node);
        }
      });

      wrap.appendChild(row);

      if (node.kind === "directory" && Array.isArray(node.children)) {
        var childrenContainer = document.createElement("div");
        childrenContainer.className = "tree-children" + (isExpanded ? "" : " collapsed");
        node.children.forEach(function (child) {
          var childDom = buildNodeDom(child);
          if (childDom) childrenContainer.appendChild(childDom);
        });
        wrap.appendChild(childrenContainer);
      }

      return wrap;
    }

    if (rootTree.children && rootTree.children.length > 0) {
      rootTree.children.forEach(function (item) {
        var dom = buildNodeDom(item);
        if (dom) container.appendChild(dom);
      });
    } else {
      var emptyFolder = document.createElement("div");
      emptyFolder.className = "sidebar-empty-state";
      emptyFolder.innerHTML = "<p>폴더 내에 마크다운 파일이 없습니다.<br/>상단 [+] 버튼으로 새 파일을 만들어보세요.</p>";
      container.appendChild(emptyFolder);
    }
    container.scrollTop = scrollTop;
  }

  function setSearchQuery(q) {
    searchQuery = String(q || "").trim();
    renderTree();
  }

  function collapseAllFolders() {
    expandedPaths = {};
    renderTree();
  }

  function expandAllFolders() {
    function walk(node) {
      if (!node) return;
      if (node.kind === "directory") {
        expandedPaths[node.path] = true;
        if (node.children) node.children.forEach(walk);
      }
    }
    walk(rootTree);
    renderTree();
  }

  MDApp.FSManager = {
    openFolder: openFolder,
    openSingleLocalFile: openSingleLocalFile,
    handleFallbackFolderFiles: handleFallbackFolderFiles,
    refreshTree: refreshTree,
    renderTree: renderTree,
    readFileNode: readFileNode,
    findOpenFileTab: findOpenFileTab,
    activateFileNode: activateFileNode,
    saveTabToDisk: saveTabToDisk,
    downloadFile: downloadFile,
    promptNewFile: promptNewFile,
    promptNewFolder: promptNewFolder,
    setSearchQuery: setSearchQuery,
    collapseAllFolders: collapseAllFolders,
    expandAllFolders: expandAllFolders,
    hasOpenFolder: function () {
      return Boolean(rootTree);
    }
  };
})(window.MDApp);
