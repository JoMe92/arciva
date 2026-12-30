"""Use the browser directly for resources that Arciva never intercepts."""

from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger("arciva.desktop")


def before_show(window: Any) -> None:
    """Runs on the GUI thread once pywebview has created the native window."""
    if window.gui.renderer == "qtwebengine":
        # Even with no listeners Qt waits for Python on every thumbnail. Leave
        # the profile's disk cache, cookies and download handler in place.
        if not window.events.request_sent:
            window.native.profile.setUrlRequestInterceptor(None)
    elif window.gui.renderer == "edgechromium":
        _webview2(window)


def _webview2(window: Any) -> None:
    # pywebview loads these assemblies only on Windows, when creating the form.
    from Microsoft.Web.WebView2.Core import (
        CoreWebView2MemoryUsageTargetLevel as Memory,
        CoreWebView2WebResourceContext as Resource,
    )
    from System.Windows.Forms import FormWindowState

    form = window.native
    view = form.webview

    def ready(*_: Any) -> None:
        core = view.CoreWebView2
        if core is None:
            return
        # Match the filter and handlers installed by pywebview 6.2.1. Otherwise
        # it copies every request and response header into Python on the UI thread.
        try:
            if not window.events.request_sent:
                core.RemoveWebResourceRequestedFilter("*", Resource.All)
            if not window.events.response_received:
                core.WebResourceResponseReceived -= (
                    form.browser.on_web_resource_response
                )
        except Exception:
            logger.debug("WebView2 kept its resource handlers", exc_info=True)

        minimized = False

        def resize(*_: Any) -> None:
            nonlocal minimized
            now = form.WindowState == FormWindowState.Minimized
            if now == minimized:
                return
            # Suspending the page would also suspend saving changes.
            try:
                core.MemoryUsageTargetLevel = Memory.Low if now else Memory.Normal
                minimized = now
            except Exception:
                # Older WebView2 runtimes do not implement this hint.
                form.Resize -= resize
                logger.debug("WebView2 manages its own memory", exc_info=True)

        form.Resize += resize
        resize()

    if view.CoreWebView2 is None:
        # Runs after pywebview's own initialization, on the same thread.
        view.CoreWebView2InitializationCompleted += ready
    else:
        ready()
