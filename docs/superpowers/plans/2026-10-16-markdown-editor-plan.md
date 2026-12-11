# Offline Static Markdown Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Typora/Obsidian-style 3-pane Markdown editor with a desktop-style extensible top menu bar, local folder/file tree sidebar, multi-tab Markdown editor, and toggleable real-time preview pane that runs 100% offline via `index.html`.

**Architecture:** Modular static web application using the `window.MDApp` namespace (`commands.js`, `markdown-engine.js`, `fs-manager.js`, `tab-manager.js`, `editor.js`, `app.js`) so it executes directly over `file://` without build tools or external CDN requests.

**Tech Stack:** Pure HTML5, CSS3 (Custom Properties for Dark/Light Themes, Flexbox/Grid Resizable Panes), Vanilla ES6+ JavaScript, Browser File System Access API (`showDirectoryPicker`, `FileSystemFileHandle`).

## Global Constraints

- Zero external network dependencies (no CDN scripts, fonts, or external icons) for air-gapped/offline compatibility.
- Must work when opening `index.html` directly via `file://` protocol in Chrome/Edge.
- Must include an extensible Top Main Menu Bar (`파일`, `편집`, `서식`, `삽입`, `보기`, `도움말`) with click-to-open dropdowns and a Command/Plugin registration API.
- Must support 3-pane layout: Left Folder/File Tree, Center Multi-tab Editor, Right Real-time Markdown Preview (with hide/show toggle and drag resizers).

---

### Task 1: Application Shell & Styles (`index.html`, `css/style.css`, `css/preview.css`)

- [x] Create `css/style.css` with Dark/Light themes, Top Menu Bar dropdowns, Toolbar, 3-pane resizable workspace, Sidebar tree, Multi-tab bar, Editor gutter, Find/Replace bar, Status bar, and Modal/Toast styles.
- [x] Create `css/preview.css` with Obsidian/Typora typography, GFM tables, Callouts, interactive checklists, and syntax highlighting token styles.
- [x] Create `index.html` linking local stylesheets and scripts in dependency order.

### Task 2: Offline Markdown & Syntax Highlighting Engine (`js/markdown-engine.js`)

- [x] Implement GFM Markdown parser (headings, `[TOC]`, fenced code blocks with copy button, tables, callouts, blockquotes, nested lists, interactive task lists with `data-line`, bold/italic/strikethrough/highlight, links/images).
- [x] Implement offline multi-language syntax highlighter for code blocks.

### Task 3: Extensible Command & Top Main Menu System (`js/commands.js`)

- [x] Implement `MDApp.Commands` registry (`register`, `execute`, keyboard shortcut dispatcher).
- [x] Implement `MDApp.MenuBar` (`registerMenu`, `addMenuItem`, `render`, dropdown open/close/hover switch, dynamic `isChecked`/`isEnabled` states, submenu support, and `MDApp.registerPlugin` extension hook).

### Task 4: Local File System Manager & Sidebar Tree (`js/fs-manager.js`)

- [x] Implement `showDirectoryPicker` local folder loading, recursive directory/file scanning, file search filter, create `.md` file, create folder, rename, delete, and fallback file input/download support.

### Task 5: Multi-Tab Manager & Markdown Editor (`js/tab-manager.js`, `js/editor.js`)

- [x] Implement `MDApp.TabManager` for multi-tab switching, dirty state (`●`), and unsaved changes confirmation.
- [x] Implement `MDApp.Editor` with synchronized line numbers, undo/redo, smart list continuation, `Tab`/`Shift+Tab` indentation, formatting commands, table wizard, and Find/Replace.

### Task 6: Main Controller, Resizers, Preview Toggle & Scroll Sync (`js/app.js`)

- [x] Implement `MDApp.App` connecting all modules, preview pane hide/show toggle, view modes, drag resizers, bidirectional scroll sync, theme switching, and default welcome guide document.
- [x] Verify offline constraint and test all interactions.
