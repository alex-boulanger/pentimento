"""Build the native sidecar with the target suffix Tauri expects."""
from pathlib import Path
import subprocess
import sys

studio = Path(__file__).resolve().parents[1] / "studio" / "src-tauri"
target = subprocess.check_output(["rustc", "--print", "host-tuple"], text=True).strip()
build = studio / "target" / "vision"
build.mkdir(parents=True, exist_ok=True)
subprocess.run([
    sys.executable, "-m", "PyInstaller", "--onefile", "--noconfirm", "--collect-binaries", "onnxruntime",
    "--name", f"pentimento-vision-{target}",
    "--distpath", studio / "binaries", "--specpath", build, "--workpath", build,
    Path(__file__).with_name("main.py"),
], check=True)
