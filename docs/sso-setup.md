# Enterprise SSO (SAML / OIDC)
- **Packages installed:** `@node-saml/node-saml`, `openid-client`.
- **Storage:** `Tenant.ssoConfig` JSON (`provider`, `entryPoint`, `issuer`, `cert`, `attributeMapping`).
- **Endpoints:** `GET /api/auth/sso/config`, `PATCH /api/auth/sso/config`, `GET /api/auth/sso/:provider` (`azure-ad`, `okta`, `google-workspace`), `POST /api/auth/sso/callback`.
- **Fallback:** Local bcrypt/JWT authentication remains active for non-SSO tenants. Live SSO assertions activate when `SSO_LIVE_ENABLED=true` and IdP X.509 certs are supplied.
