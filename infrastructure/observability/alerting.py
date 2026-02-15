"""
Alerting hook stubs.

Provides an interface for sending alerts on critical errors.
Currently a no-op stub — implement the concrete adapter for your
alerting backend (PagerDuty, Slack, OpsGenie, etc.).
"""

from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger(__name__)


class AlertHook:
    """Base class for alerting integrations.

    Subclass and override `send()` for your backend.
    """

    async def send(
        self,
        severity: str,
        title: str,
        message: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        """Send an alert.

        Args:
            severity: "critical", "warning", "info"
            title: Short alert title.
            message: Detailed alert body.
            metadata: Additional context (request_id, service, etc.).
        """
        logger.info(
            "ALERT [%s] %s: %s (metadata=%s)",
            severity,
            title,
            message,
            metadata,
        )


class NoOpAlertHook(AlertHook):
    """No-op hook that silently discards alerts. Default in development."""

    async def send(self, severity: str, title: str, message: str, metadata: dict[str, Any] | None = None) -> None:
        pass


# Module-level singleton
_hook: AlertHook = NoOpAlertHook()


def set_alert_hook(hook: AlertHook) -> None:
    """Replace the global alert hook."""
    global _hook
    _hook = hook


def get_alert_hook() -> AlertHook:
    """Get the current alert hook."""
    return _hook
