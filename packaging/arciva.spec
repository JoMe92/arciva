# Builds the desktop application for the system it runs on:
#   pyinstaller --noconfirm packaging/arciva.spec
import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_dynamic_libs, collect_submodules, copy_metadata

root = Path(SPECPATH).parent
tools = root / "packaging" / "tools"
version = (root / "native" / "Cargo.toml").read_text().split('version = "')[1].split('"')[0]
icon = str(root / "frontend" / "public" / "icons" / "icon-512.png")

analysis = Analysis(
    [str(root / "backend" / "desktop" / "__main__.py")],
    pathex=[str(root)],
    # Loaded by onnxruntime while the program runs.
    binaries=collect_dynamic_libs("onnxruntime_ep_webgpu"),
    datas=[
        (str(root / "frontend" / "dist"), "frontend_dist"),
        (str(root / "backend" / "app" / "knowledge"), "backend/app/knowledge"),
        (str(root / "backend" / "app" / "fonts"), "backend/app/fonts"),
        (str(root / "backend" / "app" / "data"), "backend/app/data"),
        (str(root / "backend" / "app" / "exiftool.config"), "backend/app"),
        (str(root / "native" / "src" / "LightCraft-LICENSE.txt"), "licenses"),
        (str(tools / "exiftool"), "exiftool"),
        *copy_metadata("mcp"),
        (str(tools / "models"), "models"),
    ],
    # Found by name while the program runs, so PyInstaller does not see them.
    hiddenimports=[
        "backend.app.main",
        "aiosqlite",
        "onnxruntime_ep_webgpu",
        "backend.app.exiftool_perl",
        "backend.app.decoding.child",
        "backend.app.decoding.films",
        "backend.app.decoding.pictures",
        *collect_submodules("uvicorn"),
        *collect_submodules("av"),
        *(["pystray._win32"] if sys.platform == "win32" else []),
        *(["qtpy", "PySide6.QtWebEngineWidgets"] if sys.platform == "linux" else []),
    ],
    excludes=["tkinter", "matplotlib", "pytest", "IPython"],
)


def is_needed(entry):
    """Qt brings much that a window with a web page does not use."""
    name = entry[0].replace("\\", "/")
    if "/Qt/qml/" in name or name.endswith("qtwebengine_devtools_resources.pak"):
        return False
    if "/Qt/translations/" in name:
        return Path(name).name in ("en-US.pak", "de.pak")
    return True


analysis.datas = [entry for entry in analysis.datas if is_needed(entry)]
analysis.binaries = [entry for entry in analysis.binaries if is_needed(entry)]
archive = PYZ(analysis.pure)
program = EXE(
    archive,
    analysis.scripts,
    exclude_binaries=True,
    name="arciva",
    # Windows opens a console for programs that have one. `arciva-server` needs it.
    console=sys.platform == "linux",
    icon=icon if sys.platform != "linux" else None,
)
programs = [program]
if sys.platform == "win32":
    programs.append(
        EXE(
            archive,
            analysis.scripts,
            exclude_binaries=True,
            name="arciva-server",
            console=True,
            icon=icon,
        )
    )
folder = COLLECT(*programs, analysis.binaries, analysis.datas, name="arciva")
if sys.platform == "darwin":
    BUNDLE(
        folder,
        name="Arciva.app",
        icon=icon,
        bundle_identifier="com.jome92.arciva",
        version=version,
        info_plist={
            "NSHighResolutionCapable": True,
            "LSMinimumSystemVersion": "14.0",
            "NSLocalNetworkUsageDescription": "Lets your phone open your photos.",
        },
    )
