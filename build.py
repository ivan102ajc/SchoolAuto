"""Windows x64 build and installer payload verification."""
import hashlib
import os
import subprocess
import sys
import tempfile
from pathlib import Path


def run(*args):
    subprocess.run(args, check=True)


if __name__ == '__main__':
    os.chdir(Path(__file__).parent)
    py = sys.executable
    run(py, '-m', 'unittest', 'discover', '-v')
    run(py, '-m', 'PyInstaller', '--clean', '--noconfirm', '--onefile', '--log-level', 'WARN', '--name', 'SchoolAuto', '--add-data', 'index.html:.', 'app.py')
    compiler = Path(os.environ['WINDIR']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    run(compiler, '/nologo', '/target:winexe', '/codepage:65001', '/r:System.Windows.Forms.dll', '/resource:dist/SchoolAuto.exe,SchoolAuto.exe', '/out:dist/SchoolAuto-Setup.exe', 'Setup.cs')
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / 'payload'
        run(Path('dist/SchoolAuto-Setup.exe').resolve(), '--test', folder)
        exe = folder / 'SchoolAuto.exe'
        if exe.read_bytes() != Path('dist/SchoolAuto.exe').read_bytes():
            raise RuntimeError('Installer verification failed')
        print('PASS: installer payload',flush=True)
        run(py, 'smoke.py', exe)
    for exe in Path('dist').glob('*.exe'):
        print(exe.name, hashlib.sha256(exe.read_bytes()).hexdigest())
