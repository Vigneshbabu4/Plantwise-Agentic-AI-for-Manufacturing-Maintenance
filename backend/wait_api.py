import time, urllib.request

for _ in range(120):
    try:
        with urllib.request.urlopen("http://127.0.0.1:8000/api/auth/session", timeout=2) as r:
            if b"roles" in r.read():
                break
    except OSError:
        pass
    time.sleep(1)
else:
    raise SystemExit("API did not start. Check the Plantwise API window.")

