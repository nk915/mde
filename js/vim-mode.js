/* ==========================================================================
   MarkDown Studio - Built-in VIM Mode Engine & Plugin (vim-mode.js)
   Supports NORMAL, INSERT, VISUAL, VISUAL LINE, COMMAND (:), and SEARCH (/)
   ========================================================================== */

window.MDApp = window.MDApp || {};

(function (MDApp) {
  "use strict";

  function safeGetStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {}
  }

  var enabled = safeGetStorage("md_studio_vim_enabled") === "true";
  var mode = "NORMAL"; // 'NORMAL' | 'INSERT' | 'VISUAL' | 'VISUAL_LINE' | 'COMMAND'
  var keyBuffer = "";
  var countBuffer = "";
  var replacePending = false;
  var yankRegister = { text: "", linewise: false };
  var visualAnchor = 0;
  var visualLineAnchor = { start: 0, end: 0 };
  var lastSearchTerm = "";
  var commandPrefix = ":"; // ':' or '/'

  var textarea = null;
  var vimBarEl = null;
  var vimModeBadgeEl = null;
  var vimCmdInputEl = null;
  var vimKeySeqEl = null;
  var statusVimEl = null;
  var toolbarVimBtn = null;

  /* ------------------------------------------------------------------------
     1. Line & Cursor Position Helpers on Textarea
     ------------------------------------------------------------------------ */
  function getLinesInfo(text, pos) {
    var lines = text.split("\n");
    var charCount = 0;
    var currentLineIdx = 0;
    var col = 0;

    for (var i = 0; i < lines.length; i++) {
      var lineLen = lines[i].length;
      if (pos <= charCount + lineLen) {
        currentLineIdx = i;
        col = pos - charCount;
        break;
      }
      charCount += lineLen + 1; // +1 for '\n'
    }

    return {
      lines: lines,
      lineIdx: currentLineIdx,
      col: col,
      lineStartOffset: getLineStartOffset(lines, currentLineIdx),
      lineEndOffset: getLineStartOffset(lines, currentLineIdx) + lines[currentLineIdx].length
    };
  }

  function getLineStartOffset(lines, lineIdx) {
    var offset = 0;
    for (var i = 0; i < lineIdx && i < lines.length; i++) {
      offset += lines[i].length + 1;
    }
    return offset;
  }

  function getOffsetFromLineCol(lines, lineIdx, col) {
    var clampedLine = Math.max(0, Math.min(lines.length - 1, lineIdx));
    var start = getLineStartOffset(lines, clampedLine);
    var lineLen = lines[clampedLine].length;
    var maxCol = mode === "INSERT" ? lineLen : Math.max(0, lineLen - 1);
    var clampedCol = Math.max(0, Math.min(maxCol, col));
    return start + clampedCol;
  }

  function setCursorPos(pos) {
    if (!textarea) return;
    var clamped = Math.max(0, Math.min(textarea.value.length, pos));
    if (mode === "VISUAL") {
      var start = Math.min(visualAnchor, clamped);
      var end = Math.max(visualAnchor, clamped + 1);
      textarea.setSelectionRange(start, Math.min(textarea.value.length, end));
    } else if (mode === "VISUAL_LINE") {
      var info = getLinesInfo(textarea.value, clamped);
      var startOffset = Math.min(visualLineAnchor.start, info.lineStartOffset);
      var endOffset = Math.max(visualLineAnchor.end, info.lineEndOffset);
      textarea.setSelectionRange(startOffset, endOffset);
    } else if (mode === "NORMAL") {
      // Highlight 1 character in NORMAL mode for authentic block-cursor feel
      var val = textarea.value;
      if (clamped < val.length && val[clamped] !== "\n") {
        textarea.setSelectionRange(clamped, clamped + 1);
      } else {
        textarea.setSelectionRange(clamped, clamped);
      }
    } else {
      textarea.setSelectionRange(clamped, clamped);
    }
    MDApp.App.updateStatusBar();
  }

  function getCursorPos() {
    if (!textarea) return 0;
    if (mode === "VISUAL" && textarea.selectionStart < visualAnchor) {
      return textarea.selectionStart;
    }
    if (mode === "VISUAL" && textarea.selectionEnd > visualAnchor) {
      return Math.max(0, textarea.selectionEnd - 1);
    }
    return textarea.selectionStart || 0;
  }

  function notifyEditorChanged() {
    if (!textarea) return;
    var evt = new Event("input", { bubbles: true });
    textarea.dispatchEvent(evt);
  }

  /* ------------------------------------------------------------------------
     2. Motion Calculators (h, j, k, l, w, b, e, 0, ^, $, gg, G, {, })
     ------------------------------------------------------------------------ */
  function computeMotionTarget(motionKey, count) {
    var text = textarea.value;
    var pos = getCursorPos();
    var info = getLinesInfo(text, pos);
    var lines = info.lines;
    var n = Math.max(1, count || 1);

    switch (motionKey) {
      case "h":
      case "ArrowLeft":
        return info.lineStartOffset + Math.max(0, info.col - n);

      case "l":
      case "ArrowRight": {
        var maxCol = mode === "INSERT" ? lines[info.lineIdx].length : Math.max(0, lines[info.lineIdx].length - 1);
        return info.lineStartOffset + Math.min(maxCol, info.col + n);
      }

      case "j":
      case "ArrowDown":
        return getOffsetFromLineCol(lines, info.lineIdx + n, info.col);

      case "k":
      case "ArrowUp":
        return getOffsetFromLineCol(lines, info.lineIdx - n, info.col);

      case "0":
        return info.lineStartOffset;

      case "^": {
        var lineStr = lines[info.lineIdx];
        var m = lineStr.match(/\S/);
        return info.lineStartOffset + (m ? m.index : 0);
      }

      case "$": {
        var len = lines[info.lineIdx].length;
        return info.lineStartOffset + (mode === "NORMAL" ? Math.max(0, len - 1) : len);
      }

      case "w": {
        var cur = pos;
        for (var i = 0; i < n; i++) {
          var rest = text.slice(cur);
          var match = rest.match(/^(?:\w+|\S)\s*|\s+/);
          if (match) {
            cur += match[0].length;
          } else {
            cur = text.length;
          }
        }
        return Math.min(text.length, cur);
      }

      case "b": {
        var bCur = pos;
        for (var b = 0; b < n; b++) {
          var before = text.slice(0, bCur);
          var bMatch = before.match(/(?:\w+|\S)\s*$/);
          if (bMatch) {
            bCur -= bMatch[0].length;
          } else {
            bCur = 0;
          }
        }
        return Math.max(0, bCur);
      }

      case "e": {
        var eCur = pos;
        for (var eIdx = 0; eIdx < n; eIdx++) {
          var after = text.slice(eCur + 1);
          var eMatch = after.match(/^\s*(?:\w+|\S+)/);
          if (eMatch) {
            eCur += eMatch[0].length;
          } else {
            eCur = Math.max(0, text.length - 1);
          }
        }
        return Math.min(Math.max(0, text.length - 1), eCur);
      }

      case "gg": {
        var targetLine = count ? Math.max(0, Math.min(lines.length - 1, count - 1)) : 0;
        return getLineStartOffset(lines, targetLine);
      }

      case "G": {
        var gLine = count ? Math.max(0, Math.min(lines.length - 1, count - 1)) : lines.length - 1;
        return getLineStartOffset(lines, gLine);
      }

      case "{": {
        var pLine = info.lineIdx - 1;
        while (pLine > 0 && lines[pLine].trim() !== "") pLine--;
        return getLineStartOffset(lines, Math.max(0, pLine));
      }

      case "}": {
        var nLine = info.lineIdx + 1;
        while (nLine < lines.length - 1 && lines[nLine].trim() !== "") nLine++;
        return getLineStartOffset(lines, Math.min(lines.length - 1, nLine));
      }

      default:
        return pos;
    }
  }

  /* ------------------------------------------------------------------------
     3. Linewise & Range Operations (dd, yy, cc, p, P, >>, <<, J)
     ------------------------------------------------------------------------ */
  function deleteLines(startLineIdx, lineCount, enterInsert) {
    var text = textarea.value;
    var lines = text.split("\n");
    var clampedStart = Math.max(0, Math.min(lines.length - 1, startLineIdx));
    var count = Math.max(1, Math.min(lines.length - clampedStart, lineCount));

    var removed = lines.slice(clampedStart, clampedStart + count).join("\n");
    yankRegister = { text: removed, linewise: true };

    if (enterInsert) {
      var indentMatch = lines[clampedStart].match(/^(\s*)/);
      var indent = indentMatch ? indentMatch[1] : "";
      lines.splice(clampedStart, count, indent);
      textarea.value = lines.join("\n");
      notifyEditorChanged();
      var newPos = getLineStartOffset(lines, clampedStart) + indent.length;
      setMode("INSERT");
      setCursorPos(newPos);
      return;
    }

    lines.splice(clampedStart, count);
    if (lines.length === 0) lines = [""];
    textarea.value = lines.join("\n");
    notifyEditorChanged();

    var nextLine = Math.min(clampedStart, lines.length - 1);
    setCursorPos(getLineStartOffset(lines, nextLine));
  }

  function yankLines(startLineIdx, lineCount) {
    var lines = textarea.value.split("\n");
    var clampedStart = Math.max(0, Math.min(lines.length - 1, startLineIdx));
    var count = Math.max(1, Math.min(lines.length - clampedStart, lineCount));
    var yanked = lines.slice(clampedStart, clampedStart + count).join("\n");
    yankRegister = { text: yanked, linewise: true };
    MDApp.App.showToast(count + "줄 복사됨 (Yank)", "info");
  }

  function pasteRegister(after) {
    if (!yankRegister.text && yankRegister.text !== "") return;
    var text = textarea.value;
    var pos = getCursorPos();
    var info = getLinesInfo(text, pos);

    if (yankRegister.linewise) {
      var lines = info.lines;
      var insertIdx = after ? info.lineIdx + 1 : info.lineIdx;
      var yankLinesArr = yankRegister.text.split("\n");
      Array.prototype.splice.apply(lines, [insertIdx, 0].concat(yankLinesArr));
      textarea.value = lines.join("\n");
      notifyEditorChanged();
      setCursorPos(getLineStartOffset(lines, insertIdx));
    } else {
      var insertOffset = after ? Math.min(info.lineEndOffset, pos + 1) : pos;
      textarea.setRangeText(yankRegister.text, insertOffset, insertOffset, "end");
      notifyEditorChanged();
      setCursorPos(insertOffset + Math.max(0, yankRegister.text.length - 1));
    }
  }

  function indentLines(startLineIdx, lineCount, outdent) {
    var lines = textarea.value.split("\n");
    var clampedStart = Math.max(0, Math.min(lines.length - 1, startLineIdx));
    var count = Math.max(1, Math.min(lines.length - clampedStart, lineCount));

    for (var i = clampedStart; i < clampedStart + count; i++) {
      if (outdent) {
        lines[i] = lines[i].replace(/^(\t|  )/, "");
      } else {
        lines[i] = "  " + lines[i];
      }
    }

    textarea.value = lines.join("\n");
    notifyEditorChanged();
    setCursorPos(getLineStartOffset(lines, clampedStart));
  }

  function joinLines(count) {
    var info = getLinesInfo(textarea.value, getCursorPos());
    var lines = info.lines;
    if (info.lineIdx >= lines.length - 1) return;
    var n = Math.max(1, count || 1);
    for (var i = 0; i < n && info.lineIdx < lines.length - 1; i++) {
      lines[info.lineIdx] = lines[info.lineIdx].trimEnd() + " " + lines[info.lineIdx + 1].trimStart();
      lines.splice(info.lineIdx + 1, 1);
    }
    textarea.value = lines.join("\n");
    notifyEditorChanged();
    setCursorPos(getLineStartOffset(lines, info.lineIdx));
  }

  function applyOperatorToRange(op, fromPos, toPos) {
    var start = Math.min(fromPos, toPos);
    var end = Math.max(fromPos, toPos);
    var slice = textarea.value.slice(start, end);
    yankRegister = { text: slice, linewise: false };

    if (op === "y") {
      setCursorPos(start);
      MDApp.App.showToast("선택 영역 복사됨 (Yank)", "info");
      return;
    }

    textarea.setRangeText("", start, end, "start");
    notifyEditorChanged();

    if (op === "c") {
      setMode("INSERT");
      setCursorPos(start);
    } else {
      setMode("NORMAL");
      setCursorPos(start);
    }
  }

  /* ------------------------------------------------------------------------
     4. Normal & Visual Mode Key Handler
     ------------------------------------------------------------------------ */
  function resetBuffers() {
    keyBuffer = "";
    countBuffer = "";
    replacePending = false;
    updateVimStatusUI();
  }

  function setMode(newMode) {
    mode = newMode;
    resetBuffers();
    if (!textarea) return;

    if (newMode === "NORMAL") {
      var pos = Math.max(0, textarea.selectionStart);
      var info = getLinesInfo(textarea.value, pos);
      if (info.col >= info.lines[info.lineIdx].length && info.col > 0) {
        pos--;
      }
      setCursorPos(pos);
    } else if (newMode === "VISUAL") {
      visualAnchor = getCursorPos();
      setCursorPos(visualAnchor);
    } else if (newMode === "VISUAL_LINE") {
      var lInfo = getLinesInfo(textarea.value, getCursorPos());
      visualLineAnchor = {
        start: lInfo.lineStartOffset,
        end: lInfo.lineEndOffset
      };
      setCursorPos(getCursorPos());
    } else if (newMode === "INSERT") {
      var cPos = textarea.selectionStart;
      textarea.setSelectionRange(cPos, cPos);
    }
    updateVimStatusUI();
  }

  function openCommandPrompt(prefix) {
    commandPrefix = prefix || ":";
    mode = "COMMAND";
    updateVimStatusUI();
    if (vimCmdInputEl) {
      vimCmdInputEl.value = commandPrefix;
      vimCmdInputEl.style.display = "inline-block";
      vimCmdInputEl.focus();
      vimCmdInputEl.setSelectionRange(1, 1);
    }
  }

  function executeExCommand(rawInput) {
    var trimmed = String(rawInput || "").trim();
    if (!trimmed) {
      setMode("NORMAL");
      textarea.focus();
      return;
    }

    // Search (/pattern)
    if (trimmed.startsWith("/")) {
      var pattern = trimmed.slice(1);
      if (pattern) {
        lastSearchTerm = pattern;
        jumpToSearchMatch(true);
      }
      setMode("NORMAL");
      textarea.focus();
      return;
    }

    var cmd = trimmed.replace(/^:/, "").trim();

    if (cmd === "w" || cmd === "write") {
      MDApp.Commands.execute("file.save");
    } else if (cmd === "q" || cmd === "quit") {
      MDApp.Commands.execute("file.closeTab");
    } else if (cmd === "q!") {
      var tab = MDApp.TabManager.getActiveTab();
      if (tab) MDApp.TabManager.closeTab(tab.id, true);
    } else if (cmd === "wq" || cmd === "x") {
      var active = MDApp.TabManager.getActiveTab();
      if (active) {
        MDApp.FSManager.saveTabToDisk(active, false).then(function (ok) {
          if (ok) MDApp.TabManager.closeTab(active.id, true);
        });
      }
    } else if (cmd === "wa") {
      MDApp.Commands.execute("file.saveAll");
    } else if (cmd === "qa") {
      MDApp.Commands.execute("file.closeAllTabs");
    } else if (cmd === "e" || cmd === "edit") {
      MDApp.Commands.execute("file.openFolder");
    } else if (cmd === "tabnew" || cmd === "enew") {
      MDApp.Commands.execute("file.newTab");
    } else if (cmd === "set nu" || cmd === "set number" || cmd === "set nonu" || cmd === "set nonumber") {
      MDApp.Commands.execute("view.toggleLineNumbers");
    } else if (cmd === "set wrap" || cmd === "set nowrap") {
      MDApp.Commands.execute("view.toggleWordWrap");
    } else if (cmd === "preview" || cmd === "p") {
      MDApp.Commands.execute("view.togglePreview");
    } else if (cmd === "help" || cmd === "h") {
      showVimHelpModal();
    } else if (/^\d+$/.test(cmd)) {
      var lineNum = parseInt(cmd, 10);
      var target = computeMotionTarget("G", lineNum);
      setMode("NORMAL");
      textarea.focus();
      setCursorPos(target);
      return;
    } else {
      MDApp.App.showToast("알 수 없는 Vim 명령어: :" + cmd, "warning");
    }

    setMode("NORMAL");
    textarea.focus();
  }

  function jumpToSearchMatch(forward) {
    if (!lastSearchTerm || !textarea) return;
    var q = lastSearchTerm.toLowerCase();
    var text = textarea.value.toLowerCase();
    var pos = getCursorPos();
    var idx = -1;

    if (forward) {
      idx = text.indexOf(q, pos + 1);
      if (idx === -1) idx = text.indexOf(q, 0);
    } else {
      idx = text.lastIndexOf(q, Math.max(0, pos - 1));
      if (idx === -1) idx = text.lastIndexOf(q, text.length);
    }

    if (idx !== -1) {
      setCursorPos(idx);
    } else {
      MDApp.App.showToast("패턴을 찾을 수 없음: /" + lastSearchTerm, "warning");
    }
  }

  function handleKeyDown(e) {
    if (!enabled || !textarea) return;

    // Allow global Ctrl shortcuts (Ctrl+S, Ctrl+P, Ctrl+O, etc.) except Ctrl+R, Ctrl+D, Ctrl+U, Ctrl+[
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      var k = e.key.toLowerCase();
      if (k === "[") {
        e.preventDefault();
        setMode("NORMAL");
        return;
      }
      if (mode === "NORMAL") {
        if (k === "r") {
          e.preventDefault();
          MDApp.Editor.redo();
          setCursorPos(textarea.selectionStart);
          return;
        }
        if (k === "d") {
          e.preventDefault();
          var targetD = computeMotionTarget("j", 12);
          setCursorPos(targetD);
          return;
        }
        if (k === "u") {
          e.preventDefault();
          var targetU = computeMotionTarget("k", 12);
          setCursorPos(targetU);
          return;
        }
      }
      return;
    }

    // Escape returns to NORMAL mode from any mode
    if (e.key === "Escape") {
      e.preventDefault();
      setMode("NORMAL");
      return;
    }

    // In INSERT mode, let standard typing work
    if (mode === "INSERT") {
      return;
    }

    // Ignore modifier-only keys
    if (e.key === "Shift" || e.key === "Control" || e.key === "Alt" || e.key === "Meta") {
      return;
    }

    // In NORMAL / VISUAL / VISUAL_LINE mode, intercept keys
    e.preventDefault();

    var key = e.key;
    var pos = getCursorPos();
    var info = getLinesInfo(textarea.value, pos);

    // 1. Handle 'r<char>' single character replacement
    if (replacePending) {
      replacePending = false;
      if (key.length === 1 && pos < textarea.value.length && textarea.value[pos] !== "\n") {
        textarea.setRangeText(key, pos, pos + 1, "start");
        notifyEditorChanged();
        setCursorPos(pos);
      }
      resetBuffers();
      return;
    }

    // 2. Count accumulation (1-9, or 0 if countBuffer already non-empty)
    if (/^[1-9]$/.test(key) || (key === "0" && countBuffer.length > 0)) {
      countBuffer += key;
      updateVimStatusUI();
      return;
    }

    var count = countBuffer ? parseInt(countBuffer, 10) : 0;
    var effectiveCount = count || 1;

    // 3. Visual Mode Operations
    if (mode === "VISUAL" || mode === "VISUAL_LINE") {
      if (["h", "j", "k", "l", "w", "b", "e", "0", "^", "$", "G", "{", "}", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].indexOf(key) !== -1) {
        var vTarget = computeMotionTarget(key, count);
        setCursorPos(vTarget);
        resetBuffers();
        return;
      }
      if (key === "g") {
        if (keyBuffer === "g") {
          setCursorPos(computeMotionTarget("gg", count));
          resetBuffers();
        } else {
          keyBuffer = "g";
          updateVimStatusUI();
        }
        return;
      }
      if (key === "d" || key === "x" || key === "y" || key === "c") {
        var selStart = textarea.selectionStart;
        var selEnd = textarea.selectionEnd;
        applyOperatorToRange(key === "x" ? "d" : key, selStart, selEnd);
        return;
      }
      if (key === ">" || key === "<") {
        var sInfo = getLinesInfo(textarea.value, textarea.selectionStart);
        var eInfo = getLinesInfo(textarea.value, textarea.selectionEnd);
        indentLines(sInfo.lineIdx, eInfo.lineIdx - sInfo.lineIdx + 1, key === "<");
        setMode("NORMAL");
        return;
      }
      if (key === "v" || key === "V") {
        setMode("NORMAL");
        return;
      }
      resetBuffers();
      return;
    }

    // 4. Operator-Pending combos (dd, dw, de, db, d$, d0, yy, yw, y$, cc, cw, ce, c$, gg, >>, <<)
    if (keyBuffer) {
      var seq = keyBuffer + key;
      if (seq === "gg") {
        setCursorPos(computeMotionTarget("gg", count));
        resetBuffers();
        return;
      }
      if (seq === "dd") {
        deleteLines(info.lineIdx, effectiveCount, false);
        resetBuffers();
        return;
      }
      if (seq === "yy") {
        yankLines(info.lineIdx, effectiveCount);
        resetBuffers();
        return;
      }
      if (seq === "cc") {
        deleteLines(info.lineIdx, effectiveCount, true);
        resetBuffers();
        return;
      }
      if (seq === ">>") {
        indentLines(info.lineIdx, effectiveCount, false);
        resetBuffers();
        return;
      }
      if (seq === "<<") {
        indentLines(info.lineIdx, effectiveCount, true);
        resetBuffers();
        return;
      }

      // Operator (d, c, y) + Motion (w, b, e, $, 0, ^, G)
      if ((keyBuffer === "d" || keyBuffer === "c" || keyBuffer === "y") && ["w", "b", "e", "$", "0", "^", "G"].indexOf(key) !== -1) {
        var mTarget = computeMotionTarget(key, effectiveCount);
        if (key === "e" || key === "$") mTarget = Math.min(textarea.value.length, mTarget + 1);
        applyOperatorToRange(keyBuffer, pos, mTarget);
        resetBuffers();
        return;
      }

      resetBuffers();
      return;
    }

    // 5. Start of multi-key sequence (g, d, c, y, >, <)
    if (["g", "d", "c", "y", ">", "<"].indexOf(key) !== -1) {
      keyBuffer = key;
      updateVimStatusUI();
      return;
    }

    // 6. Single-key Motions in NORMAL mode
    if (["h", "j", "k", "l", "w", "b", "e", "0", "^", "$", "G", "{", "}", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].indexOf(key) !== -1) {
      var nextPos = computeMotionTarget(key, count);
      setCursorPos(nextPos);
      resetBuffers();
      return;
    }

    // 7. Entering INSERT mode (i, a, I, A, o, O, s, S, C)
    if (key === "i") {
      setMode("INSERT");
      setCursorPos(pos);
      return;
    }
    if (key === "a") {
      var aPos = Math.min(info.lineEndOffset, pos + 1);
      setMode("INSERT");
      setCursorPos(aPos);
      return;
    }
    if (key === "I") {
      var iTarget = computeMotionTarget("^", 1);
      setMode("INSERT");
      setCursorPos(iTarget);
      return;
    }
    if (key === "A") {
      setMode("INSERT");
      setCursorPos(info.lineEndOffset);
      return;
    }
    if (key === "o") {
      var indentO = (info.lines[info.lineIdx].match(/^(\s*)/) || ["", ""])[1];
      var insertAt = info.lineEndOffset;
      textarea.setRangeText("\n" + indentO, insertAt, insertAt, "end");
      notifyEditorChanged();
      setMode("INSERT");
      setCursorPos(insertAt + 1 + indentO.length);
      return;
    }
    if (key === "O") {
      var indentUpper = (info.lines[info.lineIdx].match(/^(\s*)/) || ["", ""])[1];
      var startAt = info.lineStartOffset;
      textarea.setRangeText(indentUpper + "\n", startAt, startAt, "start");
      notifyEditorChanged();
      setMode("INSERT");
      setCursorPos(startAt + indentUpper.length);
      return;
    }
    if (key === "s") {
      var delEnd = Math.min(info.lineEndOffset, pos + effectiveCount);
      applyOperatorToRange("c", pos, delEnd);
      return;
    }
    if (key === "S") {
      deleteLines(info.lineIdx, effectiveCount, true);
      return;
    }
    if (key === "C") {
      applyOperatorToRange("c", pos, info.lineEndOffset);
      return;
    }
    if (key === "D") {
      applyOperatorToRange("d", pos, info.lineEndOffset);
      return;
    }
    if (key === "Y") {
      yankLines(info.lineIdx, effectiveCount);
      resetBuffers();
      return;
    }

    // 8. Single-key Edit Actions (x, X, r, p, P, u, J, ~)
    if (key === "x") {
      var xEnd = Math.min(info.lineEndOffset, pos + effectiveCount);
      if (xEnd > pos) {
        applyOperatorToRange("d", pos, xEnd);
      }
      resetBuffers();
      return;
    }
    if (key === "X") {
      var xStart = Math.max(info.lineStartOffset, pos - effectiveCount);
      if (pos > xStart) {
        applyOperatorToRange("d", xStart, pos);
      }
      resetBuffers();
      return;
    }
    if (key === "r") {
      replacePending = true;
      updateVimStatusUI();
      return;
    }
    if (key === "p") {
      pasteRegister(true);
      resetBuffers();
      return;
    }
    if (key === "P") {
      pasteRegister(false);
      resetBuffers();
      return;
    }
    if (key === "u") {
      MDApp.Editor.undo();
      setCursorPos(textarea.selectionStart);
      resetBuffers();
      return;
    }
    if (key === "J") {
      joinLines(effectiveCount);
      resetBuffers();
      return;
    }
    if (key === "~") {
      if (pos < textarea.value.length && textarea.value[pos] !== "\n") {
        var ch = textarea.value[pos];
        var toggled = ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
        textarea.setRangeText(toggled, pos, pos + 1, "end");
        notifyEditorChanged();
        setCursorPos(Math.min(info.lineEndOffset - 1, pos + 1));
      }
      resetBuffers();
      return;
    }

    // 9. Visual Modes (v, V)
    if (key === "v") {
      setMode("VISUAL");
      return;
    }
    if (key === "V") {
      setMode("VISUAL_LINE");
      return;
    }

    // 10. Command (:) & Search (/ , n, N)
    if (key === ":") {
      openCommandPrompt(":");
      return;
    }
    if (key === "/") {
      openCommandPrompt("/");
      return;
    }
    if (key === "n") {
      jumpToSearchMatch(true);
      resetBuffers();
      return;
    }
    if (key === "N") {
      jumpToSearchMatch(false);
      resetBuffers();
      return;
    }

    resetBuffers();
  }

  /* ------------------------------------------------------------------------
     5. UI Synchronization & Help Modal
     ------------------------------------------------------------------------ */
  function updateVimStatusUI() {
    if (toolbarVimBtn) {
      toolbarVimBtn.classList.toggle("active", enabled);
    }
    if (vimBarEl) {
      vimBarEl.classList.toggle("open", enabled);
    }
    if (statusVimEl) {
      if (!enabled) {
        statusVimEl.textContent = "VIM: OFF";
        statusVimEl.className = "status-item clickable";
      } else {
        statusVimEl.textContent = "-- " + mode.replace("_", " ") + " --";
        statusVimEl.className = "status-item clickable vim-status-" + mode.toLowerCase();
      }
    }

    if (!enabled) return;

    if (vimModeBadgeEl) {
      vimModeBadgeEl.textContent = "-- " + mode.replace("_", " ") + " --";
      vimModeBadgeEl.className = "vim-mode-badge mode-" + mode.toLowerCase();
    }

    if (vimKeySeqEl) {
      var seqText = (countBuffer || "") + (keyBuffer || "") + (replacePending ? "r_" : "");
      vimKeySeqEl.textContent = seqText;
    }

    if (vimCmdInputEl && mode !== "COMMAND") {
      vimCmdInputEl.style.display = "none";
      vimCmdInputEl.value = "";
    }
  }

  function toggleVimMode() {
    if (MDApp.App.isPreviewMode()) return;
    enabled = !enabled;
    safeSetStorage("md_studio_vim_enabled", String(enabled));
    if (enabled) {
      setMode("NORMAL");
      if (textarea) textarea.focus();
      MDApp.App.showToast("VIM 모드가 활성화되었습니다. (i: 입력, Esc: 일반, :w 저장)", "success");
    } else {
      mode = "INSERT";
      if (textarea) {
        var p = textarea.selectionStart;
        textarea.setSelectionRange(p, p);
      }
      updateVimStatusUI();
      MDApp.App.showToast("VIM 모드가 해제되었습니다.", "info");
    }
  }

  function showVimHelpModal() {
    var backdrop = document.getElementById("modal-backdrop");
    var titleEl = document.getElementById("modal-title");
    var bodyEl = document.getElementById("modal-body");
    var footerEl = document.getElementById("modal-footer");
    if (!backdrop || !titleEl || !bodyEl || !footerEl) return;

    titleEl.textContent = "VIM 모드 명령어 가이드";
    bodyEl.innerHTML = [
      '<table class="shortcut-table">',
      "<thead><tr><th>분류</th><th>명령어</th><th>동작 설명</th></tr></thead>",
      "<tbody>",
      '<tr><td><strong>모드 전환</strong></td><td><span class="kbd-badge">i</span> <span class="kbd-badge">a</span> <span class="kbd-badge">o</span> <span class="kbd-badge">O</span> / <span class="kbd-badge">Esc</span></td><td>입력(INSERT) 모드 진입 / 일반(NORMAL) 모드 복귀</td></tr>',
      '<tr><td><strong>비주얼 선택</strong></td><td><span class="kbd-badge">v</span> / <span class="kbd-badge">V</span></td><td>문자 단위 선택 / 줄 단위(VISUAL LINE) 선택</td></tr>',
      '<tr><td><strong>기본 이동</strong></td><td><span class="kbd-badge">h</span> <span class="kbd-badge">j</span> <span class="kbd-badge">k</span> <span class="kbd-badge">l</span></td><td>좌 / 하 / 상 / 우 이동 (숫자 조합 예: <code>5j</code>)</td></tr>',
      '<tr><td><strong>단어/줄 이동</strong></td><td><span class="kbd-badge">w</span> <span class="kbd-badge">b</span> <span class="kbd-badge">e</span> / <span class="kbd-badge">0</span> <span class="kbd-badge">^</span> <span class="kbd-badge">$</span></td><td>단어 단위 이동 / 줄 처음·첫글자·끝 이동</td></tr>',
      '<tr><td><strong>문서 이동</strong></td><td><span class="kbd-badge">gg</span> / <span class="kbd-badge">G</span> / <span class="kbd-badge">:줄번호</span></td><td>문서 맨 위 / 맨 끝 / 특정 줄 번호로 즉시 이동</td></tr>',
      '<tr><td><strong>삭제(잘라내기)</strong></td><td><span class="kbd-badge">dd</span> <span class="kbd-badge">dw</span> <span class="kbd-badge">d$</span> <span class="kbd-badge">x</span></td><td>현재 줄 삭제 / 단어 삭제 / 줄 끝까지 삭제 / 한 글자 삭제</td></tr>',
      '<tr><td><strong>변경(Change)</strong></td><td><span class="kbd-badge">cc</span> <span class="kbd-badge">cw</span> <span class="kbd-badge">C</span> <span class="kbd-badge">r</span></td><td>줄/단어 지우고 입력 모드 진입 / 한 글자 교체</td></tr>',
      '<tr><td><strong>복사 & 붙여넣기</strong></td><td><span class="kbd-badge">yy</span> <span class="kbd-badge">yw</span> / <span class="kbd-badge">p</span> <span class="kbd-badge">P</span></td><td>현재 줄·단어 복사(Yank) / 커서 뒤·앞 붙여넣기</td></tr>',
      '<tr><td><strong>실행취소/들여쓰기</strong></td><td><span class="kbd-badge">u</span> <span class="kbd-badge">Ctrl+r</span> / <span class="kbd-badge">&gt;&gt;</span> <span class="kbd-badge">&lt;&lt;</span></td><td>Undo / Redo / 들여쓰기 / 내어쓰기</td></tr>',
      '<tr><td><strong>검색 & Ex 명령</strong></td><td><span class="kbd-badge">/검색어</span> <span class="kbd-badge">n</span> <span class="kbd-badge">N</span> / <span class="kbd-badge">:w</span> <span class="kbd-badge">:q</span> <span class="kbd-badge">:wq</span></td><td>문서 내 검색 / 파일 저장 / 탭 닫기</td></tr>',
      "</tbody></table>"
    ].join("");

    footerEl.innerHTML = '<button type="button" class="btn btn-primary" id="vim-help-close">확인</button>';
    footerEl.querySelector("#vim-help-close").addEventListener("click", function () {
      backdrop.classList.remove("open");
    });
    backdrop.classList.add("open");
  }

  /* ------------------------------------------------------------------------
     6. Register as a Plugin into MDApp (Commands, Top Menu, Events)
     ------------------------------------------------------------------------ */
  MDApp.registerPlugin({
    id: "vim-mode-plugin",
    name: "VIM Mode Engine",
    init: function (app) {
      textarea = document.getElementById("markdown-input");
      vimBarEl = document.getElementById("vim-bar");
      vimModeBadgeEl = document.getElementById("vim-mode-badge");
      vimCmdInputEl = document.getElementById("vim-cmd-input");
      vimKeySeqEl = document.getElementById("vim-key-seq");
      statusVimEl = document.getElementById("status-vim-mode");
      toolbarVimBtn = document.getElementById("btn-toggle-vim");

      // Register Commands
      app.Commands.register("view.toggleVim", {
        label: "VIM 편집 모드 사용",
        shortcut: "Alt+V",
        isEnabled: function () { return !app.App.isPreviewMode(); },
        isChecked: function () { return enabled; },
        execute: function () { toggleVimMode(); }
      });

      app.Commands.register("help.vimGuide", {
        label: "VIM 모드 명령어 가이드",
        execute: function () { showVimHelpModal(); }
      });

      // Add to Top Main Menu Bar ('보기(V)' and '도움말(H)')
      app.MenuBar.addMenuItem("view", { type: "divider" });
      app.MenuBar.addMenuItem("view", { command: "view.toggleVim" });
      app.MenuBar.addMenuItem("help", { command: "help.vimGuide" });

      if (textarea) {
        // Use capture phase so Vim keybindings intercept before regular textarea input
        textarea.addEventListener("keydown", handleKeyDown, true);
        textarea.addEventListener("mousedown", function () {
          if (enabled && mode === "NORMAL") {
            setTimeout(function () {
              setCursorPos(textarea.selectionStart);
            }, 10);
          }
        });
      }

      if (vimCmdInputEl) {
        vimCmdInputEl.addEventListener("keydown", function (e) {
          if (e.key === "Enter") {
            e.preventDefault();
            executeExCommand(vimCmdInputEl.value);
          } else if (e.key === "Escape") {
            e.preventDefault();
            setMode("NORMAL");
            if (textarea) textarea.focus();
          }
        });
      }

      if (statusVimEl) {
        statusVimEl.addEventListener("click", function () {
          toggleVimMode();
        });
      }

      if (toolbarVimBtn) {
        toolbarVimBtn.addEventListener("click", function () {
          toggleVimMode();
        });
      }

      window.addEventListener("keydown", function (e) {
        if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "v") {
          e.preventDefault();
          toggleVimMode();
        }
      });

      if (enabled) {
        setMode("NORMAL");
      } else {
        updateVimStatusUI();
      }
    }
  });

  MDApp.VimMode = {
    isEnabled: function () { return enabled; },
    getMode: function () { return mode; },
    toggle: toggleVimMode,
    showHelp: showVimHelpModal
  };
})(window.MDApp);
