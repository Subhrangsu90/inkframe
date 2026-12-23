# 0003. RustFS for local S3 storage

- **Date:** 2026-12-23
- **Status:** Accepted

## Context

The plan named MinIO as the local stand-in for Amazon S3. MinIO stopped publishing its community Docker images in 2025, and `minio/minio` no longer resolves on Docker Hub.

## Decision

Development uses RustFS (`rustfs/rustfs`, pinned to 1.1.0) in `infra/compose.yaml`. It is S3-compatible, Apache-2.0 licensed and actively released. Production still uses Amazon S3.

## Consequences

- The server talks to storage only through the S3 API and the storage interface (principle 10), so the local choice can change without touching application code.
- Presigned URLs, bucket versioning and lifecycle rules (plan, 4.11 and 9.3) must be checked against Amazon S3 in staging, not only against RustFS.
- If RustFS falls short, SeaweedFS is the next option.
