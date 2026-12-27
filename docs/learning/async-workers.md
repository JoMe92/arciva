# Background jobs with ARQ

[ARQ](https://arq-docs.helpmanual.io/) runs jobs outside of a request. Redis holds the queue between the API and the worker.

## From upload to finished photo

1. **The API adds a job**, after the upload is complete:

   ```python
   # backend/app/routers/uploads.py
   await jobs.enqueue("ingest_asset", str(asset.id))
   ```

2. **Redis keeps it** until the worker is free.
3. **The worker runs the function** with this name:

   ```python
   # backend/worker/worker.py
   async def ingest_asset(ctx, asset_id: str): ...
   ```

4. The function writes the result to the database, and the browser asks for the state of the photo until it is `READY`.

## The jobs

| Job | Task |
| --- | --- |
| `ingest_asset` | Checksum, duplicates, metadata, previews |
| `create_missing_previews` | Create previews that older versions did not have |
| `correct_capture_dates` | Repair dates that older versions read wrongly |
| `index_photos` | Prepare the search |
| `fold_search_terms` | Let the search find words with accents in photos from older versions |
| `match_all_pairs` | Find RAW and JPEG files of the same shot |
| `refresh_statistics` | Renew the statistics by which the database chooses an index |
| `delete_expired_photos` | Empty the trash and tidy unfinished uploads, daily at 4:00 and at the start |
| `delete_accounts` | Delete the photos and data of accounts that were removed |

`WorkerSettings` at the end of the file lists them, together with the schedule and the number of parallel jobs (`WORKER_CONCURRENCY`, or what [`resources.py`](../../backend/app/resources.py) decides).

What must not wait behind a long import is no job. It runs in a loop that `startup` begins, for example developing RAW photos, the recognition and the backup.

The jobs are stored as JSON (`services/jobs.py`). The usual format of ARQ, pickle, would let everybody who reaches Redis run code in the worker.

## Write a job

- **It must be able to run twice.** The worker can be stopped in the middle, and ARQ then starts the job again.
- **Catch errors and save them.** ARQ does not repeat a job that failed with an ordinary error. `ingest_asset` sets the state `ERROR`, so that the user sees it.
- **Only pass plain values:** text, numbers, lists. JSON cannot hold more.
- **Do not block.** Calculations belong in a thread, for example with `asyncio.to_thread`.
- **Register it** in `WorkerSettings.functions`, and restart the worker. It does not reload by itself.

## Watch it

Read `.dev/logs/worker.out.log` and `worker.err.log` in development, or `arciva logs worker` on a server. [Jaeger](jaeger.md) shows how long each job takes.
