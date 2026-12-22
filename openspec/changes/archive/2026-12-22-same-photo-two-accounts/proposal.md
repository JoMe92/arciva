## Why

The checksum of a photo is unique over all accounts, and files are stored under it. If a second account imports a photo that another account already has, the upload fails and the photo stays unfinished.

## What Changes

- A photo whose checksum belongs to another account gets a key made of the checksum and the account. Its files are stored under this key.
- Duplicates are still recognised within an account.

The unique constraint stays, so no database migration is needed. The price is that a photo in two accounts takes the space of two photos. In return, deleting it in one account cannot affect the other.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-import`: the same photo in several accounts.

## Impact

Upload endpoint and import worker.
