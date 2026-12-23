## Why

A RAW file holds what the sensor saw, not the look that was chosen in the camera. Photographers know these looks, such as Classic Chrome, and want to begin with one of them and edit from there. Until now a RAW file has one development that cannot be chosen.

## What Changes

- A RAW photo is developed with a profile. Without a choice this is "Arciva Standard", neutral and with natural colors.
- The editor offers a "Profile" tool for RAW photos. It shows the photo itself in each profile, names the one that was used in the camera, and lists the looks that this camera has first.
- There are profiles for the looks of Fujifilm, Sony, Canon and Nikon. Those with enough free sample photos are measured from RAW files and the JPEGs that the cameras made of them. The others follow the descriptions of the makers and are marked with "≈".
- The profile is saved with the other edits, is part of looks and copied edits, and is used for exports.
- JPEGs and other finished pictures have no profile.

## Impact

- Affected specs: camera-profiles
- Affected code: native module, asset routes, worker, exports, editor
- `tools/camera_profiles` makes the profiles again from the sample files. Neither the files nor lookup tables of others are part of the repository.
