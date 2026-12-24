# Tracing with Jaeger

[Jaeger](https://www.jaegertracing.io/) shows what happens during a request or a job, and how long each step takes. Arciva sends this data with OpenTelemetry.

- A **trace** is one request or one job.
- A **span** is a step in it, for example a database query.

## Open it

Jaeger starts with `pixi run dev-stack`. On a [server](../installation.md), it is off. Set `OTEL_EXPORTER_OTLP_ENDPOINT=http://jaeger:4317` in `deploy/.env.arciva` and run `arciva --profile tracing up -d --no-build`. Open <http://localhost:16686>, choose the service `arciva-backend` or `arciva-worker`, and click **Find Traces**.

The API records every request and every database query. The worker records its jobs, with the ID of the photo as `asset.id`. Requests and the jobs they start are **separate** traces. Connect them by time or with this ID.

Jaeger keeps the data in memory, so a restart deletes it. It has no login, so its page is only reachable from the same computer. Do not change that. To look at a server from elsewhere, use `ssh -L 16686:localhost:16686 <server>`.

## Why is an upload slow?

1. Look at the `PUT /v1/uploads/{asset_id}` trace in `arciva-backend`. If it is long, the network or the disk is slow.
2. Look at `ingest_asset` in `arciva-worker`. If it starts late, the queue is full. If it takes long, the processing is slow.
3. Many similar database spans in a row suggest a query inside a loop.

## Why does a photo not become ready?

1. Search `arciva-worker` for `ingest_asset` with the tag `asset.id=<ID>`.
2. If there is nothing, the worker is not running, or has no connection to Redis.
3. If it is there, the error is usually in the worker log, because the job handles errors itself.

## I see no traces

- Wait a few seconds, traces are sent in groups.
- Check `OTEL_EXPORTER_OTLP_ENDPOINT`. `dev.sh` sets it. If you start the processes yourself, use `http://localhost:4317`. Without the variable, tracing is off.
- Use another tool that accepts OpenTelemetry by changing the same variable.
