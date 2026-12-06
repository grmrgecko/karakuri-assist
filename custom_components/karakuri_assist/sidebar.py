"""Sidebar placement for the Karakuri Flows entry."""

from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.components import frontend, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN

SIDEBAR_FILE = Path(__file__).parent / "frontend" / "karakuri-sidebar.js"
SIDEBAR_URL = f"/{DOMAIN}/karakuri-sidebar.js"

# FEATURES tells Karakuri what this integration does for its pins, so the
# connection settings offer only the options an installed version supports.
# icon_kuri is the karakuri:kuri icon the sidebar module registers.
FEATURES = ("sidebar_bottom", "sidebar_new_tab", "icon_kuri")


async def async_setup_sidebar(hass: HomeAssistant, version: str) -> None:
    """Serve the sidebar module, load it in every browser, and describe it."""
    await hass.http.async_register_static_paths(
        [StaticPathConfig(SIDEBAR_URL, str(SIDEBAR_FILE), False)]
    )
    # The version busts browser caches when the integration is updated.
    frontend.add_extra_js_url(hass, f"{SIDEBAR_URL}?v={version}")
    websocket_api.async_register_command(hass, websocket_info)


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/info"})
@callback
def websocket_info(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Report the sidebar features this integration provides."""
    connection.send_result(msg["id"], {"features": list(FEATURES)})
