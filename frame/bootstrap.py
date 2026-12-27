"""Fetch only the pinned executables into a private, user-owned FrameAI runtime."""
import base64, hashlib, os, shutil, tarfile, tempfile, urllib.request, sys
from pathlib import Path

def install(destination, url, algo, expected, member):
    with tempfile.TemporaryFile(dir=destination.parent) as archive:
        with urllib.request.urlopen(url,timeout=60) as response:
            shutil.copyfileobj(response,archive)
        archive.seek(0)
        if hashlib.file_digest(archive,algo).digest()!=expected:
            raise RuntimeError("Package checksum mismatch")
        archive.seek(0)
        with tarfile.open(fileobj=archive,mode='r:*') as package:
            candidates=[m for m in package if m.isfile() and m.name.endswith(member)]
            if len(candidates)!=1:
                raise RuntimeError("Executable not found: "+member)
            with package.extractfile(candidates[0]) as src, destination.open("xb") as target:
                shutil.copyfileobj(src,target)
        destination.chmod(0o700)
    print(destination.name, "OK",flush=True)

def obtain(root):
    os.umask(0o077)
    if os.uname().machine!="aarch64" or root.stat().st_uid!=os.getuid() or root.stat().st_mode & 0o077:
        raise RuntimeError("Private directory required")
    install(root/'codex','https://registry.npmjs.org/@openai/codex/-/codex-0.139.0-linux-arm64.tgz',
            'sha512',base64.b64decode('tBQE5lZciRHeWZGuURgjP9S717MvTIpQMc593+DNxY2LQxozkngOkzFSQd1+/UmQKGrCqdFLu5irIwPXpSZyEw=='),'/bin/codex')
    install(root/'node','https://nodejs.org/dist/v22.22.3/node-v22.22.3-linux-arm64.tar.xz',
            'sha256',bytes.fromhex('1c4a9933a5e45bc88f54f70b5f91232c127ec49f1a5989d23fb85824c7adf9b7'),'/bin/node')

def install_search(root):
    # Keep the working realtime executable untouched. Both use the normal ChatGPT login.
    name='codex-search-0.179.0'
    for target,binary in [(name,'codex'),('codex-code-mode-host','codex-code-mode-host')]:
      if (root/target).is_file() and not (root/target).is_symlink(): continue
      with tempfile.TemporaryDirectory(dir=root) as folder:
        stage=Path(folder)/target
        install(stage,'https://registry.npmjs.org/@openai/codex/-/codex-0.179.0-linux-arm64.tgz',
                'sha512',base64.b64decode('lC8ru79BqsM45MgS5GD7oRYKucRp7KrKrSPkk9WMecOZPJ2M9HQc/RAHn7kujvevS5UDQG1d+eBAExAvL9jTzg=='),'/bin/'+binary)
        os.link(stage,root/target)
