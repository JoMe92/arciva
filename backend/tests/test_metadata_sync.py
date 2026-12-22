from uuid import uuid4
from datetime import datetime
from unittest.mock import MagicMock, patch
from backend.app import schemas, models
from backend.app.services.assets import serialize_asset_item


def test_quick_fix_adjustments_schema_validation():
    # Test float
    adj = schemas.QuickFixAdjustments(crop=schemas.CropSettings(aspect_ratio=1.5))
    assert adj.crop.aspect_ratio == 1.5

    # Ratios may be written as text; unusable text means no crop
    adj = schemas.QuickFixAdjustments(crop=schemas.CropSettings(aspect_ratio="16:9"))
    assert adj.crop.aspect_ratio == 16 / 9
    assert schemas.CropSettings(aspect_ratio="invalid").aspect_ratio == 0.0

    # Test None/Default
    adj = schemas.QuickFixAdjustments(crop=schemas.CropSettings())
    assert adj.crop.aspect_ratio == 0.0


@patch("backend.app.services.assets.thumb_url")
@patch("backend.app.services.assets.preview_url")
def test_serialize_asset_item_includes_metadata_state(mock_preview, mock_thumb):
    mock_thumb.return_value = "thumb.jpg"
    mock_preview.return_value = "preview.jpg"

    asset_id = uuid4()
    project_id = uuid4()
    link_id = uuid4()

    asset = models.Asset(
        id=asset_id,
        status=models.AssetStatus.READY,
        original_filename="test.jpg",
        size_bytes=1024,
        metadata_warnings=None,
    )

    project_asset = models.ProjectAsset(
        id=link_id,
        project_id=project_id,
        asset_id=asset_id,
        is_preview=True,
    )

    edits = {"quick_fix": {"exposure": {"exposure": 0.5}}}
    now = datetime.now()
    metadata = models.MetadataState(
        id=uuid4(),
        link_id=link_id,
        rating=3,
        color_label=models.ColorLabel.RED,
        picked=True,
        rejected=False,
        edits=edits,
        created_at=now,
        updated_at=now,
    )

    mock_storage = MagicMock()

    result = serialize_asset_item(
        asset=asset,
        project_asset=project_asset,
        pair=None,
        storage=mock_storage,
        metadata=metadata,
    )

    assert result.id == asset_id
    assert result.metadata_state is not None
    assert result.metadata_state.id == metadata.id
    assert result.metadata_state.edits == edits
    assert result.metadata_state.rating == 3
    assert result.metadata_state.color_label == schemas.ColorLabel.RED
