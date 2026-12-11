/* ==========================================================================
   MarkDown Studio - Offline GFM Markdown Parser & Syntax Highlighter
   100% Self-Contained for Air-Gapped / Offline Environments
   ========================================================================== */

window.MDApp = window.MDApp || {};

(function (MDApp) {
  "use strict";

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function slugify(text) {
    return String(text || "")
      .trim()
      .toLowerCase()
      .replace(/[^\w\u3131-\uD79D\s-]/g, "")
      .replace(/\s+/g, "-");
  }

  /* Lightweight Multi-Language Syntax Highlighter */
  function highlightCode(rawCode, lang) {
    var code = escapeHtml(rawCode);
    var language = (lang || "").toLowerCase().trim();
    if (!language || language === "text" || language === "plaintext") {
      return code;
    }

    var tokens = [];
    function stash(html) {
      var id = "\u0000TOK" + tokens.length + "\u0000";
      tokens.push(html);
      return id;
    }

    // 1. Comments
    if (language === "python" || language === "py" || language === "bash" || language === "sh" || language === "yaml" || language === "yml" || language === "powershell" || language === "ps1") {
      code = code.replace(/(#[^\n]*)/g, function (m) {
        return stash('<span class="hl-comment">' + m + "</span>");
      });
    } else if (language === "html" || language === "xml" || language === "md" || language === "markdown") {
      code = code.replace(/(&lt;!--[\s\S]*?--&gt;)/g, function (m) {
        return stash('<span class="hl-comment">' + m + "</span>");
      });
    } else if (language === "sql") {
      code = code.replace(/(--[^\n]*)/g, function (m) {
        return stash('<span class="hl-comment">' + m + "</span>");
      });
    } else {
      code = code.replace(/(\/\*[\s\S]*?\*\/|\/\/[^\n]*)/g, function (m) {
        return stash('<span class="hl-comment">' + m + "</span>");
      });
    }

    // 2. Strings
    code = code.replace(/(&quot;(?:\\.|[^&])*?&quot;|'(?:\\.|[^'\n])*?'|`(?:\\.|[^`])*?`)/g, function (m) {
      return stash('<span class="hl-string">' + m + "</span>");
    });

    // 3. HTML Tags if HTML/XML
    if (language === "html" || language === "xml") {
      code = code.replace(/(&lt;\/?[a-zA-Z0-9:-]+)(.*?)(\/?&gt;)/g, function (_, open, attrs, close) {
        var highlightedAttrs = attrs.replace(/([a-zA-Z-:]+)=/g, '<span class="hl-attr">$1</span>=');
        return '<span class="hl-tag">' + open + "</span>" + highlightedAttrs + '<span class="hl-tag">' + close + "</span>";
      });
    } else {
      // 4. Keywords
      var kwPattern = /\b(function|return|const|let|var|if|else|elif|for|while|do|switch|case|break|continue|class|extends|new|import|from|export|default|async|await|try|catch|finally|throw|typeof|instanceof|in|of|def|lambda|yield|with|as|pass|True|False|None|true|false|null|undefined|public|private|protected|static|void|int|float|double|boolean|string|char|struct|interface|enum|package|namespace|using|select|insert|update|delete|where|join|left|right|inner|group|by|order|limit|create|table|drop|alter|values|into|set|and|or|not|is)\b/gi;
      code = code.replace(kwPattern, '<span class="hl-keyword">$1</span>');

      // 5. Numbers
      code = code.replace(/\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b/g, '<span class="hl-number">$1</span>');

      // 6. Function calls
      code = code.replace(/\b([a-zA-Z_]\w*)\s*(?=\()/g, '<span class="hl-func">$1</span>');
    }

    // Restore stashed tokens
    code = code.replace(/\u0000TOK(\d+)\u0000/g, function (_, idx) {
      return tokens[Number(idx)] || "";
    });

    return code;
  }

  /* Inline Markdown Formatter */
  function parseInline(text) {
    if (!text) return "";

    var inlineTokens = [];
    function saveToken(html) {
      var key = "\u0001INL" + inlineTokens.length + "\u0001";
      inlineTokens.push(html);
      return key;
    }

    var out = String(text);

    // 1. Inline code `code`
    out = out.replace(/`([^`\n]+)`/g, function (_, codeContent) {
      return saveToken("<code>" + escapeHtml(codeContent) + "</code>");
    });

    // Escape remaining HTML safely
    out = escapeHtml(out);

    // 2. Images ![alt](url "title")
    out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, function (_, alt, src, title) {
      var titleAttr = title ? ' title="' + title + '"' : "";
      return saveToken('<img src="' + src + '" alt="' + alt + '"' + titleAttr + ' loading="lazy" />');
    });

    // 3. Links [label](url "title")
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, function (_, label, href, title) {
      var titleAttr = title ? ' title="' + title + '"' : "";
      var isExternal = /^https?:\/\//i.test(href);
      var targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
      return saveToken('<a href="' + href + '"' + titleAttr + targetAttr + ">" + parseInline(label) + "</a>");
    });

    // 4. Auto-links <https://...>
    out = out.replace(/&lt;(https?:\/\/[^&\s]+)&gt;/g, function (_, url) {
      return saveToken('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + "</a>");
    });

    // 5. Bold + Italic ***text***
    out = out.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>");

    // 6. Bold **text** or __text__
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/__([^_]+)__/g, "<strong>$1</strong>");

    // 7. Italic *text* or _text_
    out = out.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    out = out.replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,!?;:])/g, "$1<em>$2</em>");

    // 8. Strikethrough ~~text~~
    out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");

    // 9. Obsidian Highlight ==text==
    out = out.replace(/==([^=\n]+)==/g, "<mark>$1</mark>");

    // Restore inline tokens
    out = out.replace(/\u0001INL(\d+)\u0001/g, function (_, idx) {
      return inlineTokens[Number(idx)] || "";
    });

    return out;
  }

  /* Parse GFM Table */
  function parseTable(headerLine, alignLine, rowLines, startLine) {
    function splitCells(line) {
      var trimmed = line.trim().replace(/^\||\|$/g, "");
      return trimmed.split("|").map(function (c) {
        return c.trim();
      });
    }

    var headers = splitCells(headerLine);
    var aligns = splitCells(alignLine).map(function (cell) {
      if (/^:-+:$/.test(cell)) return "center";
      if (/^-+:$/.test(cell)) return "right";
      if (/^:-+$/.test(cell)) return "left";
      return "";
    });

    var html = '<table data-source-line="' + startLine + '"><thead><tr>';
    headers.forEach(function (h, idx) {
      var alignAttr = aligns[idx] ? ' style="text-align:' + aligns[idx] + '"' : "";
      html += "<th" + alignAttr + ">" + parseInline(h) + "</th>";
    });
    html += "</tr></thead><tbody>";

    rowLines.forEach(function (rLine) {
      var cells = splitCells(rLine);
      html += "<tr>";
      headers.forEach(function (_, idx) {
        var alignAttr = aligns[idx] ? ' style="text-align:' + aligns[idx] + '"' : "";
        html += "<td" + alignAttr + ">" + parseInline(cells[idx] || "") + "</td>";
      });
      html += "</tr>";
    });

    html += "</tbody></table>";
    return html;
  }

  /* Parse Lists (Nested Unordered, Ordered, and Task Lists) */
  function parseListBlock(linesWithMeta) {
    var html = "";
    var stack = []; // [{ type: 'ul'|'ol', indent: number }]

    function closeToIndent(targetIndent) {
      while (stack.length > 1 && stack[stack.length - 1].indent > targetIndent) {
        var popped = stack.pop();
        html += "</li></" + popped.type + ">";
      }
    }

    linesWithMeta.forEach(function (item) {
      var m = item.raw.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
      if (!m) return;

      var indent = m[1].replace(/\t/g, "  ").length;
      var marker = m[2];
      var content = m[3];
      var listType = /\d+\./.test(marker) ? "ol" : "ul";

      if (stack.length === 0) {
        stack.push({ type: listType, indent: indent });
        html += "<" + listType + ' data-source-line="' + item.lineNumber + '">';
      } else {
        var top = stack[stack.length - 1];
        if (indent > top.indent) {
          stack.push({ type: listType, indent: indent });
          html += "<" + listType + ">";
        } else if (indent < top.indent) {
          closeToIndent(indent);
          var currentTop = stack[stack.length - 1];
          if (currentTop.type !== listType) {
            html += "</li></" + currentTop.type + "><" + listType + ">";
            currentTop.type = listType;
          } else {
            html += "</li>";
          }
        } else {
          if (top.type !== listType) {
            html += "</li></" + top.type + "><" + listType + ">";
            top.type = listType;
          } else {
            html += "</li>";
          }
        }
      }

      // Check for Task List item: [ ] or [x]
      var taskMatch = content.match(/^\[([ xX])\]\s+(.*)$/);
      if (taskMatch) {
        var checked = taskMatch[1].toLowerCase() === "x";
        var taskText = taskMatch[2];
        html +=
          '<li class="task-list-item' +
          (checked ? " task-done" : "") +
          '" data-source-line="' +
          item.lineNumber +
          '">' +
          '<input type="checkbox" class="task-checkbox" data-line="' +
          item.lineNumber +
          '"' +
          (checked ? " checked" : "") +
          " />" +
          "<span>" +
          parseInline(taskText) +
          "</span>";
      } else {
        html += '<li data-source-line="' + item.lineNumber + '">' + parseInline(content);
      }
    });

    while (stack.length > 0) {
      var popped = stack.pop();
      html += "</li></" + popped.type + ">";
    }

    return html;
  }

  /* Main Block-Level Markdown Parser */
  function render(markdownText) {
    var normalized = String(markdownText || "").replace(/\r\n/g, "\n");
    var lines = normalized.split("\n");
    var totalLines = lines.length;
    var headings = [];

    // First pass: collect headings for [TOC]
    var inFenceScan = false;
    for (var s = 0; s < totalLines; s++) {
      var scanLine = lines[s];
      if (/^```|^~~~/.test(scanLine.trim())) {
        inFenceScan = !inFenceScan;
        continue;
      }
      if (!inFenceScan) {
        var hm = scanLine.match(/^(#{1,6})\s+(.+?)\s*#*$/);
        if (hm) {
          headings.push({
            level: hm[1].length,
            text: hm[2],
            slug: slugify(hm[2]) + "-" + (s + 1)
          });
        }
      }
    }

    var out = [];
    var i = 0;

    while (i < totalLines) {
      var line = lines[i];
      var trimmed = line.trim();
      var lineNum = i + 1;

      // 1. Empty Line
      if (trimmed === "") {
        i++;
        continue;
      }

      // 2. [TOC] Table of Contents
      if (/^\[TOC\]$/i.test(trimmed)) {
        var tocHtml = '<div class="md-toc" data-source-line="' + lineNum + '"><div class="md-toc-title">목차 (Table of Contents)</div><ul>';
        if (headings.length === 0) {
          tocHtml += "<li><em>문서 내 제목(#)이 없습니다.</em></li>";
        } else {
          headings.forEach(function (h) {
            var pad = (h.level - 1) * 14;
            tocHtml += '<li style="margin-left:' + pad + 'px"><a href="#' + h.slug + '">' + parseInline(h.text) + "</a></li>";
          });
        }
        tocHtml += "</ul></div>";
        out.push(tocHtml);
        i++;
        continue;
      }

      // 3. Fenced Code Block ```lang
      var fenceMatch = trimmed.match(/^(`{3,}|~{3,})\s*([^\s`~]*).*$/);
      if (fenceMatch) {
        var fenceMarker = fenceMatch[1];
        var lang = fenceMatch[2] || "";
        var codeLines = [];
        var codeStartLine = lineNum;
        i++;
        while (i < totalLines && !lines[i].trim().startsWith(fenceMarker)) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < totalLines) i++; // skip closing fence

        var rawCode = codeLines.join("\n");
        var encodedRaw = encodeURIComponent(rawCode);
        var highlighted = highlightCode(rawCode, lang);
        var langLabel = escapeHtml(lang || "text");

        out.push(
          '<div class="md-code-block" data-source-line="' +
            codeStartLine +
            '">' +
            '<div class="md-code-header">' +
            "<span>" +
            langLabel +
            "</span>" +
            '<button type="button" class="md-copy-btn" data-code="' +
            encodedRaw +
            '">복사</button>' +
            "</div>" +
            "<pre><code>" +
            highlighted +
            "</code></pre>" +
            "</div>"
        );
        continue;
      }

      // 4. Horizontal Rule
      if (/^(?:-\s*){3,}$|^(?:\*\s*){3,}$|^(?:_\s*){3,}$/.test(trimmed)) {
        out.push('<hr data-source-line="' + lineNum + '" />');
        i++;
        continue;
      }

      // 5. ATX Headings (# ~ ######)
      var headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (headingMatch) {
        var level = headingMatch[1].length;
        var hText = headingMatch[2];
        var slug = slugify(hText) + "-" + lineNum;
        out.push(
          "<h" +
            level +
            ' id="' +
            slug +
            '" data-source-line="' +
            lineNum +
            '">' +
            parseInline(hText) +
            "</h" +
            level +
            ">"
        );
        i++;
        continue;
      }

      // 6. GFM Table
      if (
        i + 1 < totalLines &&
        line.indexOf("|") !== -1 &&
        /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(lines[i + 1])
      ) {
        var headerLine = line;
        var alignLine = lines[i + 1];
        var tableStart = lineNum;
        i += 2;
        var rowLines = [];
        while (i < totalLines && lines[i].trim() !== "" && lines[i].indexOf("|") !== -1) {
          rowLines.push(lines[i]);
          i++;
        }
        out.push(parseTable(headerLine, alignLine, rowLines, tableStart));
        continue;
      }

      // 7. Blockquotes & Obsidian/GitHub Callouts (> [!NOTE] ...)
      if (/^\s*>\s?/.test(line)) {
        var quoteLines = [];
        var quoteStart = lineNum;
        while (i < totalLines && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        var firstQuoteLine = (quoteLines[0] || "").trim();
        var calloutMatch = firstQuoteLine.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
        if (calloutMatch) {
          var calloutType = calloutMatch[1].toLowerCase();
          var customTitle = calloutMatch[2] || calloutMatch[1].toUpperCase();
          var bodyMarkdown = quoteLines.slice(1).join("\n");
          out.push(
            '<div class="md-callout callout-' +
              calloutType +
              '" data-source-line="' +
              quoteStart +
              '">' +
              '<div class="md-callout-title">' +
              parseInline(customTitle) +
              "</div>" +
              '<div class="md-callout-body">' +
              render(bodyMarkdown) +
              "</div>" +
              "</div>"
          );
        } else {
          out.push(
            '<blockquote data-source-line="' +
              quoteStart +
              '">' +
              render(quoteLines.join("\n")) +
              "</blockquote>"
          );
        }
        continue;
      }

      // 8. Lists (Unordered / Ordered / Task List)
      if (/^(\s*)([-*+]|\d+\.)\s+/.test(line)) {
        var listItems = [];
        while (i < totalLines && /^(\s*)([-*+]|\d+\.)\s+/.test(lines[i])) {
          listItems.push({ raw: lines[i], lineNumber: i + 1 });
          i++;
        }
        out.push(parseListBlock(listItems));
        continue;
      }

      // 9. Regular Paragraph
      var paraLines = [];
      var paraStart = lineNum;
      while (
        i < totalLines &&
        lines[i].trim() !== "" &&
        !/^(`{3,}|~{3,})/.test(lines[i].trim()) &&
        !/^(#{1,6})\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^(\s*)([-*+]|\d+\.)\s+/.test(lines[i]) &&
        !/^(?:-\s*){3,}$|^(?:\*\s*){3,}$|^(?:_\s*){3,}$/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i]);
        i++;
      }

      var paraHtml = paraLines
        .map(function (pLine) {
          return parseInline(pLine);
        })
        .join("<br />");

      out.push('<p data-source-line="' + paraStart + '">' + paraHtml + "</p>");
    }

    return out.join("\n");
  }

  MDApp.MarkdownEngine = {
    render: render,
    parseInline: parseInline,
    escapeHtml: escapeHtml
  };
})(window.MDApp);
