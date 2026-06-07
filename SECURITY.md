# Security

## Reporting

Please report security issues privately to the repository owner instead of opening a public issue.

## Public Repository Notes

- Production secrets must be provided through environment variables.
- The values in Docker Compose and `.env.example` files are development-only defaults.
- Production deployments must use HTTPS/WSS, strong secrets, restricted CORS origins, and managed database credentials.
