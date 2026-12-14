# PyInstaller spec for PETC sidecar
# Run from desktop/sidecar/: pyinstaller ../installer/petc_sidecar.spec
# Output: sidecar/dist/petc  (directory bundle, not one-file, for faster cold start)

from pathlib import Path
import sys

from PyInstaller.utils.hooks import collect_data_files

block_cipher = None
# SPECPATH is the desktop/installer directory because this spec lives there.
desktop_dir = Path(SPECPATH).resolve().parent
sidecar_dir = desktop_dir / 'sidecar'
# A shared virtual environment can retain another PETC checkout on
# ``sys.path``.  Put this build's sidecar first so PyInstaller never freezes
# stale modules from a neighbouring workspace.
sys.path.insert(0, str(sidecar_dir))

a = Analysis(
    [str(sidecar_dir / 'launcher.py')],
    pathex=[str(sidecar_dir)],
    binaries=[],
    datas=[
        (str(sidecar_dir / 'petc'), 'petc'),
    ] + (collect_data_files('tzdata') if sys.platform == 'win32' else []),
    hiddenimports=[
        # zoneinfo imports this package dynamically; listing it explicitly is
        # required for a frozen Windows app to resolve Asia/Manila.
        'tzdata',
        'uvicorn.logging',
        'uvicorn.loops',
        'uvicorn.loops.auto',
        'uvicorn.protocols',
        'uvicorn.protocols.http',
        'uvicorn.protocols.http.auto',
        'uvicorn.protocols.websockets',
        'uvicorn.protocols.websockets.auto',
        'uvicorn.lifespan',
        'uvicorn.lifespan.on',
        'fastapi',
        'httpx',
        'pydantic',
        'sqlalchemy.dialects.sqlite',
        'alembic',
        'alembic.runtime.migration',
        'alembic.operations',
        # NumPy 2.3+ imports this module from native code during initialization.
        'numpy._core._exceptions',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    # NumPy must remain bundled because OpenCV uses it for camera frames.
    excludes=['tkinter', 'matplotlib', 'pywin32'],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='petc',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=True,
    disable_windowed_traceback=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=str(desktop_dir / 'build' / 'PETC.ico') if sys.platform == 'win32' else None,
)

# Directory bundle — electron main.ts reads resources/petc-sidecar/petc (or petc.exe on Windows)
coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='petc',
)
