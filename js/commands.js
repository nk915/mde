/* ==========================================================================
   MarkDown Studio - Extensible Command Registry & Desktop Top Main Menu Bar
   Supports dynamic plugin/menu registration, nested submenus & shortcuts
   ========================================================================== */

window.MDApp = window.MDApp || {};

(function (MDApp) {
  "use strict";

  var commands = {};
  var menus = [];
  var plugins = [];
  var activeMenuId = null;

  /* ------------------------------------------------------------------------
     1. Command Registry (MDApp.Commands)
     ------------------------------------------------------------------------ */
  var Commands = {
    /**
     * Register a command
     * @param {string} id - Unique command identifier (e.g. 'file.save')
     * @param {Object} config - { label, shortcut, execute, isEnabled, isChecked }
     */
    register: function (id, config) {
      commands[id] = Object.assign(
        {
          id: id,
          label: config.label || id,
          shortcut: config.shortcut || "",
          execute: config.execute || function () {},
          isEnabled: config.isEnabled || function () { return true; },
          isChecked: config.isChecked || null
        },
        config
      );
      return commands[id];
    },

    execute: function (id, payload) {
      var cmd = commands[id];
      if (!cmd) {
        console.warn("[Commands] Unknown command:", id);
        return false;
      }
      if (cmd.isEnabled && !cmd.isEnabled()) {
        return false;
      }
      cmd.execute(payload);
      return true;
    },

    get: function (id) {
      return commands[id] || null;
    },

    getAll: function () {
      return Object.keys(commands).map(function (k) {
        return commands[k];
      });
    }
  };

  /* ------------------------------------------------------------------------
     2. Extensible Top Main Menu Bar (MDApp.MenuBar)
     ------------------------------------------------------------------------ */
  var MenuBar = {
    /**
     * Register or merge a top-level menu in the main menu bar
     * @param {Object} menuConfig - { id, label, order, items: [...] }
     */
    registerMenu: function (menuConfig) {
      var existingIdx = menus.findIndex(function (m) {
        return m.id === menuConfig.id;
      });
      if (existingIdx !== -1) {
        var existing = menus[existingIdx];
        if (menuConfig.label) existing.label = menuConfig.label;
        if (typeof menuConfig.order === "number") existing.order = menuConfig.order;
        if (Array.isArray(menuConfig.items)) {
          existing.items = existing.items.concat(menuConfig.items);
        }
      } else {
        menus.push({
          id: menuConfig.id,
          label: menuConfig.label,
          order: typeof menuConfig.order === "number" ? menuConfig.order : 100,
          items: Array.isArray(menuConfig.items) ? menuConfig.items.slice() : []
        });
      }
      menus.sort(function (a, b) {
        return a.order - b.order;
      });
      this.render();
    },

    /**
     * Dynamically append an item (or submenu/divider) to an existing menu
     * @param {string} menuId - Target top menu id (e.g., 'file', 'view', 'tools')
     * @param {Object} itemConfig - { command: '...', label: '...', type: 'divider'|'submenu', items: [...] }
     */
    addMenuItem: function (menuId, itemConfig) {
      var menu = menus.find(function (m) {
        return m.id === menuId;
      });
      if (!menu) {
        this.registerMenu({
          id: menuId,
          label: menuId,
          order: 90,
          items: [itemConfig]
        });
        return;
      }
      menu.items.push(itemConfig);
      this.render();
    },

    closeAll: function () {
      activeMenuId = null;
      var roots = document.querySelectorAll(".menu-root.open");
      roots.forEach(function (el) {
        el.classList.remove("open");
      });
    },

    buildMenuItemsDom: function (items) {
      var self = this;
      var frag = document.createDocumentFragment();

      items.forEach(function (item) {
        if (item.type === "divider") {
          var div = document.createElement("div");
          div.className = "menu-divider";
          frag.appendChild(div);
          return;
        }

        // Submenu support
        if (item.type === "submenu" && Array.isArray(item.items)) {
          var subWrap = document.createElement("div");
          subWrap.className = "menu-option menu-has-submenu";

          var left = document.createElement("div");
          left.className = "menu-option-left";
          left.innerHTML =
            '<span class="menu-option-check"></span>' +
            '<span class="menu-option-label">' +
            MDApp.MarkdownEngine.escapeHtml(item.label || "") +
            "</span>";

          var arrow = document.createElement("span");
          arrow.className = "menu-submenu-arrow";
          arrow.textContent = "▶";

          var subDropdown = document.createElement("div");
          subDropdown.className = "menu-dropdown-sub";
          subDropdown.appendChild(self.buildMenuItemsDom(item.items));

          subWrap.appendChild(left);
          subWrap.appendChild(arrow);
          subWrap.appendChild(subDropdown);
          frag.appendChild(subWrap);
          return;
        }

        // Standard command menu option
        var cmd = item.command ? Commands.get(item.command) : null;
        var label = item.label || (cmd ? cmd.label : "");
        var shortcut = item.shortcut !== undefined ? item.shortcut : cmd ? cmd.shortcut : "";
        var enabled = true;
        if (typeof item.isEnabled === "function") {
          enabled = item.isEnabled();
        } else if (cmd && typeof cmd.isEnabled === "function") {
          enabled = cmd.isEnabled();
        }

        var checked = false;
        if (typeof item.isChecked === "function") {
          checked = Boolean(item.isChecked());
        } else if (cmd && typeof cmd.isChecked === "function") {
          checked = Boolean(cmd.isChecked());
        }

        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "menu-option" + (enabled ? "" : " disabled");

        btn.innerHTML =
          '<span class="menu-option-left">' +
          '<span class="menu-option-check">' +
          (checked ? "✓" : "") +
          "</span>" +
          '<span class="menu-option-label">' +
          MDApp.MarkdownEngine.escapeHtml(label) +
          "</span>" +
          "</span>" +
          (shortcut
            ? '<span class="menu-option-shortcut">' +
              MDApp.MarkdownEngine.escapeHtml(shortcut) +
              "</span>"
            : "");

        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          if (!enabled) return;
          self.closeAll();
          if (typeof item.action === "function") {
            item.action();
          } else if (item.command) {
            Commands.execute(item.command, item.payload);
          }
        });

        frag.appendChild(btn);
      });

      return frag;
    },

    openMenu: function (menuId, rootEl, menuObj) {
      var allRoots = document.querySelectorAll(".menu-root");
      allRoots.forEach(function (el) {
        el.classList.remove("open");
      });

      // Re-evaluate dynamic checkmarks & enabled states on open
      var dropdown = rootEl.querySelector(".menu-dropdown");
      if (dropdown) {
        dropdown.innerHTML = "";
        dropdown.appendChild(this.buildMenuItemsDom(menuObj.items));
      }

      activeMenuId = menuId;
      rootEl.classList.add("open");
    },

    render: function () {
      var self = this;
      var container = document.getElementById("menubar-menus");
      if (!container) return;

      container.innerHTML = "";

      menus.forEach(function (menuObj) {
        var root = document.createElement("div");
        root.className = "menu-root";
        root.dataset.menuId = menuObj.id;

        var trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "menu-trigger";
        trigger.textContent = menuObj.label;

        var dropdown = document.createElement("div");
        dropdown.className = "menu-dropdown";

        trigger.addEventListener("click", function (e) {
          e.stopPropagation();
          if (activeMenuId === menuObj.id) {
            self.closeAll();
          } else {
            self.openMenu(menuObj.id, root, menuObj);
          }
        });

        trigger.addEventListener("mouseenter", function () {
          if (activeMenuId && activeMenuId !== menuObj.id) {
            self.openMenu(menuObj.id, root, menuObj);
          }
        });

        root.appendChild(trigger);
        root.appendChild(dropdown);
        container.appendChild(root);
      });
    },

    initGlobalEvents: function () {
      var self = this;
      document.addEventListener("click", function () {
        if (activeMenuId) {
          self.closeAll();
        }
      });

      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && activeMenuId) {
          self.closeAll();
        }
      });
    }
  };

  /* ------------------------------------------------------------------------
     3. Plugin Extension API (MDApp.registerPlugin)
     Allows adding new top menus, commands, or custom tools effortlessly
     ------------------------------------------------------------------------ */
  MDApp.registerPlugin = function (pluginDef) {
    if (!pluginDef || typeof pluginDef.init !== "function") return;
    plugins.push(pluginDef);
    if (MDApp._initialized) {
      pluginDef.init(MDApp);
    }
  };

  MDApp.initPlugins = function () {
    plugins.forEach(function (p) {
      try {
        p.init(MDApp);
      } catch (err) {
        console.error("[Plugin Error]", p.id || p.name, err);
      }
    });
  };

  MDApp.Commands = Commands;
  MDApp.MenuBar = MenuBar;
})(window.MDApp);
