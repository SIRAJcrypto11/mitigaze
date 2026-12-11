from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="MITIGAZE_", extra="ignore")

    env: str = "development"
    database_url: str = "postgresql://mitigaze:mitigaze_dev@127.0.0.1:5432/mitigaze"
    redis_url: str = "redis://127.0.0.1:6379/0"
    jwt_secret: str = "dev-only-change-me"
    jwt_ttl_minutes: int = 60 * 24 * 7
    pii_key: str = ""  # Fernet key (urlsafe base64, 32 bytes). Generated dev key used if empty.
    demo_mode: bool = True  # enables demo quick-login + magic-link token echo when no mail provider
    cors_origins: str = "https://mitigaze.snishop.com,https://mitigaze.pages.dev,http://localhost:3000,http://127.0.0.1:3000"
    cors_origin_regex: str = r"https://([a-z0-9-]+\.)?mitigaze\.pages\.dev"
    public_base_url: str = "https://mitigaze.snishop.com"
    pollers_enabled: bool = True
    auto_alert_enabled: bool = True

    bmkg_weather_url: str = "https://api.bmkg.go.id/publik/prakiraan-cuaca"
    bmkg_tews_base: str = "https://data.bmkg.go.id/DataMKG/TEWS"
    bmkg_nowcast_url: str = "https://bmkg-api.dhanypedia.com/v1/nowcast/warnings"
    cdse_stac_url: str = "https://stac.dataspace.copernicus.eu/v1"
    cdse_username: str = ""
    cdse_password: str = ""

    vapid_private_key_path: str = "secrets/vapid_private.pem"
    vapid_public_key: str = ""
    vapid_subject: str = "mailto:team@snishop.com"

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "MitiGaze <alert@snishop.com>"
    resend_api_key: str = ""

    whatsapp_token: str = ""
    whatsapp_phone_number_id: str = ""
    whatsapp_api_version: str = "v21.0"

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
