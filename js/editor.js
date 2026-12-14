/* ==========================================================================
   MarkDown Studio - Markdown Editor Controller (editor.js)
   Handles editing, formatting actions, smart lists, undo/redo, & find/replace
   ========================================================================== */

window.MDApp = window.MDApp || {};

(function (MDApp) {
  "use strict";

  var textarea = null;
  var lineNumbersEl = null;
  var previewEl = null;
  var lastSearchIdx = -1;

  function init() {
    textarea = document.getElementById("markdown-input");
    lineNumbersEl = document.getElementById("line-numbers");
    previewEl = document.getElementById("markdown-preview");

    if (!textarea) return;

    textarea.addEventListener("input", function () {
      pushUndoSnapshot();
      onEditorChange();
    });

    textarea.addEventListener("keydown", handleEditorKeydown);
    textarea.addEventListener("click", function () {
      MDApp.App.updateStatusBar();
    });
    textarea.addEventListener("keyup", function () {
      MDApp.App.updateStatusBar();
    });

    textarea.addEventListener("scroll", function () {
      if (lineNumbersEl) {
        lineNumbersEl.scrollTop = textarea.scrollTop;
      }
      MDApp.App.handleEditorScroll();
    });

    // Interactive Preview Delegation (Task Checkbox Toggle & Copy Code Button)
    if (previewEl) {
      previewEl.addEventListener("click", function (e) {
        var copyBtn = e.target.closest(".md-copy-btn");
        if (copyBtn) {
          var rawCode = decodeURIComponent(copyBtn.getAttribute("data-code") || "");
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(rawCode).then(function () {
              copyBtn.textContent = "복사됨 ✓";
              setTimeout(function () {
                copyBtn.textContent = "복사";
              }, 1400);
            });
          }
          return;
        }

        var checkbox = e.target.closest(".task-checkbox");
        if (checkbox && !MDApp.App.isPreviewMode()) {
          var lineNum = parseInt(checkbox.getAttribute("data-line"), 10);
          if (!isNaN(lineNum)) {
            toggleTaskCheckboxAtLine(lineNum, checkbox.checked);
          }
        }
      });
    }

    initFindReplaceEvents();
  }

  function loadTabContent(tab) {
    if (!textarea || !tab) return;
    textarea.value = tab.content || "";
    if (!tab.undoStack || tab.undoStack.length === 0) {
      tab.undoStack = [
        {
          value: textarea.value,
          start: tab.selectionStart || 0,
          end: tab.selectionEnd || 0
        }
      ];
      tab.redoStack = [];
    }
    updateLineNumbers();
    renderPreview();
    textarea.selectionStart = tab.selectionStart || 0;
    textarea.selectionEnd = tab.selectionEnd || 0;
    textarea.scrollTop = tab.scrollTop || 0;
    if (lineNumbersEl) {
      lineNumbersEl.scrollTop = textarea.scrollTop;
    }
    MDApp.App.updateStatusBar();
  }

  function pushUndoSnapshot() {
    var tab = MDApp.TabManager.getActiveTab();
    if (!tab || !textarea) return;
    tab.undoStack = tab.undoStack || [];
    var top = tab.undoStack[tab.undoStack.length - 1];
    if (top && top.value === textarea.value) return;

    tab.undoStack.push({
      value: textarea.value,
      start: textarea.selectionStart,
      end: textarea.selectionEnd
    });
    if (tab.undoStack.length > 120) {
      tab.undoStack.shift();
    }
    tab.redoStack = [];
  }

  function undo() {
    var tab = MDApp.TabManager.getActiveTab();
    if (!tab || !tab.undoStack || tab.undoStack.length <= 1) return;
    var current = tab.undoStack.pop();
    tab.redoStack = tab.redoStack || [];
    tab.redoStack.push(current);

    var prev = tab.undoStack[tab.undoStack.length - 1];
    textarea.value = prev.value;
    textarea.setSelectionRange(prev.start, prev.end);
    onEditorChange();
  }

  function redo() {
    var tab = MDApp.TabManager.getActiveTab();
    if (!tab || !tab.redoStack || tab.redoStack.length === 0) return;
    var next = tab.redoStack.pop();
    tab.undoStack.push(next);

    textarea.value = next.value;
    textarea.setSelectionRange(next.start, next.end);
    onEditorChange();
  }

  function onEditorChange() {
    if (!textarea) return;
    MDApp.TabManager.updateActiveTabContent(textarea.value);
    updateLineNumbers();
    renderPreview();
  }

  function updateLineNumbers() {
    if (!lineNumbersEl || !textarea) return;
    var lineCount = textarea.value.split("\n").length;
    var nums = [];
    for (var i = 1; i <= lineCount; i++) {
      nums.push(i);
    }
    lineNumbersEl.innerHTML = nums.join("<br/>");
  }

  function renderPreview() {
    if (!textarea || MDApp.App.isPreviewMode()) return;
    renderDocumentPreview(textarea.value, false);
  }

  function renderDocumentPreview(content, readOnly) {
    if (!previewEl) return;
    previewEl.innerHTML = MDApp.MarkdownEngine.render(content);
    if (readOnly) {
      previewEl.querySelectorAll(".task-checkbox").forEach(function (checkbox) {
        checkbox.disabled = true;
      });
    }
  }

  function toggleTaskCheckboxAtLine(lineNumber, isChecked) {
    if (!textarea) return;
    var lines = textarea.value.split("\n");
    var idx = lineNumber - 1;
    if (idx < 0 || idx >= lines.length) return;

    lines[idx] = lines[idx].replace(/^(\s*(?:[-*+]|\d+\.)\s+\[)[ xX](\])/, "$1" + (isChecked ? "x" : " ") + "$2");
    textarea.value = lines.join("\n");
    pushUndoSnapshot();
    onEditorChange();
  }

  /* ------------------------------------------------------------------------
     Smart Keydown Handling (Tab indent, Smart List Continuation)
     ------------------------------------------------------------------------ */
  function handleEditorKeydown(e) {
    if (!textarea) return;

    // Tab / Shift+Tab Indentation
    if (e.key === "Tab") {
      e.preventDefault();
      var start = textarea.selectionStart;
      var end = textarea.selectionEnd;
      var val = textarea.value;

      if (start !== end && val.slice(start, end).indexOf("\n") !== -1) {
        // Multi-line indent/outdent
        var lineStart = val.lastIndexOf("\n", start - 1) + 1;
        var block = val.slice(lineStart, end);
        var blockLines = block.split("\n");
        var modified = blockLines
          .map(function (l) {
            if (e.shiftKey) {
              return l.replace(/^(\t|  )/, "");
            }
            return "  " + l;
          })
          .join("\n");

        textarea.setRangeText(modified, lineStart, end, "select");
      } else {
        if (e.shiftKey) {
          var curLineStart = val.lastIndexOf("\n", start - 1) + 1;
          var curLine = val.slice(curLineStart, end);
          if (/^(\t|  )/.test(curLine)) {
            var replaced = curLine.replace(/^(\t|  )/, "");
            textarea.setRangeText(replaced, curLineStart, end, "end");
          }
        } else {
          textarea.setRangeText("  ", start, end, "end");
        }
      }
      pushUndoSnapshot();
      onEditorChange();
      return;
    }

    // Smart List Continuation on Enter
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      var pos = textarea.selectionStart;
      if (pos === textarea.selectionEnd) {
        var textBefore = textarea.value.slice(0, pos);
        var lineStartIdx = textBefore.lastIndexOf("\n") + 1;
        var currentLine = textBefore.slice(lineStartIdx);

        // Task list or bullet list or numbered list
        var taskMatch = currentLine.match(/^(\s*)([-*+])\s+\[([ xX])\]\s+(.*)$/);
        var bulletMatch = !taskMatch && currentLine.match(/^(\s*)([-*+])\s+(.*)$/);
        var numMatch = !taskMatch && !bulletMatch && currentLine.match(/^(\s*)(\d+)\.\s+(.*)$/);

        if (taskMatch) {
          e.preventDefault();
          if (!taskMatch[4].trim()) {
            // Empty list item -> remove marker
            textarea.setRangeText("\n", lineStartIdx, pos, "end");
          } else {
            var nextTask = "\n" + taskMatch[1] + taskMatch[2] + " [ ] ";
            textarea.setRangeText(nextTask, pos, pos, "end");
          }
          pushUndoSnapshot();
          onEditorChange();
          return;
        }

        if (bulletMatch) {
          e.preventDefault();
          if (!bulletMatch[3].trim()) {
            textarea.setRangeText("\n", lineStartIdx, pos, "end");
          } else {
            var nextBullet = "\n" + bulletMatch[1] + bulletMatch[2] + " ";
            textarea.setRangeText(nextBullet, pos, pos, "end");
          }
          pushUndoSnapshot();
          onEditorChange();
          return;
        }

        if (numMatch) {
          e.preventDefault();
          if (!numMatch[3].trim()) {
            textarea.setRangeText("\n", lineStartIdx, pos, "end");
          } else {
            var nextNum = parseInt(numMatch[2], 10) + 1;
            var nextOrdered = "\n" + numMatch[1] + nextNum + ". ";
            textarea.setRangeText(nextOrdered, pos, pos, "end");
          }
          pushUndoSnapshot();
          onEditorChange();
          return;
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
     Markdown Formatting Helpers
     ------------------------------------------------------------------------ */
  function wrapSelection(prefix, suffix, placeholder) {
    if (!textarea) return;
    textarea.focus();
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var selected = textarea.value.slice(start, end);
    var content = selected || placeholder || "텍스트";
    var replacement = prefix + content + suffix;

    textarea.setRangeText(replacement, start, end, "select");
    if (!selected) {
      textarea.setSelectionRange(start + prefix.length, start + prefix.length + content.length);
    }
    pushUndoSnapshot();
    onEditorChange();
  }

  function setHeadingLevel(level) {
    if (!textarea) return;
    textarea.focus();
    var start = textarea.selectionStart;
    var val = textarea.value;
    var lineStart = val.lastIndexOf("\n", start - 1) + 1;
    var lineEnd = val.indexOf("\n", start);
    if (lineEnd === -1) lineEnd = val.length;

    var line = val.slice(lineStart, lineEnd);
    var stripped = line.replace(/^#{1,6}\s+/, "");
    var hashes = new Array(level + 1).join("#") + " ";
    var newLine = line.startsWith(hashes) ? stripped : hashes + (stripped || "제목 " + level);

    textarea.setRangeText(newLine, lineStart, lineEnd, "end");
    pushUndoSnapshot();
    onEditorChange();
  }

  function prefixSelectedLines(prefix) {
    if (!textarea) return;
    textarea.focus();
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var val = textarea.value;

    var lineStart = val.lastIndexOf("\n", start - 1) + 1;
    var lineEnd = val.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = val.length;

    var block = val.slice(lineStart, lineEnd);
    var lines = block.split("\n");
    var updated = lines
      .map(function (l, idx) {
        if (prefix === "1. ") {
          return idx + 1 + ". " + l.replace(/^\d+\.\s+/, "");
        }
        if (l.startsWith(prefix)) {
          return l.slice(prefix.length);
        }
        return prefix + l;
      })
      .join("\n");

    textarea.setRangeText(updated, lineStart, lineEnd, "end");
    pushUndoSnapshot();
    onEditorChange();
  }

  function insertSnippet(snippet) {
    if (!textarea) return;
    textarea.focus();
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    textarea.setRangeText(snippet, start, end, "end");
    pushUndoSnapshot();
    onEditorChange();
  }

  function insertCodeBlock(lang) {
    if (!textarea) return;
    textarea.focus();
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var selected = textarea.value.slice(start, end) || "// 코드를 입력하세요";
    var language = lang || "javascript";
    var block = "\n```" + language + "\n" + selected + "\n```\n";
    textarea.setRangeText(block, start, end, "end");
    pushUndoSnapshot();
    onEditorChange();
  }

  function insertTableModal() {
    MDApp.App.showTableModal(function (rows, cols) {
      var r = Math.max(1, Math.min(30, parseInt(rows, 10) || 3));
      var c = Math.max(1, Math.min(12, parseInt(cols, 10) || 3));

      var headers = [];
      var dividers = [];
      for (var j = 1; j <= c; j++) {
        headers.push("열 " + j);
        dividers.push("---");
      }

      var tableLines = [
        "| " + headers.join(" | ") + " |",
        "| " + dividers.join(" | ") + " |"
      ];

      for (var i = 1; i <= r; i++) {
        var cells = [];
        for (var k = 1; k <= c; k++) {
          cells.push("내용");
        }
        tableLines.push("| " + cells.join(" | ") + " |");
      }

      insertSnippet("\n" + tableLines.join("\n") + "\n");
    });
  }

  function insertLinkModal() {
    var selected = textarea ? textarea.value.slice(textarea.selectionStart, textarea.selectionEnd) : "";
    MDApp.App.showPromptModal({
      title: "링크 삽입",
      label: "이동할 URL 주소를 입력하세요",
      defaultValue: "https://",
      confirmText: "삽입",
      onConfirm: function (url) {
        if (!url) return;
        var label = selected || "링크 텍스트";
        insertSnippet("[" + label + "](" + url.trim() + ")");
      }
    });
  }

  function insertImageModal() {
    MDApp.App.showPromptModal({
      title: "이미지 삽입",
      label: "이미지 경로 또는 URL을 입력하세요",
      defaultValue: "https://",
      confirmText: "삽입",
      onConfirm: function (src) {
        if (!src) return;
        insertSnippet("![이미지 설명](" + src.trim() + ")");
      }
    });
  }

  function insertCallout(type) {
    var calloutType = (type || "NOTE").toUpperCase();
    var snippet = "\n> [!" + calloutType + "] 참고 제목\n> 여기에 강조할 내용을 작성하세요.\n";
    insertSnippet(snippet);
  }

  function insertDateTime() {
    var now = new Date();
    var pad = function (n) {
      return n < 10 ? "0" + n : String(n);
    };
    var formatted =
      now.getFullYear() +
      "-" +
      pad(now.getMonth() + 1) +
      "-" +
      pad(now.getDate()) +
      " " +
      pad(now.getHours()) +
      ":" +
      pad(now.getMinutes());
    insertSnippet(formatted);
  }

  /* ------------------------------------------------------------------------
     Find & Replace Bar
     ------------------------------------------------------------------------ */
  function toggleFindBar(open) {
    var bar = document.getElementById("find-replace-bar");
    if (!bar) return;
    var shouldOpen = typeof open === "boolean" ? open : !bar.classList.contains("open");
    bar.classList.toggle("open", shouldOpen);
    if (shouldOpen) {
      var findInput = document.getElementById("find-input");
      if (findInput) {
        if (textarea && textarea.selectionStart !== textarea.selectionEnd) {
          findInput.value = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
        }
        findInput.focus();
        findInput.select();
      }
    } else if (textarea) {
      textarea.focus();
    }
  }

  function initFindReplaceEvents() {
    var findInput = document.getElementById("find-input");
    var replaceInput = document.getElementById("replace-input");
    var nextBtn = document.getElementById("find-next-btn");
    var prevBtn = document.getElementById("find-prev-btn");
    var replaceBtn = document.getElementById("replace-one-btn");
    var replaceAllBtn = document.getElementById("replace-all-btn");
    var closeBtn = document.getElementById("find-close-btn");

    if (findInput) {
      findInput.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          findNext(!e.shiftKey);
        } else if (e.key === "Escape") {
          toggleFindBar(false);
        }
      });
    }

    if (nextBtn) nextBtn.addEventListener("click", function () { findNext(true); });
    if (prevBtn) prevBtn.addEventListener("click", function () { findNext(false); });

    if (replaceBtn) {
      replaceBtn.addEventListener("click", function () {
        if (!textarea || !findInput || !findInput.value) return;
        var q = findInput.value;
        var rep = replaceInput ? replaceInput.value : "";
        var sel = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
        if (sel.toLowerCase() === q.toLowerCase()) {
          textarea.setRangeText(rep, textarea.selectionStart, textarea.selectionEnd, "end");
          pushUndoSnapshot();
          onEditorChange();
        }
        findNext(true);
      });
    }

    if (replaceAllBtn) {
      replaceAllBtn.addEventListener("click", function () {
        if (!textarea || !findInput || !findInput.value) return;
        var q = findInput.value;
        var rep = replaceInput ? replaceInput.value : "";
        var escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        var regex = new RegExp(escaped, "gi");
        var matches = textarea.value.match(regex);
        var count = matches ? matches.length : 0;
        if (count > 0) {
          textarea.value = textarea.value.replace(regex, rep);
          pushUndoSnapshot();
          onEditorChange();
          MDApp.App.showToast(count + "개 항목을 모두 바꿨습니다.", "success");
        } else {
          MDApp.App.showToast("일치하는 항목이 없습니다.", "warning");
        }
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener("click", function () {
        toggleFindBar(false);
      });
    }
  }

  function findNext(forward) {
    var findInput = document.getElementById("find-input");
    if (!textarea || !findInput || !findInput.value) return;
    var query = findInput.value.toLowerCase();
    var text = textarea.value.toLowerCase();

    var idx = -1;
    if (forward) {
      var startPos = textarea.selectionEnd;
      idx = text.indexOf(query, startPos);
      if (idx === -1) idx = text.indexOf(query, 0);
    } else {
      var beforePos = Math.max(0, textarea.selectionStart - 1);
      idx = text.lastIndexOf(query, beforePos);
      if (idx === -1) idx = text.lastIndexOf(query, text.length);
    }

    if (idx !== -1) {
      lastSearchIdx = idx;
      textarea.focus();
      textarea.setSelectionRange(idx, idx + query.length);
    } else {
      MDApp.App.showToast("일치하는 검색어가 없습니다.", "warning");
    }
  }

  function getStats() {
    if (!textarea) return { line: 1, col: 1, chars: 0, words: 0, lines: 1 };
    var val = textarea.value;
    var selStart = textarea.selectionStart || 0;
    var upToCursor = val.slice(0, selStart);
    var linesBefore = upToCursor.split("\n");
    var line = linesBefore.length;
    var col = linesBefore[linesBefore.length - 1].length + 1;

    var trimmed = val.trim();
    var words = trimmed ? trimmed.split(/\s+/).length : 0;
    var totalLines = val.split("\n").length;

    return {
      line: line,
      col: col,
      chars: val.length,
      words: words,
      lines: totalLines
    };
  }

  MDApp.Editor = {
    init: init,
    loadTabContent: loadTabContent,
    renderPreview: renderPreview,
    renderDocumentPreview: renderDocumentPreview,
    updateLineNumbers: updateLineNumbers,
    undo: undo,
    redo: redo,
    wrapSelection: wrapSelection,
    setHeadingLevel: setHeadingLevel,
    prefixSelectedLines: prefixSelectedLines,
    insertSnippet: insertSnippet,
    insertCodeBlock: insertCodeBlock,
    insertTableModal: insertTableModal,
    insertLinkModal: insertLinkModal,
    insertImageModal: insertImageModal,
    insertCallout: insertCallout,
    insertDateTime: insertDateTime,
    toggleFindBar: toggleFindBar,
    getStats: getStats
  };
})(window.MDApp);
