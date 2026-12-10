# PyInstaller spec for PETC sidecar
# Run from desktop/sidecar/: pyinstaller ../installer/petc_sidecar.spec
# Output: sidecar/dist/petc  (directory bundle, not one-file, for faster cold start)

from pathlib import Path
import sys

from PyInstaller.utils.hooks import collect_all

block_cipher = None
# SPECPATH is the desktop/installer directory because this spec lives there.
desktop_dir = Path(SPECPATH).resolve().parent
sidecar_dir = desktop_dir / 'sidecar'

# zoneinfo resolves tzdata.zoneinfo.* through importlib at runtime. Windows
# needs both the IANA data files and the Python packages that locate them.
timezone_datas, timezone_binaries, timezone_imports = (
    collect_all('tzdata') if sys.platform == 'win32' else ([], [], [])
)
if sys.platform == 'win32' and 'tzdata.zoneinfo.Asia' not in timezone_imports:
    raise RuntimeError('Windows sidecar requires the tzdata Asia timezone package')

a = Analysis(
    [str(sidecar_dir / 'launcher.py')],
    pathex=[str(sidecar_dir)],
    binaries=timezone_binaries,
    datas=[
        (str(sidecar_dir / 'petc'), 'petc'),
    ] + timezone_datas,
    hiddenimports=[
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
    ] + timezone_imports,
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
