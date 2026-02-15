"""
Observability configuration.

All settings are loaded from environment variables with sensible defaults.
No hardcoded values — everything is configurable at deployment time.
"""

import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class ObservabilityConfig:
    """Immutable observability configuration loaded from environment."""

    # ── Service identity ──────────────────────────────────────────────
    service_name: str = field(
        default_factory=lambda: os.getenv("OBSERVABILITY_SERVICE_NAME", "copp")
    )
    environment: str = field(
        default_factory=lambda: os.getenv("OBSERVABILITY_ENV", "development")
    )

    # ── Logging ───────────────────────────────────────────────────────
    log_level: str = field(
        default_factory=lambda: os.getenv("LOG_LEVEL", "INFO").upper()
    )
    log_format: str = field(
        default_factory=lambda: os.getenv("LOG_FORMAT", "json")  # "json" or "text"
    )
    log_file: str = field(
        default_factory=lambda: os.getenv("LOG_FILE", "")  # empty = stdout only
    )
    log_max_bytes: int = field(
        default_factory=lambda: int(os.getenv("LOG_MAX_BYTES", str(50 * 1024 * 1024)))  # 50 MB
    )
    log_backup_count: int = field(
        default_factory=lambda: int(os.getenv("LOG_BACKUP_COUNT", "5"))
    )

    # ── Metrics ───────────────────────────────────────────────────────
    metrics_enabled: bool = field(
        default_factory=lambda: os.getenv("METRICS_ENABLED", "true").lower() == "true"
    )
    metrics_namespace: str = field(
        default_factory=lambda: os.getenv("METRICS_NAMESPACE", "copp")
    )
    metrics_subsystem: str = field(
        default_factory=lambda: os.getenv("METRICS_SUBSYSTEM", "")
    )

    # ── Health checks ─────────────────────────────────────────────────
    health_check_timeout: float = field(
        default_factory=lambda: float(os.getenv("HEALTH_CHECK_TIMEOUT", "5.0"))
    )

    @classmethod
    def from_env(cls, service_name: str | None = None) -> "ObservabilityConfig":
        """Create config with an explicit service name override."""
        cfg = cls()
        if service_name:
            # Use object.__setattr__ since the dataclass is frozen
            object.__setattr__(cfg, "service_name", service_name)
        return cfg
