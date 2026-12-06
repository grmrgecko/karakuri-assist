// karakuri-sidebar moves the Karakuri Flows sidebar entry below Settings and
// opens it in a new tab when its pin asks for either. It also registers the
// karakuri icon set, whose karakuri:kuri icon is Kuri, Karakuri's mascot.
//
// Home Assistant lists every dashboard above the sidebar's spacer and keeps the
// bottom group for its own items, and every sidebar row opens inside Home
// Assistant, so a pinned page can ask for neither. This module hides the entry
// Home Assistant draws and shows an equivalent one in its place or after
// Settings. It never moves Home Assistant's own nodes, so the sidebar keeps
// rendering normally, and it stands down whenever Custom Sidebar is present,
// since that plugin arranges the whole sidebar itself.

const PANEL = "karakuri-flows";
const ORIGINAL_ID = `sidebar-panel-${PANEL}`;
const ENTRY_ID = "karakuri-assist-flows";
const STYLE_ID = "karakuri-assist-sidebar-style";
const NEW_TAB_KEY = "karakuri_new_tab";
const BELOW_SETTINGS_KEY = "karakuri_below_settings";
const ICON_PREFIX = "karakuri";

// ICONS holds the karakuri icon set as single 24x24 paths in the style of
// Material Design Icons. Holes are drawn in the opposite direction because Home
// Assistant fills icons with the nonzero rule.
const ICONS = {
  kuri: "M12,2.5C16.8,2.5 20,6 19.6,11L19.3,15.8C19.2,17.1 17.5,17.1 17.4,15.8L17.2,11Q15.9,9.2 14.6,11Q13.3,9.2 12,11Q10.7,9.2 9.4,11Q8.1,9.2 6.8,11L6.6,15.8C6.5,17.1 4.8,17.1 4.7,15.8L4.4,11C4,6 7.2,2.5 12,2.5ZM6.5,12.7A5.5,5.3 0 1 1 17.5,12.7A5.5,5.3 0 1 1 6.5,12.7ZM7.95,12.7A4.05,3.85 0 1 0 16.05,12.7A4.05,3.85 0 1 0 7.95,12.7ZM11,13Q9.7,15.5 8.4,13Q9.7,13.9 11,13ZM15.6,13Q14.3,15.5 13,13Q14.3,13.9 15.6,13ZM13.3,15.6Q12,17.2 10.7,15.6Q12,16.5 13.3,15.6ZM4.99,4.21L7.19,6.41L6.41,7.19L4.21,4.99ZM3.45,2.85A1.3,1.3 0 1 1 6.05,2.85A1.3,1.3 0 1 1 3.45,2.85ZM1.55,4.75A1.3,1.3 0 1 1 4.15,4.75A1.3,1.3 0 1 1 1.55,4.75ZM20.1,1.4L20.64,1.47L20.83,2.24L21.13,2.47L21.92,2.45L22.13,2.96L21.55,3.5L21.5,3.88L21.92,4.55L21.58,4.98L20.83,4.76L20.48,4.9L20.1,5.6L19.56,5.53L19.38,4.76L19.07,4.53L18.28,4.55L18.07,4.04L18.65,3.5L18.7,3.12L18.28,2.45L18.62,2.02L19.38,2.24L19.72,2.1ZM19.35,3.5A0.75,0.75 0 1 0 20.85,3.5A0.75,0.75 0 1 0 19.35,3.5ZM3,19.6C8.5,17.9 14.5,22.1 21,18.6L21.6,19.9C14.6,23.7 8.4,19.5 3.4,21ZM0.9,20.3A1.7,1.7 0 1 1 4.3,20.3A1.7,1.7 0 1 1 0.9,20.3ZM19.7,19.2A1.7,1.7 0 1 1 23.1,19.2A1.7,1.7 0 1 1 19.7,19.2Z",
};

// registerIcons adds the karakuri icon set beside Material Design Icons, so a
// pin and any dashboard may use karakuri:kuri.
function registerIcons() {
  window.customIcons = window.customIcons || {};
  window.customIcons[ICON_PREFIX] = {
    getIcon: async (name) => ({ path: ICONS[name] ?? "", viewBox: "0 0 24 24" }),
    getIconList: async () =>
      Object.keys(ICONS).map((name) => ({ name, keywords: ["karakuri", "flows"] })),
  };
}

// repairIcons reloads karakuri icons the sidebar drew before the set was
// registered. Home Assistant treats an unknown prefix as a legacy icon and never
// looks again.
function repairIcons(root) {
  for (const icon of root.querySelectorAll("ha-icon")) {
    const name = icon.icon;
    if (!icon._legacy || !name?.startsWith(`${ICON_PREFIX}:`)) continue;
    icon._legacy = false;
    icon.icon = "";
    icon.icon = name;
  }
}

// pinConfig caches the pin's saved configuration per panel record. Karakuri
// updates the panel after every save, which replaces the record, so a changed
// pin is read again.
let pinConfig = { panel: null, newTab: false, url: "", belowSettings: false };
let loading = null;

// loadPinConfig reads whether the pin opens in a new tab, its address, and
// whether it sits below Settings.
function loadPinConfig(hass, panel) {
  if (pinConfig.panel === panel || loading === panel) return;
  loading = panel;
  hass.connection
    .sendMessagePromise({ type: "lovelace/config", url_path: PANEL })
    .then((config) => {
      const url = config?.strategy?.url;
      const newTab = config?.[NEW_TAB_KEY] === true && /^https?:\/\//.test(url ?? "");
      const belowSettings = config?.[BELOW_SETTINGS_KEY] === true;
      pinConfig = { panel, newTab, url: newTab ? url : "", belowSettings };
    })
    .catch(() => {
      pinConfig = { panel, newTab: false, url: "", belowSettings: false };
    })
    .finally(() => {
      loading = null;
      schedule();
    });
}

// customSidebarPresent reports whether Custom Sidebar is loaded or about to be.
// Home Assistant imports extra modules from an inline function that names each
// one, so a configured Custom Sidebar is visible before it finishes loading.
function customSidebarPresent() {
  if (window.CustomSidebar) return true;
  const loader = window.__haLoadExtraModules;
  return typeof loader === "function" && /custom-sidebar/i.test(String(loader));
}

// findSidebar returns the sidebar element, or null before the app renders it.
function findSidebar() {
  const app = document.querySelector("home-assistant");
  const main = app?.shadowRoot?.querySelector("home-assistant-main");
  return main?.shadowRoot?.querySelector("ha-sidebar") ?? null;
}

// remove withdraws everything this module added to the sidebar.
function remove(root) {
  root?.getElementById(STYLE_ID)?.remove();
  root?.getElementById(ENTRY_ID)?.remove();
}

// buildEntry creates a sidebar row matching Home Assistant's own panel rows.
function buildEntry() {
  const entry = document.createElement("ha-list-item-button");
  entry.id = ENTRY_ID;
  const icon = document.createElement("ha-icon");
  icon.slot = "start";
  const text = document.createElement("span");
  text.className = "item-text";
  text.slot = "headline";
  entry.append(icon, text);
  return entry;
}

// apply replaces the entry Home Assistant draws while the pin asks to sit below
// Settings or to open in a new tab, and removes the replacement otherwise.
function apply() {
  const sidebar = findSidebar();
  const root = sidebar?.shadowRoot;
  if (!root) return;
  repairIcons(root);

  // Stand down for Custom Sidebar and when the pin is hidden or absent.
  const original = root.getElementById(ORIGINAL_ID);
  const panel = sidebar.hass?.panels?.[PANEL];
  if (customSidebarPresent() || !original || !panel) {
    remove(root);
    return;
  }

  // Wait for the pin's settings before showing anything, so the row never
  // flips from framed to a new tab under the pointer.
  loadPinConfig(sidebar.hass, panel);
  if (pinConfig.panel !== panel) return;

  // A pin that asks for neither keeps Home Assistant's own row.
  if (!pinConfig.belowSettings && !pinConfig.newTab) {
    remove(root);
    return;
  }

  // Hide Home Assistant's row; its own rendering stays untouched.
  if (!root.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `#${ORIGINAL_ID}, ha-tooltip[for="${ORIGINAL_ID}"] { display: none !important; }`;
    root.append(style);
  }

  // Place the row where Home Assistant drew it, or after Settings, or first in
  // the bottom group for people who cannot see Settings.
  let entry = root.getElementById(ENTRY_ID);
  if (!entry) entry = buildEntry();
  const settings = root.getElementById("sidebar-config");
  const bottom = root.querySelector('slot[name="fixed-navigation"]');
  if (!pinConfig.belowSettings) {
    if (original.nextElementSibling !== entry) original.after(entry);
  } else if (settings) {
    if (settings.nextElementSibling !== entry) settings.after(entry);
  } else if (bottom && bottom.firstElementChild !== entry) {
    bottom.prepend(entry);
  }

  // Open the pin in place, or Karakuri itself in a new tab.
  if (pinConfig.newTab) {
    entry.href = pinConfig.url;
    entry.target = "_blank";
    entry.rel = "noopener";
  } else {
    entry.href = `/${PANEL}`;
    entry.removeAttribute("target");
    entry.removeAttribute("rel");
    entry.target = undefined;
    entry.rel = undefined;
  }

  // Mirror the pin's title, icon, and selection.
  const title = panel.title || "Karakuri Flows";
  const text = entry.querySelector(".item-text");
  if (text.textContent !== title) text.textContent = title;
  entry.title = title;
  const icon = entry.querySelector("ha-icon");
  if (icon.icon !== panel.icon) icon.icon = panel.icon || "mdi:robot";
  const selected = !pinConfig.newTab && window.location.pathname.split("/")[1] === PANEL;
  entry.classList.toggle("selected", selected);
}

// schedule coalesces the many mutations of one render into a single apply.
let pending = false;
function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    apply();
  });
}

// watch follows sidebar renders, including a sidebar the app replaces. The
// observed root is rechecked on every pass, so a new sidebar gets a new
// observer.
let observedRoot = null;
const observer = new MutationObserver(schedule);
function watch() {
  const root = findSidebar()?.shadowRoot ?? null;
  if (root && root !== observedRoot) {
    observer.disconnect();
    observer.observe(root, { childList: true, subtree: true });
    observedRoot = root;
  }
  schedule();
}

if (!window.__karakuriAssistSidebar) {
  window.__karakuriAssistSidebar = true;
  registerIcons();
  window.addEventListener("location-changed", schedule);
  // The sidebar is created after the app boots and can be replaced when the
  // layout changes, which no event announces, so look for it periodically.
  setInterval(watch, 2000);
  watch();
}
