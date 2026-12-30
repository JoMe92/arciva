## Why

The API and the queue worker can each plan to use half of the same memory. A fixed allowance also misses pressure from other programs and decoders.

## What Changes

- Split the render allowance between the API and a separate worker. Keep the existing allowance for an API with an in-process queue.
- Sample memory pressure on demand. Leave already running work alone, stop offering capacity for warmups and start fewer photos until pressure subsides.
- Make queue delays, estimates, cancellations and process memory available to local measurements without collecting photo or account identifiers.

## Impact

The server keeps its existing queues and decoder protections. No coordination service or new configuration is needed. A Redis queue indicates a separate worker but cannot prove where it runs. The conservative split also applies if the two processes run on different machines.
